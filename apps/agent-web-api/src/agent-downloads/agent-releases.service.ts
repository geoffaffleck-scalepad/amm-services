import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { IEnvService } from '../env/env.service.interface';
import { IPaginationHelper } from '../shared/pagination.helper.interface';
import { IAgentReleasesService } from './agent-releases.service.interface';
import type { AgentChannel, AgentMacosArch, AgentPlatform } from './dto';
import { manifestSchema, type AgentArtifact, type AgentManifest } from './schema';

type CacheEntry = {
  fetchedAtMs: number;
  expiresAtMs: number;
  manifest: {
    releases: CanonicalRelease[];
    latestVersion?: string;
  };
};

type CanonicalDownloadTarget = 'windows' | 'macos_arm64' | 'macos_x86_64';

type CanonicalPlatforms = {
  windows?: AgentArtifact;
  macos?: {
    arm64?: AgentArtifact;
    x86_64?: AgentArtifact;
  };
};

type CanonicalRelease = {
  channel: 'stable';
  version: string;
  published_at?: string;
  notes_url?: string;
  platforms: CanonicalPlatforms;
};

type NormalizedPlatformFilter =
  | { os: 'windows' }
  | { os: 'macos'; arch?: AgentMacosArch }
  | null;

function normalizePlatformFilter(input?: {
  platform?: AgentPlatform;
  arch?: AgentMacosArch;
}): NormalizedPlatformFilter {
  const platform = input?.platform;
  const arch = input?.arch;

  if (!platform) {
    if (!arch) return null;
    return { os: 'macos', arch };
  }

  if (platform === 'windows') return { os: 'windows' };

  if (platform === 'macos') return { os: 'macos', arch };

  if (platform === 'macos_arm64' || platform === 'macos-arm64') {
    if (arch && arch !== 'arm64') {
      throw new BadRequestException('Conflicting macOS architecture');
    }
    return { os: 'macos', arch: 'arm64' };
  }

  if (platform === 'macos_x86_64' || platform === 'macos-x86_64') {
    if (arch && arch !== 'x86_64') {
      throw new BadRequestException('Conflicting macOS architecture');
    }
    return { os: 'macos', arch: 'x86_64' };
  }

  return null;
}

function normalizeDownloadTarget(platform: AgentPlatform, arch?: AgentMacosArch): CanonicalDownloadTarget {
  if (platform === 'windows') return 'windows';
  if (platform === 'macos_arm64' || platform === 'macos-arm64') return 'macos_arm64';
  if (platform === 'macos_x86_64' || platform === 'macos-x86_64') return 'macos_x86_64';
  // platform === 'macos'
  return arch === 'x86_64' ? 'macos_x86_64' : 'macos_arm64';
}

function isAbsoluteUrl(u: string): boolean {
  try {
    // eslint-disable-next-line no-new
    new URL(u);
    return true;
  } catch {
    return false;
  }
}

function normalizeVersion(v: string): string {
  const trimmed = v.trim();
  return trimmed.startsWith('v') ? trimmed.slice(1) : trimmed;
}

function parseSemver(v: string): number[] | null {
  const parts = v.split('.');
  if (parts.length < 2) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
  return nums;
}

function compareVersionsDesc(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return b.localeCompare(a);
  const max = Math.max(pa.length, pb.length);
  for (let i = 0; i < max; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da !== db) return db - da;
  }
  return 0;
}

@Injectable()
export class AgentReleasesService extends IAgentReleasesService {
  private cache: CacheEntry | null = null;

  constructor(
    private readonly env: IEnvService,
    private readonly pagination: IPaginationHelper,
  ) {
    super();
  }

  private latestArtifactPath(platform: CanonicalDownloadTarget): string {
    // Stable well-known paths for "latest" installers.
    // These are used by the `/v1/agent/downloads/latest` endpoint.
    if (platform === 'windows') return 'agent/windows/latest/ScalepadAgent.msi';
    if (platform === 'macos_arm64') return 'agent/macos/arm64/latest/ScalepadAgent.pkg';
    return 'agent/macos/x86_64/latest/ScalepadAgent.pkg';
  }

  private latestArtifactUrl(platform: CanonicalDownloadTarget): string {
    const base = this.downloadBaseUrl();
    if (base) {
      const normalized = base.endsWith('/') ? base : `${base}/`;
      return new URL(this.latestArtifactPath(platform), normalized).toString();
    }

    const manifestUrl = process.env.AGENT_RELEASES_MANIFEST_URL?.trim();
    if (!manifestUrl) {
      throw new ServiceUnavailableException(
        'AGENT_DOWNLOAD_BASE_URL is required when AGENT_RELEASES_MANIFEST_URL is not configured',
      );
    }
    return new URL(this.latestArtifactPath(platform), new URL(manifestUrl).origin + '/').toString();
  }

  private manifestUrl(): string {
    const raw = process.env.AGENT_RELEASES_MANIFEST_URL?.trim();
    if (!raw) {
      throw new ServiceUnavailableException(
        'AGENT_RELEASES_MANIFEST_URL is not configured',
      );
    }
    return raw;
  }

  private downloadBaseUrl(): string | null {
    const raw = process.env.AGENT_DOWNLOAD_BASE_URL?.trim();
    return raw && raw.length > 0 ? raw : null;
  }

  private cacheTtlMs(): number {
    const raw = process.env.AGENT_RELEASES_CACHE_TTL_MS?.trim();
    const n = raw ? Number(raw) : 60_000;
    return Number.isFinite(n) && n > 0 ? n : 60_000;
  }

  private resolveDownloadUrl(input: { download_url?: string; key?: string }): string {
    if (input.download_url && input.download_url.trim().length > 0) {
      const u = input.download_url.trim();
      if (isAbsoluteUrl(u)) return u;
      const base = this.downloadBaseUrl();
      if (!base) {
        throw new ServiceUnavailableException(
          'AGENT_DOWNLOAD_BASE_URL is required when manifest uses relative download_url',
        );
      }
      return new URL(u.replace(/^\//, ''), base.endsWith('/') ? base : `${base}/`).toString();
    }
    const key = input.key?.trim();
    if (!key) {
      throw new ServiceUnavailableException('Artifact is missing download_url/key');
    }
    const base = this.downloadBaseUrl();
    if (!base) {
      throw new ServiceUnavailableException(
        'AGENT_DOWNLOAD_BASE_URL is required when manifest uses key',
      );
    }
    return new URL(key.replace(/^\//, ''), base.endsWith('/') ? base : `${base}/`).toString();
  }

  private normalizePlatforms(platforms: unknown): CanonicalPlatforms {
    if (!platforms || typeof platforms !== 'object') return {};
    const p: any = platforms as any;

    const windows = p.windows as AgentArtifact | undefined;

    const macosVal = p.macos;
    const macosLooksNested =
      !!macosVal &&
      typeof macosVal === 'object' &&
      // nested shape: { macos: { arm64: {...}, x86_64: {...} } }
      ('arm64' in (macosVal as any) || 'x86_64' in (macosVal as any));

    if (macosLooksNested) {
      const macosObj: any = macosVal;
      const macos = {
        arm64: macosObj.arm64 as AgentArtifact | undefined,
        x86_64: macosObj.x86_64 as AgentArtifact | undefined,
      };
      return { windows, macos: macos.arm64 || macos.x86_64 ? macos : undefined };
    }

    // Legacy flat platforms object. `macos` is a single artifact, `macos_*` are split.
    const macosSingle = macosVal as AgentArtifact | undefined;
    // eslint-disable-next-line @typescript-eslint/dot-notation
    const macosArm = (p.macos_arm64 as AgentArtifact | undefined) ?? (p['macos-arm64'] as AgentArtifact | undefined);
    // eslint-disable-next-line @typescript-eslint/dot-notation
    const macosX86 =
      (p.macos_x86_64 as AgentArtifact | undefined) ?? (p['macos-x86_64'] as AgentArtifact | undefined);

    const macos =
      macosArm || macosX86 || macosSingle
        ? { arm64: macosArm ?? macosSingle, x86_64: macosX86 ?? macosSingle }
        : undefined;

    return { windows, macos };
  }

  private parseManifest(raw: unknown): CacheEntry['manifest'] {
    const parsed = manifestSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ServiceUnavailableException({
        message: 'Invalid releases manifest',
        details: { issues: parsed.error.issues.map((i) => i.message) },
      });
    }
    const data: AgentManifest = parsed.data;
    const stable = data.stable;
    const normalized = normalizeVersion(stable.version);
    const canonicalStable: CanonicalRelease = {
      channel: 'stable',
      version: normalized,
      published_at: stable.published_at,
      notes_url: stable.notes_url,
      platforms: this.normalizePlatforms((stable as any).platforms),
    };
    return {
      releases: [canonicalStable],
      latestVersion: normalized,
    };
  }

  private async fetchManifestFresh(): Promise<CacheEntry> {
    const url = this.manifestUrl();
    const timeoutMs = 5000;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new ServiceUnavailableException(
          `Failed to fetch releases manifest (HTTP ${res.status})`,
        );
      }
      const json = await res.json();
      const manifest = this.parseManifest(json);
      const now = Date.now();
      return {
        fetchedAtMs: now,
        expiresAtMs: now + this.cacheTtlMs(),
        manifest,
      };
    } catch (e: any) {
      if (e instanceof ServiceUnavailableException) throw e;
      throw new ServiceUnavailableException('Failed to fetch releases manifest');
    } finally {
      clearTimeout(t);
    }
  }

  private async getManifestCached(): Promise<CacheEntry['manifest']> {
    const now = Date.now();
    if (this.cache && this.cache.expiresAtMs > now) return this.cache.manifest;

    if (this.cache && this.cache.expiresAtMs <= now) {
      // Stale-while-revalidate: try refresh; fall back to stale cache on failure.
      try {
        this.cache = await this.fetchManifestFresh();
        return this.cache.manifest;
      } catch {
        return this.cache.manifest;
      }
    }

    this.cache = await this.fetchManifestFresh();
    return this.cache.manifest;
  }

  private assertChannel(channel?: AgentChannel): 'stable' {
    if (!channel || channel === 'stable') return 'stable';
    throw new BadRequestException('Unsupported channel');
  }

  private toDto(release: CanonicalRelease, filter?: NormalizedPlatformFilter) {
    const resolved = (a?: AgentArtifact) => {
      if (!a) return null;
      return {
        filename: a.filename,
        content_type: a.content_type ?? 'application/octet-stream',
        size_bytes: typeof a.size_bytes === 'number' ? a.size_bytes : null,
        sha256: a.sha256 ?? null,
        download_url: this.resolveDownloadUrl(a),
      };
    };

    const windows = resolved(release.platforms.windows);
    const macosArm64 = resolved(release.platforms.macos?.arm64);
    const macosX86 = resolved(release.platforms.macos?.x86_64);

    if (filter?.os === 'windows') {
      if (!windows) throw new NotFoundException('Release not found');
      return {
        channel: 'stable' as const,
        version: release.version,
        published_at: release.published_at ?? null,
        notes_url: release.notes_url ?? null,
        platforms: {
          windows,
          macos: { arm64: null, x86_64: null },
        },
      };
    }

    if (filter?.os === 'macos') {
      const arm64 = filter.arch === 'x86_64' ? null : macosArm64;
      const x86_64 = filter.arch === 'arm64' ? null : macosX86;
      if (filter.arch === 'arm64' && !arm64) throw new NotFoundException('Release not found');
      if (filter.arch === 'x86_64' && !x86_64) throw new NotFoundException('Release not found');
      if (!filter.arch && !arm64 && !x86_64) throw new NotFoundException('Release not found');
      return {
        channel: 'stable' as const,
        version: release.version,
        published_at: release.published_at ?? null,
        notes_url: release.notes_url ?? null,
        platforms: {
          windows: null,
          macos: { arm64, x86_64 },
        },
      };
    }

    return {
      channel: 'stable' as const,
      version: release.version,
      published_at: release.published_at ?? null,
      notes_url: release.notes_url ?? null,
      platforms: {
        windows,
        macos: { arm64: macosArm64, x86_64: macosX86 },
      },
    };
  }

  async getLatest(opts: { channel?: AgentChannel; platform?: AgentPlatform; arch?: AgentMacosArch }) {
    this.assertChannel(opts.channel);
    const { releases, latestVersion } = await this.getManifestCached();
    if (!releases || releases.length === 0) throw new NotFoundException('Release not found');

    const picked =
      latestVersion
        ? releases.find((r) => r.version === latestVersion) ?? null
        : null;

    const latest =
      picked ??
      [...releases].sort((a, b) => compareVersionsDesc(a.version, b.version))[0];

    if (!latest) throw new NotFoundException('Release not found');
    const filter = normalizePlatformFilter({ platform: opts.platform, arch: opts.arch });
    return this.toDto(latest, filter);
  }

  async getByVersion(opts: { version: string; channel?: AgentChannel; platform?: AgentPlatform; arch?: AgentMacosArch }) {
    this.assertChannel(opts.channel);
    const v = normalizeVersion(opts.version);
    const { releases } = await this.getManifestCached();
    const r = releases.find((x) => x.version === v);
    if (!r) throw new NotFoundException('Release not found');
    const filter = normalizePlatformFilter({ platform: opts.platform, arch: opts.arch });
    return this.toDto(r, filter);
  }

  async redirectUrl(opts: { version: 'latest' | string; platform: AgentPlatform; arch?: AgentMacosArch; channel?: AgentChannel }) {
    this.assertChannel(opts.channel);
    const target = normalizeDownloadTarget(opts.platform, opts.arch);
    if (opts.version === 'latest') return this.latestArtifactUrl(target);

    const release = await this.getByVersion({
      version: opts.version,
      channel: opts.channel,
      platform: undefined,
      arch: undefined,
    });

    const artifact =
      target === 'windows'
        ? release.platforms.windows
        : target === 'macos_arm64'
          ? release.platforms.macos.arm64
          : release.platforms.macos.x86_64;
    if (!artifact) throw new NotFoundException('Release not found');
    return artifact.download_url;
  }

  async downloadLinks(opts?: { channel?: AgentChannel }) {
    this.assertChannel(opts?.channel);
    const stable = await this.getLatest({ channel: opts?.channel, platform: undefined });

    return {
      stable: {
        version: stable.version,
        windows: stable.platforms.windows?.download_url ?? null,
        windows_size_bytes: stable.platforms.windows?.size_bytes ?? null,
        macos: {
          arm64: stable.platforms.macos.arm64?.download_url ?? null,
          arm64_size_bytes: stable.platforms.macos.arm64?.size_bytes ?? null,
          x86_64: stable.platforms.macos.x86_64?.download_url ?? null,
          x86_64_size_bytes: stable.platforms.macos.x86_64?.size_bytes ?? null,
        },
      },
      latest: {
        windows: this.latestArtifactUrl('windows'),
        windows_size_bytes: stable.platforms.windows?.size_bytes ?? null,
        macos: {
          arm64: this.latestArtifactUrl('macos_arm64'),
          arm64_size_bytes: stable.platforms.macos.arm64?.size_bytes ?? null,
          x86_64: this.latestArtifactUrl('macos_x86_64'),
          x86_64_size_bytes: stable.platforms.macos.x86_64?.size_bytes ?? null,
        },
      },
    };
  }

  async list(opts: {
    channel?: AgentChannel;
    platform?: AgentPlatform;
    arch?: AgentMacosArch;
    pageSize: number;
    cursor?: string;
  }) {
    this.assertChannel(opts.channel);
    const { releases } = await this.getManifestCached();
    const sorted = [...releases].sort((a, b) => compareVersionsDesc(a.version, b.version));

    const filter = normalizePlatformFilter({ platform: opts.platform, arch: opts.arch });
    const filtered =
      filter?.os === 'windows'
        ? sorted.filter((r) => !!r.platforms.windows)
        : filter?.os === 'macos'
          ? filter.arch === 'arm64'
            ? sorted.filter((r) => !!r.platforms.macos?.arm64)
            : filter.arch === 'x86_64'
              ? sorted.filter((r) => !!r.platforms.macos?.x86_64)
              : sorted.filter((r) => !!r.platforms.macos?.arm64 || !!r.platforms.macos?.x86_64)
          : sorted;

    const pageSize = Math.min(Math.max(opts.pageSize ?? 50, 1), 200);
    const c = this.pagination.decodeCursor(opts.cursor);
    const offset = typeof c?.id === 'number' ? (c.id as number) : 0;
    const page = filtered.slice(offset, offset + pageSize);
    const hasMore = offset + pageSize < filtered.length;
    const nextCursor = hasMore
      ? this.pagination.encodeCursor({ sort_key: null, id: offset + pageSize })
      : null;

    return {
      data: page.map((r) => this.toDto(r, filter)),
      total_count: filtered.length,
      next_cursor: nextCursor,
    };
  }
}

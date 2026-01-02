import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { EnvService } from '../env/env.service';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import type { AgentChannel, AgentPlatform } from './dto';
import { manifestSchema, type AgentManifest, type AgentRelease } from './schema';

type CacheEntry = {
  fetchedAtMs: number;
  expiresAtMs: number;
  manifest: {
    releases: AgentRelease[];
    latestVersion?: string;
  };
};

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
export class AgentReleasesService {
  private cache: CacheEntry | null = null;

  constructor(private readonly env: EnvService) {}

  private latestArtifactPath(platform: AgentPlatform): string {
    // Stable well-known paths for "latest" installers.
    // These are used by the `/v1/agent/downloads/latest` endpoint.
    if (platform === 'windows') return 'agent/windows/latest/ScalepadAgent.msi';
    return 'agent/macos/latest/ScalepadAgent.pkg';
  }

  private latestArtifactUrl(platform: AgentPlatform): string {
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
    return {
      releases: [{ ...stable, version: normalizeVersion(stable.version) }],
      latestVersion: normalizeVersion(stable.version),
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

  private toDto(release: AgentRelease, platform?: AgentPlatform) {
    const resolved = (p: AgentPlatform) => {
      const a = release.platforms[p];
      if (!a) return null;
      return {
        filename: a.filename,
        content_type: a.content_type ?? 'application/octet-stream',
        size_bytes: typeof a.size_bytes === 'number' ? a.size_bytes : null,
        sha256: a.sha256 ?? null,
        download_url: this.resolveDownloadUrl(a),
      };
    };

    if (platform && !release.platforms[platform]) {
      throw new NotFoundException('Release not found');
    }

    const platforms =
      platform === 'windows'
        ? { windows: resolved('windows'), macos: null }
        : platform === 'macos'
          ? { windows: null, macos: resolved('macos') }
          : { windows: resolved('windows'), macos: resolved('macos') };

    return {
      channel: 'stable' as const,
      version: release.version,
      published_at: release.published_at ?? null,
      notes_url: release.notes_url ?? null,
      platforms,
    };
  }

  async getLatest(opts: { channel?: AgentChannel; platform?: AgentPlatform }) {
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
    return this.toDto(latest, opts.platform);
  }

  async getByVersion(opts: { version: string; channel?: AgentChannel; platform?: AgentPlatform }) {
    this.assertChannel(opts.channel);
    const v = normalizeVersion(opts.version);
    const { releases } = await this.getManifestCached();
    const r = releases.find((x) => x.version === v);
    if (!r) throw new NotFoundException('Release not found');
    return this.toDto(r, opts.platform);
  }

  async redirectUrl(opts: { version: 'latest' | string; platform: AgentPlatform; channel?: AgentChannel }) {
    this.assertChannel(opts.channel);
    if (opts.version === 'latest') return this.latestArtifactUrl(opts.platform);

    const release = await this.getByVersion({ version: opts.version, channel: opts.channel, platform: undefined });

    const artifact =
      opts.platform === 'windows' ? release.platforms.windows : release.platforms.macos;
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
        macos: stable.platforms.macos?.download_url ?? null,
        macos_size_bytes: stable.platforms.macos?.size_bytes ?? null,
      },
      latest: {
        windows: this.latestArtifactUrl('windows'),
        windows_size_bytes: stable.platforms.windows?.size_bytes ?? null,
        macos: this.latestArtifactUrl('macos'),
        macos_size_bytes: stable.platforms.macos?.size_bytes ?? null,
      },
    };
  }

  async list(opts: { channel?: AgentChannel; platform?: AgentPlatform; limit?: number; cursor?: string }) {
    this.assertChannel(opts.channel);
    const { releases } = await this.getManifestCached();
    const sorted = [...releases].sort((a, b) => compareVersionsDesc(a.version, b.version));

    const filtered =
      opts.platform
        ? sorted.filter((r) => !!r.platforms[opts.platform!])
        : sorted;

    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const c = decodeCursor(opts.cursor);
    const offset = typeof c?.id === 'number' ? (c.id as number) : 0;
    const page = filtered.slice(offset, offset + limit);
    const hasMore = offset + limit < filtered.length;
    const nextCursor = hasMore ? encodeCursor({ sort_key: null, id: offset + limit }) : null;

    return {
      items: page.map((r) => this.toDto(r, opts.platform)),
      next_cursor: nextCursor,
      has_more: hasMore,
    };
  }
}

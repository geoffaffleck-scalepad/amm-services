import { z } from 'zod';

const legacyPlatformSchema = z.enum([
  'windows',
  // Legacy single Mac artifact (universal or arm64-only, depending on publisher)
  'macos',
  // Legacy: separate Mac artifacts per architecture, but flat keys
  'macos_arm64',
  'macos_x86_64',
  // Accepted aliases (hyphenated)
  'macos-arm64',
  'macos-x86_64',
]);
const channelSchema = z.literal('stable');

const artifactSchema = z
  .object({
    filename: z.string().min(1),
    content_type: z.string().min(1).optional().default('application/octet-stream'),
    size_bytes: z.number().int().nonnegative().optional(),
    sha256: z.string().min(1).optional(),
    // Either download_url or key must be present.
    download_url: z.string().min(1).optional(),
    key: z.string().min(1).optional(),
  })
  .superRefine((a, ctx) => {
    if (!a.download_url && !a.key) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'artifact must include download_url or key',
      });
    }
  });

const macosPlatformsSchema = z
  .object({
    arm64: artifactSchema.optional(),
    x86_64: artifactSchema.optional(),
  })
  .passthrough();

const platformsSchema = z
  .object({
    windows: artifactSchema.optional(),
    macos: macosPlatformsSchema.optional(),
  })
  .passthrough();

const legacyPlatformsSchema = z.record(legacyPlatformSchema, artifactSchema);

const releaseSchema = z.object({
  channel: channelSchema.default('stable'),
  version: z.string().min(1),
  published_at: z.string().min(1).optional(),
  notes_url: z.string().min(1).optional(),
  platforms: z.union([platformsSchema, legacyPlatformsSchema]),
});

// Current contract: channel-keyed manifest (stable only)
// e.g. { "stable": { "version": "...", "platforms": { ... } } }
export const manifestSchema = z
  .object({
    stable: releaseSchema,
  })
  .passthrough();

export type AgentArtifact = z.infer<typeof artifactSchema>;
export type AgentRelease = z.infer<typeof releaseSchema>;
export type AgentManifest = z.infer<typeof manifestSchema>;

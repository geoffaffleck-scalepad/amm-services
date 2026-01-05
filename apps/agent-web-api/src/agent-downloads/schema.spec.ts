import { describe, expect, it } from '@jest/globals';

import { manifestSchema } from './schema';

describe('agent downloads manifest schema', () => {
  it('accepts channel-keyed {stable:{...}} shape', () => {
    // Mirrors the CloudFront payload shape the API is expected to consume.
    const raw = {
      stable: {
        version: '0.0.1',
        published_at: '2026-01-01T16:33:53Z',
        platforms: {
          windows: {
            filename: 'ScalepadAgent-0.0.1.msi',
            size_bytes: 462848,
            sha256: 'c29d66f4ecc1307420877b263768e93e4d979fba59f794c7138a989b728bb13b',
            key: 'agent/windows/0.0.1/ScalepadAgent-0.0.1.msi',
            download_url:
              'https://d3udub881p1r5.cloudfront.net/agent/windows/0.0.1/ScalepadAgent-0.0.1.msi',
          },
          macos: {
            arm64: {
              filename: 'ScalepadAgent-0.0.1.pkg',
              size_bytes: 8065307,
              sha256: '9066889725c72fe2a4876db86fdce772b57468c7489ec90ae58e841c8ebaad4d',
              key: 'agent/macos/arm64/0.0.1/ScalepadAgent-0.0.1.pkg',
              download_url:
                'https://d3udub881p1r5.cloudfront.net/agent/macos/arm64/0.0.1/ScalepadAgent-0.0.1.pkg',
            },
            x86_64: {
              filename: 'ScalepadAgent-0.0.1.pkg',
              size_bytes: 8065307,
              sha256: '9066889725c72fe2a4876db86fdce772b57468c7489ec90ae58e841c8ebaad4d',
              key: 'agent/macos/x86_64/0.0.1/ScalepadAgent-0.0.1.pkg',
              download_url:
                'https://d3udub881p1r5.cloudfront.net/agent/macos/x86_64/0.0.1/ScalepadAgent-0.0.1.pkg',
            },
          },
        },
      },
    };

    expect(manifestSchema.safeParse(raw).success).toBe(true);
  });

  it('rejects legacy {releases:[...]} shape', () => {
    const raw = {
      latest_version: '1.2.3',
      releases: [
        {
          version: '1.2.3',
          platforms: {
            windows: {
              filename: 'ScalepadAgent-1.2.3.msi',
              download_url: 'https://example.invalid/agent/windows/ScalepadAgent-1.2.3.msi',
            },
            macos: {
              filename: 'ScalepadAgent-1.2.3.pkg',
              download_url: 'https://example.invalid/agent/macos/ScalepadAgent-1.2.3.pkg',
            },
          },
        },
      ],
    };

    expect(manifestSchema.safeParse(raw).success).toBe(false);
  });
});

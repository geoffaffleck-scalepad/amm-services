import { describe, expect, it, jest } from '@jest/globals';

import { AgentReleasesService } from './agent-releases.service';

describe('AgentReleasesService.downloadLinks', () => {
  it('returns stable + latest urls and sizes for windows + both macos architectures', async () => {
    process.env.AGENT_RELEASES_MANIFEST_URL = 'https://cdn.example.com/agent/releases.json';
    delete process.env.AGENT_DOWNLOAD_BASE_URL;

    const svc = new AgentReleasesService({} as any, { encodeCursor: jest.fn(), decodeCursor: jest.fn() } as any);

    jest.spyOn(svc, 'getLatest').mockResolvedValue({
      channel: 'stable',
      version: '0.0.1',
      published_at: null,
      notes_url: null,
      platforms: {
        windows: {
          filename: 'ScalepadAgent-0.0.1.msi',
          content_type: 'application/octet-stream',
          size_bytes: 111,
          sha256: null,
          download_url: 'https://cdn.example.com/agent/windows/0.0.1/ScalepadAgent-0.0.1.msi',
        },
        macos: {
          arm64: {
            filename: 'ScalepadAgent-0.0.1.pkg',
            content_type: 'application/octet-stream',
            size_bytes: 2222,
            sha256: null,
            download_url: 'https://cdn.example.com/agent/macos/arm64/0.0.1/ScalepadAgent-0.0.1.pkg',
          },
          x86_64: {
            filename: 'ScalepadAgent-0.0.1.pkg',
            content_type: 'application/octet-stream',
            size_bytes: 3333,
            sha256: null,
            download_url: 'https://cdn.example.com/agent/macos/x86_64/0.0.1/ScalepadAgent-0.0.1.pkg',
          },
        },
      },
    } as any);

    const links = await svc.downloadLinks({ channel: 'stable' });

    expect(links).toEqual({
      stable: {
        version: '0.0.1',
        windows: 'https://cdn.example.com/agent/windows/0.0.1/ScalepadAgent-0.0.1.msi',
        windows_size_bytes: 111,
        macos: {
          arm64: 'https://cdn.example.com/agent/macos/arm64/0.0.1/ScalepadAgent-0.0.1.pkg',
          arm64_size_bytes: 2222,
          x86_64: 'https://cdn.example.com/agent/macos/x86_64/0.0.1/ScalepadAgent-0.0.1.pkg',
          x86_64_size_bytes: 3333,
        },
      },
      latest: {
        windows: 'https://cdn.example.com/agent/windows/latest/ScalepadAgent.msi',
        windows_size_bytes: 111,
        macos: {
          arm64: 'https://cdn.example.com/agent/macos/arm64/latest/ScalepadAgent.pkg',
          arm64_size_bytes: 2222,
          x86_64: 'https://cdn.example.com/agent/macos/x86_64/latest/ScalepadAgent.pkg',
          x86_64_size_bytes: 3333,
        },
      },
    });
  });
});

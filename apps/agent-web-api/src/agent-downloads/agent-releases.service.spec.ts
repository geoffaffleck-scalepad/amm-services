import { describe, expect, it, jest } from '@jest/globals';

import { AgentReleasesService } from './agent-releases.service';

describe('AgentReleasesService.downloadLinks', () => {
  it('returns stable + latest urls and sizes for both platforms', async () => {
    process.env.AGENT_RELEASES_MANIFEST_URL = 'https://cdn.example.com/agent/releases.json';
    delete process.env.AGENT_DOWNLOAD_BASE_URL;

    const svc = new AgentReleasesService({} as any);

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
          filename: 'ScalepadAgent-0.0.1.pkg',
          content_type: 'application/octet-stream',
          size_bytes: 222,
          sha256: null,
          download_url: 'https://cdn.example.com/agent/macos/0.0.1/ScalepadAgent-0.0.1.pkg',
        },
      },
    } as any);

    const links = await svc.downloadLinks({ channel: 'stable' });

    expect(links).toEqual({
      stable: {
        version: '0.0.1',
        windows: 'https://cdn.example.com/agent/windows/0.0.1/ScalepadAgent-0.0.1.msi',
        windows_size_bytes: 111,
        macos: 'https://cdn.example.com/agent/macos/0.0.1/ScalepadAgent-0.0.1.pkg',
        macos_size_bytes: 222,
      },
      latest: {
        windows: 'https://cdn.example.com/agent/windows/latest/ScalepadAgent.msi',
        windows_size_bytes: 111,
        macos: 'https://cdn.example.com/agent/macos/latest/ScalepadAgent.pkg',
        macos_size_bytes: 222,
      },
    });
  });
});


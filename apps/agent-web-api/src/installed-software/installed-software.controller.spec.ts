import { InstalledSoftwareController } from './installed-software.controller';

describe('InstalledSoftwareController', () => {
  it('queries installed_software_device_apps tenant-scoped', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const repo = {
      installedSoftwareDeviceAppsTable: 'installed_software_device_apps',
      getPool: () => ({ query }),
    } as any;
    const scope = { assertTenantInScope: jest.fn().mockResolvedValue(undefined) } as any;

    const controller = new InstalledSoftwareController(scope, repo);

    await controller.listInstalledSoftwareDeviceApps(
      {} as any,
      'tenant-1',
      undefined,
      undefined,
      undefined,
      '50',
      undefined,
    );

    expect(query).toHaveBeenCalledTimes(1);
    const [sql] = query.mock.calls[0];
    expect(sql).toContain('FROM installed_software_device_apps');
    expect(sql).toContain('WHERE tenant_id = $1');
    expect(sql).toContain('ORDER BY');
  });
});


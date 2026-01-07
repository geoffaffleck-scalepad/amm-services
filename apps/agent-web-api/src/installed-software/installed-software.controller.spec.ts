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
      undefined,
      '50',
      undefined,
    );

    expect(query).toHaveBeenCalledTimes(2);
    const [countSql] = query.mock.calls[0];
    const [pageSql] = query.mock.calls[1];
    expect(countSql).toContain('COUNT');
    expect(countSql).toContain('FROM installed_software_device_apps');
    expect(pageSql).toContain('FROM installed_software_device_apps');
    expect(pageSql).toContain('WHERE tenant_id = $1');
    expect(pageSql).toContain('ORDER BY');
  });
});

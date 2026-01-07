import { DevicesController } from './devices.controller';

describe('DevicesController', () => {
  it('queries device_information (not devices) and maps os to os_family filter', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const devices = {
      deviceInformationTable: 'device_information',
      getPool: () => ({ query }),
    } as any;
    const scope = { assertTenantInScope: jest.fn().mockResolvedValue(undefined) } as any;

    const controller = new DevicesController(devices, scope);

    await controller.listDevices(
      {} as any,
      'tenant-1',
      undefined,
      'windows',
      undefined,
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
    expect(countSql).toContain('FROM device_information');
    expect(pageSql).toContain('FROM device_information');
    expect(pageSql).toContain('partner_id');
    expect(pageSql).toContain('ram_total_mb');
    expect(pageSql).toContain('source_upload_id');
    expect(pageSql).toContain('os_family =');
    expect(pageSql).not.toContain(' os =');
  });

  it('queries by device_id from device_information', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [{ device_id: 'dev-1' }] });
    const devices = {
      deviceInformationTable: 'device_information',
      getPool: () => ({ query }),
    } as any;
    const scope = { assertTenantInScope: jest.fn().mockResolvedValue(undefined) } as any;

    const controller = new DevicesController(devices, scope);
    await controller.getDevice({} as any, 'tenant-1', 'dev-1');

    const [sql] = query.mock.calls[0];
    expect(sql).toContain('FROM device_information');
    expect(sql).toContain('WHERE tenant_id = $1 AND device_id = $2');
  });
});

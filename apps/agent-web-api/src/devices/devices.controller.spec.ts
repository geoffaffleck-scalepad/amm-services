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
      '50',
      undefined,
    );

    expect(query).toHaveBeenCalledTimes(1);
    const [sql] = query.mock.calls[0];
    expect(sql).toContain('FROM device_information');
    expect(sql).toContain('partner_id');
    expect(sql).toContain('ram_total_mb');
    expect(sql).toContain('source_upload_id');
    expect(sql).toContain('os_family =');
    expect(sql).not.toContain(' os =');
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

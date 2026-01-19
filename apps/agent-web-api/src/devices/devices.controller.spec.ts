import { DevicesController } from './devices.controller';

describe('DevicesController', () => {
  it('queries devices and maps os/os_family to os_name filter', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const devices = {
      devicesTable: 'devices',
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

    expect(query).toHaveBeenCalledTimes(2);
    const [countSql] = query.mock.calls[0];
    const [pageSql] = query.mock.calls[1];
    expect(countSql).toContain('COUNT');
    expect(countSql).toContain('FROM devices');
    expect(pageSql).toContain('FROM devices');
    expect(pageSql).toContain('partner_id');
    expect(pageSql).toContain('ram');
    expect(pageSql).toContain('os_name =');
  });

  it('queries by device_id from devices', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [{ device_id: 'dev-1' }] });
    const devices = {
      devicesTable: 'devices',
      getPool: () => ({ query }),
    } as any;
    const scope = { assertTenantInScope: jest.fn().mockResolvedValue(undefined) } as any;

    const controller = new DevicesController(devices, scope);
    await controller.getDevice({} as any, 'tenant-1', 'dev-1');

    const [sql] = query.mock.calls[0];
    expect(sql).toContain('FROM devices');
    expect(sql).toContain('WHERE tenant_id = $1 AND id = $2');
  });
});

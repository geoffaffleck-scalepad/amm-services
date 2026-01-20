import { Test } from '@nestjs/testing';

import { DevicesController } from './devices.controller';
import { IDevicesRepository } from './devices.repository.interface';
import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { IRolesGuard } from '../auth/roles.guard.interface';
import { IScopeService } from '../auth/scope.service.interface';
import { IPaginationHelper } from '../shared/pagination.helper.interface';

describe('DevicesController', () => {
  const makeRepo = () => ({
    listDevices: jest.fn(),
    getByTenantAndId: jest.fn(),
  });

  const makeScope = () => ({
    assertTenantInScope: jest.fn().mockResolvedValue(undefined),
  });

  const createModule = async (
    devices: ReturnType<typeof makeRepo>,
    scope: ReturnType<typeof makeScope>,
  ) =>
    Test.createTestingModule({
      controllers: [DevicesController],
      providers: [
        { provide: IDevicesRepository, useValue: devices },
        { provide: IScopeService, useValue: scope },
        { provide: IPaginationHelper, useValue: { decodeCursor: jest.fn(), encodeCursor: jest.fn(() => 'cursor') } },
        { provide: IJwtAuthGuard, useValue: { canActivate: () => true } },
        { provide: IRolesGuard, useValue: { canActivate: () => true } },
      ],
    })
      .overrideGuard(IJwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(IRolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

  it('lists devices using repository and maps response', async () => {
    const devices = makeRepo();
    const scope = makeScope();
    devices.listDevices.mockResolvedValue({
      data: [
        {
          id: 'dev-1',
          tenantId: 'tenant-1',
          partnerId: 'partner-1',
          uniqueKey: 'ext-1',
          name: 'Device 1',
          status: 'active',
          installedAtUtc: null,
          lastSeenAtUtc: null,
          osName: 'windows',
          osVersion: '11',
          manufacturer: 'Acme',
          model: 'Model X',
          ram: '1024',
          cpuCores: 4,
          cpuModel: 'Xeon',
          chromeVersion: null,
          edgeVersion: null,
          firefoxVersion: null,
          agentVersion: '1.0.0',
        },
      ],
      totalCount: 1,
      nextCursor: { sort_key: 0, id: 'dev-1' },
    });

    const moduleRef = await createModule(devices, scope);
    const controller = moduleRef.get(DevicesController);
    const res = await controller.listDevices(
      {} as any,
      'tenant-1',
      'active',
      'windows',
      undefined,
      '1.0.0',
      undefined,
      undefined,
      '50',
      undefined,
    );

    expect(scope.assertTenantInScope).toHaveBeenCalledWith({}, 'tenant-1');
    expect(devices.listDevices).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-1',
        status: 'active',
        osName: 'windows',
        agentVersion: '1.0.0',
        pageSize: 50,
      }),
    );
    expect(res.data).toEqual([
      expect.objectContaining({
        device_id: 'dev-1',
        tenant_id: 'tenant-1',
        partner_id: 'partner-1',
        os_name: 'windows',
        os_version: '11',
        ram: 1024,
      }),
    ]);
    expect(res.total_count).toBe(1);
    expect(res.next_cursor).toBeTruthy();
  });

  it('returns device details via repository', async () => {
    const devices = makeRepo();
    const scope = makeScope();
    devices.getByTenantAndId.mockResolvedValue({
      id: 'dev-2',
      tenantId: 'tenant-1',
      partnerId: 'partner-1',
      uniqueKey: null,
      name: null,
      status: null,
      installedAtUtc: null,
      lastSeenAtUtc: null,
      osName: null,
      osVersion: null,
      manufacturer: null,
      model: null,
      ram: null,
      cpuCores: null,
      cpuModel: null,
      chromeVersion: null,
      edgeVersion: null,
      firefoxVersion: null,
      agentVersion: null,
    });

    const moduleRef = await createModule(devices, scope);
    const controller = moduleRef.get(DevicesController);
    const res = await controller.getDevice({} as any, 'tenant-1', 'dev-2');

    expect(scope.assertTenantInScope).toHaveBeenCalledWith({}, 'tenant-1');
    expect(devices.getByTenantAndId).toHaveBeenCalledWith('tenant-1', 'dev-2');
    expect(res.device_id).toBe('dev-2');
  });
});

import { Injectable } from '@nestjs/common';

import type { Device } from '../db/entities/device.entity';

export type DevicesListFilters = {
  tenantId: string;
  status?: string;
  osName?: string;
  agentVersion?: string;
  lastSeenFrom?: string;
  lastSeenTo?: string;
  pageSize: number;
  cursorEpoch?: number | null;
  cursorDeviceId?: string | null;
};

export type DevicesListResult = {
  data: Device[];
  totalCount: number;
  nextCursor: { sort_key: number; id: string } | null;
};

export type DevicesListAllFilters = {
  tenantId: string;
  pageSize: number;
  cursorId?: string | null;
};

export type DevicesListAllResult = {
  data: Device[];
  totalCount: number;
  nextCursor: { id: string } | null;
};

export type DevicesUpdatedBetweenFilters = {
  tenantId: string;
  updatedFrom: string;
  updatedTo: string;
  pageSize: number;
  cursor?: { id: string; updatedAt: string } | null;
};

export type DevicesUpdatedBetweenResult = {
  data: Device[];
  totalCount: number;
  nextCursor: { id: string; updatedAt: string } | null;
};

export type DeviceUpdatedBetweenFilters = {
  tenantId: string;
  deviceId: string;
  updatedFrom?: string;
  updatedTo?: string;
};

@Injectable()
export abstract class IDevicesRepository {
  abstract listDevices(opts: DevicesListFilters): Promise<DevicesListResult>;
  abstract getByTenantAndId(tenantId: string, deviceId: string): Promise<Device | null>;
  abstract listAllByTenant(opts: DevicesListAllFilters): Promise<DevicesListAllResult>;
  abstract listUpdatedBetween(opts: DevicesUpdatedBetweenFilters): Promise<DevicesUpdatedBetweenResult>;
  abstract listDeviceUpdatedBetween(opts: DeviceUpdatedBetweenFilters): Promise<Device[]>;
  abstract assertDeviceInTenant(tenantId: string, deviceId: string): Promise<void>;
}

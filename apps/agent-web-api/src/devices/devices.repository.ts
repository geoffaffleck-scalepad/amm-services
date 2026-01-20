import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { Device } from '../db/entities/device.entity';
import { ITypeOrmService } from '../db/typeorm.service.interface';
import type {
  DeviceUpdatedBetweenFilters,
  DevicesListAllFilters,
  DevicesListAllResult,
  DevicesListFilters,
  DevicesListResult,
  DevicesUpdatedBetweenFilters,
  DevicesUpdatedBetweenResult,
} from './devices.repository.interface';
import { IDevicesRepository } from './devices.repository.interface';

@Injectable()
export class DevicesRepository extends IDevicesRepository {
  constructor(private readonly typeorm: ITypeOrmService) {
    super();
  }

  private getRepo(manager?: EntityManager) {
    return this.typeorm.getRepository(Device, manager);
  }

  async listDevices(opts: DevicesListFilters): Promise<DevicesListResult> {
    const repo = this.getRepo();
    const qb = repo.createQueryBuilder('d').where('d.tenantId = :tenantId', {
      tenantId: opts.tenantId,
    });

    if (opts.status) {
      qb.andWhere('d.status = :status', { status: opts.status });
    }
    if (opts.osName) {
      qb.andWhere('d.osName = :osName', { osName: opts.osName });
    }
    if (opts.agentVersion) {
      qb.andWhere('d.agentVersion = :agentVersion', { agentVersion: opts.agentVersion });
    }
    if (opts.lastSeenFrom) {
      qb.andWhere('d.lastSeenAtUtc >= :lastSeenFrom', { lastSeenFrom: opts.lastSeenFrom });
    }
    if (opts.lastSeenTo) {
      qb.andWhere('d.lastSeenAtUtc <= :lastSeenTo', { lastSeenTo: opts.lastSeenTo });
    }

    const totalCount = await qb.clone().getCount();

    if (opts.cursorEpoch !== null && opts.cursorEpoch !== undefined && opts.cursorDeviceId) {
      qb.andWhere(
        `(
          COALESCE(EXTRACT(EPOCH FROM d.lastSeenAtUtc) * 1000, 0) < :cursorEpoch
          OR (
            COALESCE(EXTRACT(EPOCH FROM d.lastSeenAtUtc) * 1000, 0) = :cursorEpoch
            AND d.id > :cursorDeviceId
          )
        )`,
        {
          cursorEpoch: opts.cursorEpoch,
          cursorDeviceId: opts.cursorDeviceId,
        },
      );
    }

    const data = await qb
      .orderBy('d.lastSeenAtUtc', 'DESC', 'NULLS LAST')
      .addOrderBy('d.id', 'ASC')
      .limit(opts.pageSize + 1)
      .getMany();

    const hasMore = data.length > opts.pageSize;
    const rows = hasMore ? data.slice(0, opts.pageSize) : data;
    const nextCursor =
      hasMore && rows.length > 0
        ? {
            sort_key: Number(rows[rows.length - 1].lastSeenAtUtc?.getTime() ?? 0),
            id: rows[rows.length - 1].id,
          }
        : null;

    return { data: rows, totalCount, nextCursor };
  }

  async getByTenantAndId(tenantId: string, deviceId: string) {
    return this.getRepo().findOne({ where: { tenantId, id: deviceId } });
  }

  async listAllByTenant(opts: DevicesListAllFilters): Promise<DevicesListAllResult> {
    const repo = this.getRepo();
    const qb = repo.createQueryBuilder('d').where('d.tenantId = :tenantId', {
      tenantId: opts.tenantId,
    });

    const totalCount = await qb.clone().getCount();

    if (opts.cursorId) {
      qb.andWhere('d.id > :cursorId', { cursorId: opts.cursorId });
    }

    const data = await qb.orderBy('d.id', 'ASC').limit(opts.pageSize + 1).getMany();
    const hasMore = data.length > opts.pageSize;
    const rows = hasMore ? data.slice(0, opts.pageSize) : data;
    const nextCursor = hasMore && rows.length > 0 ? { id: rows[rows.length - 1].id } : null;

    return { data: rows, totalCount, nextCursor };
  }

  async listUpdatedBetween(opts: DevicesUpdatedBetweenFilters): Promise<DevicesUpdatedBetweenResult> {
    const repo = this.getRepo();
    const qb = repo
      .createQueryBuilder('d')
      .where('d.tenantId = :tenantId', { tenantId: opts.tenantId })
      .andWhere('d.updatedAt >= :updatedFrom', { updatedFrom: opts.updatedFrom })
      .andWhere('d.updatedAt <= :updatedTo', { updatedTo: opts.updatedTo });

    const totalCount = await qb.clone().getCount();

    if (opts.cursor) {
      qb.andWhere('(d.id, d.updatedAt) > (:cursorId, :cursorUpdatedAt)', {
        cursorId: opts.cursor.id,
        cursorUpdatedAt: opts.cursor.updatedAt,
      });
    }

    const data = await qb
      .orderBy('d.id', 'ASC')
      .addOrderBy('d.updatedAt', 'ASC')
      .limit(opts.pageSize + 1)
      .getMany();

    const hasMore = data.length > opts.pageSize;
    const rows = hasMore ? data.slice(0, opts.pageSize) : data;
    const nextCursor =
      hasMore && rows.length > 0
        ? {
            id: rows[rows.length - 1].id,
            updatedAt: rows[rows.length - 1].updatedAt.toISOString(),
          }
        : null;

    return { data: rows, totalCount, nextCursor };
  }

  async listDeviceUpdatedBetween(opts: DeviceUpdatedBetweenFilters): Promise<Device[]> {
    const repo = this.getRepo();
    const qb = repo
      .createQueryBuilder('d')
      .where('d.tenantId = :tenantId', { tenantId: opts.tenantId })
      .andWhere('d.id = :deviceId', { deviceId: opts.deviceId });

    if (opts.updatedFrom) {
      qb.andWhere('d.updatedAt >= :updatedFrom', { updatedFrom: opts.updatedFrom });
    }
    if (opts.updatedTo) {
      qb.andWhere('d.updatedAt <= :updatedTo', { updatedTo: opts.updatedTo });
    }

    return qb.orderBy('d.updatedAt', 'DESC', 'NULLS LAST').getMany();
  }

  async assertDeviceInTenant(tenantId: string, deviceId: string): Promise<void> {
    const count = await this.getRepo().count({ where: { tenantId, id: deviceId } });
    if (count === 0) throw new NotFoundException('Device not found');
  }
}

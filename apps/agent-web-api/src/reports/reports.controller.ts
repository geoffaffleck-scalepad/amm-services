import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { ScopeService } from '../auth/scope.service';
import type { AuthUser } from '../auth/types';
import { decodeCursor, encodeCursor } from '../shared/pagination';
import { EnvService } from '../env/env.service';
import { ReportsRepository } from './reports.repository';
import { ReportQueryDto } from './dto';
import {
  AppActivityReportResponseDto,
  DepartmentUsageReportResponseDto,
  UnmappedDomainsResponseDto,
  WebActivityReportResponseDto,
} from './responses.dto';

type RowWithSuppression<T extends Record<string, any>> = T & {
  contributor_count: number | null;
  suppressed: boolean;
};

function applySuppression<T extends Record<string, any>>(
  row: T & { contributor_count: number | null },
  threshold: number,
): RowWithSuppression<T> {
  const contributorCount = row.contributor_count ?? null;
  const suppressed = contributorCount !== null && contributorCount < threshold;
  if (!suppressed) return { ...row, suppressed, contributor_count: contributorCount };
  const copy: any = { ...row };
  copy.suppressed = true;
  copy.contributor_count = null;
  if ('total_active_ms' in copy) copy.total_active_ms = null;
  if ('total_session_count' in copy) copy.total_session_count = null;
  return copy;
}

type ReportCursor = {
  date_sort: number;
  metric_sort: string;
  department_id_sort: string;
  identity_key: string;
};

function parseReportCursor(cursor?: string): ReportCursor | null {
  const c = decodeCursor(cursor);
  if (!c || typeof c.sort_key !== 'object' || !c.sort_key) return null;
  const sk: any = c.sort_key;
  if (typeof sk.date_sort !== 'number') return null;
  if (typeof sk.metric_sort !== 'string') return null;
  if (typeof sk.department_id_sort !== 'string') return null;
  if (typeof sk.identity_key !== 'string') return null;
  return {
    date_sort: sk.date_sort,
    metric_sort: sk.metric_sort,
    department_id_sort: sk.department_id_sort,
    identity_key: sk.identity_key,
  };
}

@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class ReportsController {
  constructor(
    private readonly scope: ScopeService,
    private readonly repo: ReportsRepository,
    private readonly env: EnvService,
  ) {}

  private async tenantIsSmall(tenantId: string, threshold: number): Promise<boolean> {
    // For now we approximate tenant contributors using the tenant's user directory size.
    // This matches: "If the tenant itself has less than 5 contributors, show the results."
    const res = await this.repo
      .getPool()
      .query(
        `SELECT COUNT(DISTINCT user_key)::int AS cnt FROM ${this.repo.usersTable} WHERE tenant_id = $1`,
        [tenantId],
      );
    const cnt = res.rows[0]?.cnt ?? 0;
    return cnt > 0 && cnt < threshold;
  }

  private suppressionApplies(opts: {
    groupBy: 'day' | 'department' | 'day,department';
    departmentIdProvided: boolean;
    tenantIsSmall: boolean;
  }): boolean {
    if (opts.tenantIsSmall) return false;
    // Suppression only applies to department-scoped queries.
    return opts.departmentIdProvided;
  }

  private isDepartmentScoped(opts: {
    groupBy: 'day' | 'department' | 'day,department';
    departmentIdProvided: boolean;
  }): boolean {
    // Reporting is tenant-scoped by default. We only treat a query as
    // department-scoped when the caller supplies a department filter.
    return opts.departmentIdProvided;
  }

  @Get('tenants/:tenant_id/reports/app-activity')
  @ApiOkResponse({ type: AppActivityReportResponseDto })
  async appActivity(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Query() q: ReportQueryDto,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const limit = Math.min(Math.max(limitRaw ? Number(limitRaw) : 50, 1), 200);
    const threshold = this.env.get('PRIVACY_MIN_GROUP_THRESHOLD');

    const requestedGroupBy = q.group_by ?? 'day';
    const dateRange = q.date_from !== q.date_to;
    const groupBy = dateRange ? 'department' : requestedGroupBy;
    const sortBy = q.sort_by ?? 'total_active_ms';
    const departmentIdRaw = q.department_id ? Number(q.department_id) : null;
    const departmentId =
      departmentIdRaw !== null && Number.isFinite(departmentIdRaw) && departmentIdRaw > 0
        ? departmentIdRaw
        : null;
    const tenantIsSmall = await this.tenantIsSmall(tenantId, threshold);
    const apply = this.suppressionApplies({
      groupBy,
      departmentIdProvided: !!departmentId,
      tenantIsSmall,
    });
    const departmentScoped = this.isDepartmentScoped({
      groupBy,
      departmentIdProvided: !!departmentId,
    });

    // Tenant-scoped by default: only use department tables when explicitly filtered.
    const useTenantTable = !departmentId;

    // Conservative contributor_count for aggregated rows: MAX across included daily rows (privacy-safe).
    const baseWhere: string[] = [
      'a.tenant_id = $1',
      'a.activity_date >= $2::date',
      'a.activity_date <= $3::date',
    ];
    const params: any[] = [tenantId, q.date_from, q.date_to];
    let p = 4;
    if (!useTenantTable && departmentId) {
      baseWhere.push(`a.department_id = $${p++}`);
      params.push(departmentId);
    }

    const reportCursor = parseReportCursor(cursor);

    const groupSelect = departmentId
      ? groupBy === 'department'
        ? `
          SELECT
            NULL::date AS activity_date,
            a.department_id,
            d.name AS department_name,
            a.application_id,
            c.canonical_name,
            a.app_key,
            a.app_name,
            SUM(a.total_active_ms)::bigint AS total_active_ms,
            SUM(a.session_count)::bigint AS total_session_count,
            MAX(a.contributor_count)::int AS contributor_count
          FROM ${this.repo.appActivityDepartmentTable} a
          LEFT JOIN ${this.repo.departmentsTable} d
            ON d.tenant_id = a.tenant_id AND d.id = a.department_id
          LEFT JOIN ${this.repo.applicationCatalogTable} c
            ON c.id = a.application_id
          WHERE ${baseWhere.join(' AND ')}
          GROUP BY a.department_id, d.name, a.application_id, c.canonical_name, a.app_key, a.app_name
        `
        : `
          SELECT
            a.activity_date,
            a.department_id,
            d.name AS department_name,
            a.application_id,
            c.canonical_name,
            a.app_key,
            a.app_name,
            a.total_active_ms::bigint AS total_active_ms,
            a.session_count::bigint AS total_session_count,
            a.contributor_count::int AS contributor_count
          FROM ${this.repo.appActivityDepartmentTable} a
          LEFT JOIN ${this.repo.departmentsTable} d
            ON d.tenant_id = a.tenant_id AND d.id = a.department_id
          LEFT JOIN ${this.repo.applicationCatalogTable} c
            ON c.id = a.application_id
          WHERE ${baseWhere.join(' AND ')}
        `
      : groupBy === 'department'
        ? `
          SELECT
            NULL::date AS activity_date,
            NULL::bigint AS department_id,
            NULL::text AS department_name,
            a.application_id,
            c.canonical_name,
            a.app_key,
            a.app_name,
            SUM(a.total_active_ms)::bigint AS total_active_ms,
            SUM(a.session_count)::bigint AS total_session_count,
            NULL::int AS contributor_count
          FROM ${this.repo.appActivityTenantTable} a
          LEFT JOIN ${this.repo.applicationCatalogTable} c
            ON c.id = a.application_id
          WHERE ${baseWhere.join(' AND ')}
          GROUP BY a.application_id, c.canonical_name, a.app_key, a.app_name
        `
        : `
          SELECT
            a.activity_date,
            NULL::bigint AS department_id,
            NULL::text AS department_name,
            a.application_id,
            c.canonical_name,
            a.app_key,
            a.app_name,
            SUM(a.total_active_ms)::bigint AS total_active_ms,
            SUM(a.session_count)::bigint AS total_session_count,
            NULL::int AS contributor_count
          FROM ${this.repo.appActivityTenantTable} a
          LEFT JOIN ${this.repo.applicationCatalogTable} c
            ON c.id = a.application_id
          WHERE ${baseWhere.join(' AND ')}
          GROUP BY a.activity_date, a.application_id, c.canonical_name, a.app_key, a.app_name
        `;

    const metricExpr =
      sortBy === 'total_session_count'
        ? 'COALESCE(total_session_count, 0)'
        : 'COALESCE(total_active_ms, 0)';

    const cursorFilter = reportCursor
      ? `WHERE (date_sort, metric_sort, department_id_sort, identity_key) > ($${p++}::int, $${p++}::bigint, $${p++}::bigint, $${p++}::text)`
      : '';
    if (reportCursor) {
      params.push(
        reportCursor.date_sort,
        reportCursor.metric_sort,
        reportCursor.department_id_sort,
        reportCursor.identity_key,
      );
    }

    const sql = `
      WITH base AS (
        ${groupSelect}
      ), ordered AS (
        SELECT
          *,
          CASE WHEN activity_date IS NULL THEN 0 ELSE (DATE '9999-12-31' - activity_date)::int END AS date_sort,
          (9223372036854775807::bigint - ${metricExpr})::bigint AS metric_sort,
          COALESCE(department_id::bigint, 0)::bigint AS department_id_sort,
          COALESCE(application_id::text, app_key, app_name, '') AS identity_key
        FROM base
      )
      SELECT *
      FROM ordered
      ${cursorFilter}
      ORDER BY date_sort ASC, metric_sort ASC, department_id_sort ASC, identity_key ASC
      LIMIT $${p++}
    `;
    params.push(limit + 1);

    const res = await this.repo.getPool().query(sql, params);
    const hasMore = res.rows.length > limit;
    const rows = hasMore ? res.rows.slice(0, limit) : res.rows;
    const items = rows.map((r) => {
      const copy = { ...r };
      delete (copy as any).date_sort;
      delete (copy as any).metric_sort;
      delete (copy as any).department_id_sort;
      delete (copy as any).identity_key;
      if (!departmentScoped) {
        return { ...copy, suppressed: false, contributor_count: null };
      }
      if (!apply) {
        // Small-tenant override: show results and allow contributor_count.
        return { ...copy, suppressed: false };
      }
      return applySuppression(copy, threshold);
    });
    const nextCursor =
      hasMore && rows.length > 0
        ? encodeCursor({
            sort_key: {
              date_sort: rows[rows.length - 1].date_sort,
              metric_sort: String(rows[rows.length - 1].metric_sort),
              department_id_sort: String(rows[rows.length - 1].department_id_sort),
              identity_key: rows[rows.length - 1].identity_key,
            },
            id: null,
          })
        : null;
    return { items, next_cursor: nextCursor, has_more: hasMore };
  }

  @Get('tenants/:tenant_id/reports/web-activity')
  @ApiOkResponse({ type: WebActivityReportResponseDto })
  async webActivity(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Query() q: ReportQueryDto,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const limit = Math.min(Math.max(limitRaw ? Number(limitRaw) : 50, 1), 200);
    const threshold = this.env.get('PRIVACY_MIN_GROUP_THRESHOLD');

    const requestedGroupBy = q.group_by ?? 'day';
    const dateRange = q.date_from !== q.date_to;
    // UX requirement: if a date *range* is requested, return a single aggregated
    // row per identity (domain) across the entire range.
    const groupBy = dateRange ? 'department' : requestedGroupBy;
    const sortBy = q.sort_by ?? 'total_active_ms';
    const departmentIdRaw = q.department_id ? Number(q.department_id) : null;
    const departmentId =
      departmentIdRaw !== null && Number.isFinite(departmentIdRaw) && departmentIdRaw > 0
        ? departmentIdRaw
        : null;
    const tenantIsSmall = await this.tenantIsSmall(tenantId, threshold);
    const apply = this.suppressionApplies({
      groupBy,
      departmentIdProvided: !!departmentId,
      tenantIsSmall,
    });
    const departmentScoped = this.isDepartmentScoped({
      groupBy,
      departmentIdProvided: !!departmentId,
    });

    const useTenantTable = !departmentId;

    const baseWhere: string[] = [
      'a.tenant_id = $1',
      'a.activity_date >= $2::date',
      'a.activity_date <= $3::date',
    ];
    const params: any[] = [tenantId, q.date_from, q.date_to];
    let p = 4;
    if (!useTenantTable && departmentId) {
      baseWhere.push(`a.department_id = $${p++}`);
      params.push(departmentId);
    }
    const reportCursor = parseReportCursor(cursor);

    const groupSelect = departmentId
      ? groupBy === 'department'
        ? `
          SELECT
            NULL::date AS activity_date,
            a.department_id,
            d.name AS department_name,
            a.domain,
            a.application_id,
            c.canonical_name,
            SUM(a.total_active_ms)::bigint AS total_active_ms,
            SUM(a.session_count)::bigint AS total_session_count,
            MAX(a.contributor_count)::int AS contributor_count
          FROM ${this.repo.webActivityDepartmentTable} a
          LEFT JOIN ${this.repo.departmentsTable} d
            ON d.tenant_id = a.tenant_id AND d.id = a.department_id
          LEFT JOIN ${this.repo.applicationCatalogTable} c
            ON c.id = a.application_id
          WHERE ${baseWhere.join(' AND ')}
          GROUP BY a.department_id, d.name, a.domain, a.application_id, c.canonical_name
        `
        : `
          SELECT
            a.activity_date,
            a.department_id,
            d.name AS department_name,
            a.domain,
            a.application_id,
            c.canonical_name,
            a.total_active_ms::bigint AS total_active_ms,
            a.session_count::bigint AS total_session_count,
            a.contributor_count::int AS contributor_count
          FROM ${this.repo.webActivityDepartmentTable} a
          LEFT JOIN ${this.repo.departmentsTable} d
            ON d.tenant_id = a.tenant_id AND d.id = a.department_id
          LEFT JOIN ${this.repo.applicationCatalogTable} c
            ON c.id = a.application_id
          WHERE ${baseWhere.join(' AND ')}
        `
      : groupBy === 'department'
        ? `
          SELECT
            NULL::date AS activity_date,
            NULL::bigint AS department_id,
            NULL::text AS department_name,
            a.domain,
            a.application_id,
            c.canonical_name,
            SUM(a.total_active_ms)::bigint AS total_active_ms,
            SUM(a.session_count)::bigint AS total_session_count,
            NULL::int AS contributor_count
          FROM ${this.repo.webActivityTenantTable} a
          LEFT JOIN ${this.repo.applicationCatalogTable} c
            ON c.id = a.application_id
          WHERE ${baseWhere.join(' AND ')}
          GROUP BY a.domain, a.application_id, c.canonical_name
        `
        : `
          SELECT
            a.activity_date,
            NULL::bigint AS department_id,
            NULL::text AS department_name,
            a.domain,
            a.application_id,
            c.canonical_name,
            SUM(a.total_active_ms)::bigint AS total_active_ms,
            SUM(a.session_count)::bigint AS total_session_count,
            NULL::int AS contributor_count
          FROM ${this.repo.webActivityTenantTable} a
          LEFT JOIN ${this.repo.applicationCatalogTable} c
            ON c.id = a.application_id
          WHERE ${baseWhere.join(' AND ')}
          GROUP BY a.activity_date, a.domain, a.application_id, c.canonical_name
        `;

    const metricExpr =
      sortBy === 'total_session_count'
        ? 'COALESCE(total_session_count, 0)'
        : 'COALESCE(total_active_ms, 0)';

    const cursorFilter = reportCursor
      ? `WHERE (date_sort, metric_sort, department_id_sort, identity_key) > ($${p++}::int, $${p++}::bigint, $${p++}::bigint, $${p++}::text)`
      : '';
    if (reportCursor) {
      params.push(
        reportCursor.date_sort,
        reportCursor.metric_sort,
        reportCursor.department_id_sort,
        reportCursor.identity_key,
      );
    }

    const sql = `
      WITH base AS (
        ${groupSelect}
      ), ordered AS (
        SELECT
          *,
          CASE WHEN activity_date IS NULL THEN 0 ELSE (DATE '9999-12-31' - activity_date)::int END AS date_sort,
          (9223372036854775807::bigint - ${metricExpr})::bigint AS metric_sort,
          COALESCE(department_id::bigint, 0)::bigint AS department_id_sort,
          COALESCE(application_id::text, domain, '') AS identity_key
        FROM base
      )
      SELECT *
      FROM ordered
      ${cursorFilter}
      ORDER BY date_sort ASC, metric_sort ASC, department_id_sort ASC, identity_key ASC
      LIMIT $${p++}
    `;
    params.push(limit + 1);

    const res = await this.repo.getPool().query(sql, params);
    const hasMore = res.rows.length > limit;
    const rows = hasMore ? res.rows.slice(0, limit) : res.rows;
    const items = rows.map((r) => {
      const copy = { ...r };
      delete (copy as any).date_sort;
      delete (copy as any).metric_sort;
      delete (copy as any).department_id_sort;
      delete (copy as any).identity_key;
      if (!departmentScoped) {
        return { ...copy, suppressed: false, contributor_count: null };
      }
      if (!apply) {
        return { ...copy, suppressed: false };
      }
      return applySuppression(copy, threshold);
    });
    const next =
      hasMore && rows.length > 0
        ? encodeCursor({
            sort_key: {
              date_sort: rows[rows.length - 1].date_sort,
              metric_sort: String(rows[rows.length - 1].metric_sort),
              department_id_sort: String(rows[rows.length - 1].department_id_sort),
              identity_key: rows[rows.length - 1].identity_key,
            },
            id: null,
          })
        : null;
    return { items, next_cursor: next, has_more: hasMore };
  }

  @Get('tenants/:tenant_id/reports/departments/usage')
  @ApiOkResponse({ type: DepartmentUsageReportResponseDto })
  async departmentUsage(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Query('date_from') dateFrom: string,
    @Query('date_to') dateTo: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const threshold = this.env.get('PRIVACY_MIN_GROUP_THRESHOLD');
    const tenantIsSmall = await this.tenantIsSmall(tenantId, threshold);
    const sql = `
      SELECT
        a.department_id,
        d.name AS department_name,
        SUM(a.total_active_ms)::bigint AS total_active_ms,
        SUM(a.total_session_count)::bigint AS total_session_count,
        MAX(a.contributor_count)::int AS contributor_count
      FROM ${this.repo.deptUsageTable} a
      LEFT JOIN ${this.repo.departmentsTable} d
        ON d.tenant_id = a.tenant_id AND d.id = a.department_id
      WHERE a.tenant_id = $1
        AND a.activity_date >= $2::date
        AND a.activity_date <= $3::date
      GROUP BY a.department_id, d.name
      ORDER BY d.name ASC NULLS LAST, a.department_id ASC
    `;
    const res = await this.repo.getPool().query(sql, [tenantId, dateFrom, dateTo]);
    const items = res.rows.map((r) => (tenantIsSmall ? { ...r, suppressed: false } : applySuppression(r, threshold)));
    return { items, next_cursor: null, has_more: false };
  }

  @Get('tenants/:tenant_id/reports/web-activity/unmapped-domains')
  @ApiOkResponse({ type: UnmappedDomainsResponseDto })
  async unmappedDomains(
    @CurrentUser() user: AuthUser,
    @Param('tenant_id') tenantId: string,
    @Query('date_from') dateFrom: string,
    @Query('date_to') dateTo: string,
    @Query('limit') limitRaw?: string,
  ) {
    await this.scope.assertTenantInScope(user, tenantId);
    const limit = Math.min(Math.max(limitRaw ? Number(limitRaw) : 50, 1), 200);
    const sql = `
      SELECT domain, SUM(total_active_ms)::bigint AS total_active_ms
      FROM ${this.repo.webActivityTenantTable}
      WHERE tenant_id = $1
        AND activity_date >= $2::date
        AND activity_date <= $3::date
        AND application_id IS NULL
      GROUP BY domain
      ORDER BY total_active_ms DESC, domain ASC
      LIMIT $4
    `;
    const res = await this.repo.getPool().query(sql, [tenantId, dateFrom, dateTo, limit]);
    return { items: res.rows, next_cursor: null, has_more: false };
  }
}

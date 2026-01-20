import { Test } from '@nestjs/testing';

import { EnrollmentTokensController } from './enrollment-tokens.controller';
import { IEnrollmentTokensRepository } from './enrollment-tokens.repository.interface';
import { IJwtAuthGuard } from '../auth/jwt-auth.guard.interface';
import { IRolesGuard } from '../auth/roles.guard.interface';
import { IScopeService } from '../auth/scope.service.interface';
import { IPaginationHelper } from '../shared/pagination.helper.interface';

describe('EnrollmentTokensController', () => {
  const makeRepo = () => ({
    list: jest.fn(),
  });

  const makeScope = () => ({
    assertTenantInScope: jest.fn().mockResolvedValue(undefined),
  });

  const makePagination = () => ({
    decodeCursor: jest.fn(),
    encodeCursor: jest.fn().mockReturnValue('cursor'),
  });

  const createController = async () => {
    const tokens = makeRepo();
    const scope = makeScope();
    const pagination = makePagination();
    const moduleRef = await Test.createTestingModule({
      controllers: [EnrollmentTokensController],
      providers: [
        { provide: IEnrollmentTokensRepository, useValue: tokens },
        { provide: IScopeService, useValue: scope },
        { provide: IPaginationHelper, useValue: pagination },
        { provide: IJwtAuthGuard, useValue: { canActivate: () => true } },
        { provide: IRolesGuard, useValue: { canActivate: () => true } },
      ],
    }).compile();
    return { controller: moduleRef.get(EnrollmentTokensController), tokens, scope, pagination };
  };

  it('lists enrollment tokens', async () => {
    const { controller, tokens, scope, pagination } = await createController();
    const now = new Date();
    tokens.list.mockResolvedValue({
      data: [
        {
          id: 'et-1',
          tenantId: 'tenant-1',
          partnerId: 'partner-1',
          siteId: null,
          description: 'Initial',
          tokenPreview: 'abcd1234',
          maxUses: 10,
          remainingUses: 9,
          expiresAtUtc: null,
          status: 'active',
          createdAt: now,
        },
      ],
      totalCount: 1,
      nextCursor: { sort_key: now.getTime(), id: 'et-1' },
    });
    pagination.decodeCursor.mockReturnValue({ sort_key: now.getTime(), id: 'et-0' });

    const res = await controller.list(
      { role: 'partner_admin', partner_id: 'partner-1' } as any,
      'tenant-1',
      '50',
      'cursor-raw',
    );

    expect(scope.assertTenantInScope).toHaveBeenCalledWith(
      { role: 'partner_admin', partner_id: 'partner-1' },
      'tenant-1',
    );
    expect(tokens.list).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-1',
        partnerId: 'partner-1',
        pageSize: 50,
      }),
    );
    expect(res).toEqual({
      data: [
        {
          token_id: 'et-1',
          tenant_id: 'tenant-1',
          partner_id: 'partner-1',
          site_id: null,
          description: 'Initial',
          token_preview: '...abcd1234',
          max_uses: 10,
          remaining_uses: 9,
          expires_at_utc: null,
          status: 'active',
          created_at: now.toISOString(),
        },
      ],
      total_count: 1,
      next_cursor: 'cursor',
    });
  });
});

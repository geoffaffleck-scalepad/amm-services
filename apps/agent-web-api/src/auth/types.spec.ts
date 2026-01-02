import { rolePrecedence } from './types';

describe('rolePrecedence', () => {
  it('orders roles', () => {
    expect(rolePrecedence('platform_admin')).toBeGreaterThan(rolePrecedence('partner_admin'));
    expect(rolePrecedence('partner_admin')).toBeGreaterThan(rolePrecedence('partner_editor'));
    expect(rolePrecedence('partner_editor')).toBeGreaterThan(rolePrecedence('partner_viewer'));
  });
});


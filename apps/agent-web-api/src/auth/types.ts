export type Role =
  | 'platform_admin'
  | 'partner_admin'
  | 'partner_editor'
  | 'partner_viewer';

export type AuthUser = {
  partner_user_id: string;
  sub: string;
  role: Role;
  partner_id: string | null;
  status: 'active' | 'inactive' | 'suspended';
};

export function rolePrecedence(role: Role): number {
  switch (role) {
    case 'platform_admin':
      return 4;
    case 'partner_admin':
      return 3;
    case 'partner_editor':
      return 2;
    case 'partner_viewer':
      return 1;
  }
}


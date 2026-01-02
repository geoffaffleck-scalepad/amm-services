-- Minimal seed data to make the API usable locally.

INSERT INTO partners (id, name, status)
VALUES ('sitetechnology', 'Site Technology', 'active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenants (id, partner_id, name, status, config)
VALUES ('tenant-dev', 'sitetechnology', 'Tenant Dev', 'active', '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO departments (tenant_id, name, description, status)
VALUES
  ('tenant-dev', 'Engineering', 'Dev team', 'active'),
  ('tenant-dev', 'Sales', 'Sales team', 'active')
ON CONFLICT DO NOTHING;

INSERT INTO application_catalog (canonical_name, type, vendor, category, app_keys, domain_keys)
VALUES
  ('Google Chrome', 'browser', 'Google', 'Browser', ARRAY['chrome'], ARRAY['google.com']),
  ('Slack', 'communication', 'Salesforce', 'Collaboration', ARRAY['slack'], ARRAY['slack.com'])
ON CONFLICT DO NOTHING;

-- NOTE: partner_users is intentionally NOT seeded, because it must match your
-- Cognito user's `sub`. See `docs/endpoints.md` for the INSERT/UPSERT statement.


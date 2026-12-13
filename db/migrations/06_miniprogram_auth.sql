-- Migration 06: WeChat Mini Program ("天门用工监测") Identity Binding Support

ALTER TABLE auth_users
ADD COLUMN IF NOT EXISTS wx_openid TEXT,
ADD COLUMN IF NOT EXISTS wx_bound_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_auth_users_wx_openid
ON auth_users (wx_openid)
WHERE wx_openid IS NOT NULL;

INSERT INTO admin_audit_logs (admin_id, action, details)
SELECT
    id,
    'DB_MIGRATION',
    '{"version": 6, "description": "Added wx_openid and wx_bound_at to auth_users for 天门用工监测 WeChat Mini Program"}'::jsonb
FROM auth_users
WHERE role = 'SUPER_ADMIN'
LIMIT 1;

-- Phase 5: Production-Grade Defense Upgrade

-- 1. Add must_change_password flag
ALTER TABLE auth_users
ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT true;

-- Ensure all SUPER_ADMINs do not have this flag by default
UPDATE auth_users SET must_change_password = false WHERE role = 'SUPER_ADMIN';

-- Create an audit log record for this migration
INSERT INTO admin_audit_logs (admin_id, action, details)
SELECT id, 'DB_MIGRATION', '{"version": 4, "description": "Applied Phase 5 Security Upgrades (must_change_password)"}'::jsonb
FROM auth_users WHERE role = 'SUPER_ADMIN' LIMIT 1;

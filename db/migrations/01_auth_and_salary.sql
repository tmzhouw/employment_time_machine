-- Migration: Create auth_users and add salary fields to monthly_reports

-- 1. Create auth_users table
CREATE TABLE IF NOT EXISTS auth_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID REFERENCES companies(id) ON DELETE CASCADE, -- NULL means Admin
    username TEXT NOT NULL UNIQUE, -- Phone number or credit code
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'ENTERPRISE', -- 'SUPER_ADMIN', 'TOWN_ADMIN', 'ENTERPRISE'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_login TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_auth_users_username ON auth_users(username);
CREATE INDEX IF NOT EXISTS idx_auth_users_company_id ON auth_users(company_id);

COMMENT ON TABLE auth_users IS 'Users table for portal authentication';
COMMENT ON COLUMN auth_users.company_id IS 'Associated company (NULL for admins)';

-- 2. Add salary and status fields to monthly_reports
ALTER TABLE monthly_reports 
ADD COLUMN IF NOT EXISTS salary_general NUMERIC(10, 2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS salary_tech NUMERIC(10, 2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'APPROVED'; -- 'PENDING', 'APPROVED', 'REJECTED'

COMMENT ON COLUMN monthly_reports.salary_general IS 'Average monthly salary for general workers (RMB)';
COMMENT ON COLUMN monthly_reports.salary_tech IS 'Average monthly salary for technical workers (RMB)';
COMMENT ON COLUMN monthly_reports.status IS 'Approval status for the report';
ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS town TEXT;

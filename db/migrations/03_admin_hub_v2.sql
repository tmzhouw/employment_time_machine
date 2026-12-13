-- Phase 4: Admin Hub V2 Database Updates

-- 1. Add manager_id to companies to allow custom assignment of reporting admins
ALTER TABLE public.companies 
ADD COLUMN IF NOT EXISTS manager_id UUID REFERENCES public.auth_users(id) ON DELETE SET NULL;

-- 2. Add is_active to auth_users for soft deactivation of accounts (default true)
ALTER TABLE public.auth_users 
ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

-- 3. Update existing TOWN_ADMIN role records to potentially support REPORTING_ADMIN functionality later.
-- We will keep the role name as TOWN_ADMIN for compatibility but treat it as a manager role.

-- 4. Create admin_audit_logs table
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    admin_id UUID REFERENCES public.auth_users(id) ON DELETE SET NULL,
    action VARCHAR(255) NOT NULL, -- e.g., 'CREATE_ENTERPRISE', 'RESET_PASSWORD', 'ASSIGN_MANAGER', 'EDIT_REPORT_DATA'
    target_company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
    target_user_id UUID REFERENCES public.auth_users(id) ON DELETE SET NULL,
    details JSONB, -- Store old/new values or other metadata
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Note: Ensure UUID extension is enabled if not already
-- CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

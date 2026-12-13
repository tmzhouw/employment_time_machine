-- Migration: Add salary_mgmt column and backfill data
-- Description: Adds a dedicated column for management salary and syncs data from shortage_detail.

ALTER TABLE monthly_reports ADD COLUMN IF NOT EXISTS salary_mgmt NUMERIC DEFAULT 0;

-- Backfill data from JSONB field if it exists
UPDATE monthly_reports 
SET salary_mgmt = (shortage_detail->>'salary_mgmt')::numeric 
WHERE shortage_detail ? 'salary_mgmt' AND (salary_mgmt IS NULL OR salary_mgmt = 0);

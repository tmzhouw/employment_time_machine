-- Migration: Add planned_recruitment to monthly_reports

ALTER TABLE monthly_reports 
ADD COLUMN IF NOT EXISTS planned_recruitment INT DEFAULT 0;

COMMENT ON COLUMN monthly_reports.planned_recruitment IS 'Planned/urgent recruitment goal for the current month';

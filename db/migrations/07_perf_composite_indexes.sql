-- Migration 07: Performance composite and single-column indexes
-- Idempotent index creation for companies & monthly_reports high-frequency queries

CREATE INDEX IF NOT EXISTS idx_companies_industry
    ON companies(industry);

CREATE INDEX IF NOT EXISTS idx_companies_town_industry
    ON companies(town, industry);

CREATE INDEX IF NOT EXISTS idx_monthly_reports_status_month
    ON monthly_reports(status, report_month);

CREATE INDEX IF NOT EXISTS idx_monthly_reports_company_month_desc
    ON monthly_reports(company_id, report_month DESC);

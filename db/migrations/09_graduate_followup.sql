-- 09_graduate_followup.sql
-- 2026届高校毕业生实名回访与就业去向档案库（独立表，以18位身份证号为唯一主键，便于后续与正式档案库合并）

CREATE TABLE IF NOT EXISTS public.graduate_records (
  id SERIAL PRIMARY KEY,
  row_index INT NOT NULL DEFAULT 0,
  id_card VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(64) NOT NULL,
  phone VARCHAR(32) NOT NULL DEFAULT '',
  gender VARCHAR(8) NOT NULL DEFAULT '',
  birth_year INT,
  registration_source VARCHAR(32) NOT NULL DEFAULT '',
  difficulty_type VARCHAR(64) NOT NULL DEFAULT '00-不属于困难情况',

  -- 电话回访流转与防撞单锁
  call_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  call_attempts INT NOT NULL DEFAULT 0,
  last_call_outcome VARCHAR(32) NOT NULL DEFAULT '',
  locked_by VARCHAR(64),
  locked_until TIMESTAMPTZ,
  caller_name VARCHAR(64) NOT NULL DEFAULT '',
  called_at TIMESTAMPTZ,

  -- 就业局原表 8 个黄色核心列 (D, E, F, H, I, J, K, Q)
  employment_status VARCHAR(32) NOT NULL DEFAULT '',
  employment_destination VARCHAR(64) NOT NULL DEFAULT '',
  service_content VARCHAR(160) NOT NULL DEFAULT '',
  job_intention_city VARCHAR(64) NOT NULL DEFAULT '',
  job_intention_district VARCHAR(64) NOT NULL DEFAULT '',
  employment_province VARCHAR(64) NOT NULL DEFAULT '',
  employment_city VARCHAR(64) NOT NULL DEFAULT '',
  job_success_date VARCHAR(16) NOT NULL DEFAULT '',

  -- 就业局原表蓝色选填列 (L, M, O, P, R, S)
  job_intention VARCHAR(120) NOT NULL DEFAULT '',
  expected_salary VARCHAR(16) NOT NULL DEFAULT '',
  recommendation_count INT,
  recommendation_result VARCHAR(32) NOT NULL DEFAULT '',
  contact_info VARCHAR(80) NOT NULL DEFAULT '',
  remarks VARCHAR(120) NOT NULL DEFAULT '',

  -- 话术跟进扩展明细（政策宣讲、推岗、培训、加微信、历次拨打轨迹）
  followup_meta JSONB NOT NULL DEFAULT '{}'::jsonb,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_graduate_records_status
  ON public.graduate_records (call_status, row_index);
CREATE INDEX IF NOT EXISTS idx_graduate_records_phone
  ON public.graduate_records (phone);
CREATE INDEX IF NOT EXISTS idx_graduate_records_called_at
  ON public.graduate_records (called_at DESC);

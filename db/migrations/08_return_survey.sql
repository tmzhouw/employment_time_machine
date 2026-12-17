-- 2026年度天门市外出务工经商人员返乡就业创业意愿情况调查问卷
-- 匿名答卷数据表（支持 PostgreSQL / Supabase 双引擎）

CREATE TABLE IF NOT EXISTS public.survey_responses (
    id SERIAL PRIMARY KEY,
    receipt_code VARCHAR(32) NOT NULL UNIQUE,
    answers JSONB NOT NULL DEFAULT '{}'::jsonb,
    other_texts JSONB NOT NULL DEFAULT '{}'::jsonb,
    duration_seconds INT NOT NULL DEFAULT 0,
    user_agent VARCHAR(255),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_survey_responses_submitted_at
    ON public.survey_responses (submitted_at DESC, id DESC);

COMMENT ON TABLE public.survey_responses IS '2026年度天门市外出务工经商人员返乡就业创业意愿调查问卷答卷表';

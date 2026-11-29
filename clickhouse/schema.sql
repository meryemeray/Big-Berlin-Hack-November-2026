-- NutriLabel x NutriGuard — ClickHouse 3-Layer OLAP + AI Observability Schema
-- Privacy & Performance Rationale:
--   1. Zero-PII Schema by Construction: `feed_telemetry_raw` has NO columns for post text,
--      captions, author handles, or user IDs — only opt-in anonymous aggregate enums
--      (domain, grade, flag, action, latency_ms), making user surveillance structurally impossible.
--   2. Real-Time Rollups: `feed_telemetry_hourly_mv` streams directly into an
--      `AggregatingMergeTree` using `sumState` + `quantilesState` for sub-15 ms platform
--      transparency queries (Claims vs. Reality) without rescanning raw rows.
-- Designed for ClickHouse Cloud (use async_insert=1 on single-event live HTTP inserts)

CREATE DATABASE IF NOT EXISTS nutrilabel;

-- 1. Macro Platform Audit Snapshots (Tavily + gemini-decision-1 + gemini-4-hydrogen)
CREATE TABLE IF NOT EXISTS nutrilabel.platform_audit_snapshots (
    domain String,
    display_name String,
    policy_grade LowCardinality(String),
    observed_grade Nullable(String),
    effective_grade LowCardinality(String),
    pillar_data_privacy UInt8,
    pillar_ai_training UInt8,
    pillar_dark_patterns UInt8,
    pillar_algorithmic_wellbeing UInt8,
    pillar_user_control UInt8,
    decision_probs Map(String, Float32),
    tavily_mapped_urls UInt16,
    tavily_extracted_docs UInt16,
    tavily_news_incidents UInt16,
    tavily_review_signals UInt16 DEFAULT 0,
    quote_count UInt16,
    scanned_at DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(scanned_at)
ORDER BY (domain, scanned_at);

-- Idempotent migration for existing deployments created before Tavily Stage 4 review signals
ALTER TABLE nutrilabel.platform_audit_snapshots
    ADD COLUMN IF NOT EXISTS tavily_review_signals UInt16 DEFAULT 0 AFTER tavily_news_incidents;

-- 2a. Raw Strictly-Anonymous On-Device Telemetry (ZERO post text, ZERO user IDs)
CREATE TABLE IF NOT EXISTS nutrilabel.feed_telemetry_raw (
    domain LowCardinality(String),
    grade LowCardinality(String),
    flag LowCardinality(String),
    action LowCardinality(String),
    latency_ms Float32,
    model_version LowCardinality(String),
    event_count UInt32 DEFAULT 1,
    ts DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(ts)
ORDER BY (domain, flag, grade, ts);

-- 2b. Hourly Rollup Target (AggregatingMergeTree for sub-15ms real-time dashboards)
CREATE TABLE IF NOT EXISTS nutrilabel.feed_telemetry_hourly_agg (
    domain LowCardinality(String),
    flag LowCardinality(String),
    grade LowCardinality(String),
    action LowCardinality(String),
    hour_bucket DateTime('UTC'),
    total_events AggregateFunction(sum, UInt64),
    latency_quantiles AggregateFunction(quantiles(0.5, 0.95), Float32)
)
ENGINE = AggregatingMergeTree()
PARTITION BY toYYYYMM(hour_bucket)
ORDER BY (domain, flag, grade, action, hour_bucket);

-- 2c. Real-Time Materialized View (explicit TO target_table; GROUP BY matches ORDER BY prefix)
CREATE MATERIALIZED VIEW IF NOT EXISTS nutrilabel.feed_telemetry_hourly_mv
TO nutrilabel.feed_telemetry_hourly_agg
AS
SELECT
    domain,
    flag,
    grade,
    action,
    toStartOfHour(ts) AS hour_bucket,
    sumState(toUInt64(event_count)) AS total_events,
    quantilesState(0.5, 0.95)(latency_ms) AS latency_quantiles
FROM nutrilabel.feed_telemetry_raw
GROUP BY domain, flag, grade, action, hour_bucket;

-- 3. AI Model Benchmark Observability (4-way: Regex vs Base vs Distil Variants vs Gemini Decision 1)
CREATE TABLE IF NOT EXISTS nutrilabel.ai_benchmark_traces (
    run_id String,
    model_id LowCardinality(String),
    model_tier LowCardinality(String),
    offline UInt8,
    dataset_split LowCardinality(String),
    example_id String,
    bucket LowCardinality(String),
    expected_flag LowCardinality(String),
    predicted_flag LowCardinality(String),
    expected_grade LowCardinality(String),
    predicted_grade LowCardinality(String),
    is_exact_flag UInt8,
    json_valid UInt8,
    think_leaked UInt8,
    latency_ms Float32,
    cloud_bytes UInt32,
    recorded_at DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = MergeTree()
ORDER BY (run_id, model_tier, model_id, example_id);

-- 4. Vonage Verify v2 Strict-Mode 2FA Audit Log
CREATE TABLE IF NOT EXISTS nutrilabel.strict_mode_audit_log (
    request_id String,
    action_type LowCardinality(String),
    outcome LowCardinality(String),
    ts DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = MergeTree()
ORDER BY (ts, request_id);

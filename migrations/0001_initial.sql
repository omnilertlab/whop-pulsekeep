-- PulseKeep D1 schema — 0001_initial.sql
-- Engineered for ultra-low write volume and <5ms reads. All lookups hit an index.
-- No KV anywhere. Public embed reads go through the Cloudflare Cache API, never D1 writes.

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,              -- biz_... account id (Whop)
  slug TEXT NOT NULL UNIQUE,        -- public embed slug, e.g. "omnilert-lab"
  title TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free','pro','scale')),
  accent TEXT,                      -- Scale white-label accent hex, nullable
  white_label INTEGER NOT NULL DEFAULT 0,
  installed_at TEXT NOT NULL,
  uninstalled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_companies_slug ON companies(slug);

CREATE TABLE IF NOT EXISTS experiences (
  id TEXT PRIMARY KEY,              -- exp_...
  company_id TEXT NOT NULL REFERENCES companies(id),
  title TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_experiences_company ON experiences(company_id);

CREATE TABLE IF NOT EXISTS onboarding_tracks (
  id TEXT PRIMARY KEY,              -- trk_... (our id) or preset key
  company_id TEXT NOT NULL REFERENCES companies(id),
  preset TEXT,                      -- trading | ecommerce | coaching | custom
  title TEXT NOT NULL,
  steps_json TEXT NOT NULL DEFAULT '[]',  -- [{id,title,detail,resource_url,day}]
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tracks_company ON onboarding_tracks(company_id, is_active);

CREATE TABLE IF NOT EXISTS member_progress (
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL,            -- Whop user id (sub from verified JWT)
  experience_id TEXT,
  goal TEXT,                        -- goal-picker choice
  checklist_json TEXT NOT NULL DEFAULT '{}', -- {step_id: completed_at_iso}
  activated_at TEXT,                -- first checklist completion
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  is_silent INTEGER NOT NULL DEFAULT 1,     -- no checklist activity yet
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (company_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_progress_silent ON member_progress(company_id, is_silent);

CREATE TABLE IF NOT EXISTS verified_wins (
  id TEXT PRIMARY KEY,              -- win_...
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL,
  member_display TEXT NOT NULL,     -- display name as approved
  title TEXT NOT NULL,
  detail TEXT,
  amount_cents INTEGER,             -- optional outcome amount
  currency TEXT DEFAULT 'usd',
  tenure_days INTEGER NOT NULL DEFAULT 0, -- membership tenure at submit time
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  approved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_wins_company_status ON verified_wins(company_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS risk_events (
  id TEXT PRIMARY KEY,              -- risk_...
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('payment_failed','requires_action','cancel_at_period_end','silent_member','trial_ending','payment_recovered')),
  amount_cents INTEGER,
  currency TEXT DEFAULT 'usd',
  recovery_url TEXT,                -- 3DS recovery_url when present
  decline_code TEXT,
  failure_message TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','recovered','dismissed')),
  source_event_id TEXT,             -- webhook-id that created it
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_risk_company_status ON risk_events(company_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_risk_user ON risk_events(company_id, user_id, status);

CREATE TABLE IF NOT EXISTS webhook_receipts (
  webhook_id TEXT PRIMARY KEY,      -- msg_... ; idempotency dedupe key
  event_type TEXT NOT NULL,
  account_id TEXT,
  received_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_receipts_type ON webhook_receipts(event_type, received_at DESC);

CREATE TABLE IF NOT EXISTS entitlements (
  company_id TEXT PRIMARY KEY REFERENCES companies(id),
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free','pro','scale')),
  checkout_configuration_id TEXT,
  receipt_id TEXT,
  current_period_end TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

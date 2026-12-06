-- 0004_day0_experience_scoped.sql — Experience-scoped Day-0 mode (6 Dec 2026).
-- A fresh install's experience is unmapped until its first member joins:
-- no webhook or Whop API call can link a product-gated hub before that
-- (live-proven 6 Dec 2026). Instead of stopping at a setup card, the
-- Experience view runs in Day-0 mode: the goal picker, checklist and
-- "Log a win" all work immediately, persisted here keyed by experience_id
-- with NO company yet. When the first member webhook arrives carrying
-- both experience_id and company_id, attachDay0Rows moves these rows into
-- member_progress / verified_wins under that company and deletes them
-- here, so nothing is lost. These tables deliberately have no company_id
-- column (and no FK to companies) — the company is genuinely unknown.
CREATE TABLE IF NOT EXISTS day0_progress (
  experience_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  goal TEXT,
  preset TEXT,
  checklist_json TEXT NOT NULL DEFAULT '{}',
  activated_at TEXT,
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  is_silent INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (experience_id, user_id)
);
CREATE TABLE IF NOT EXISTS day0_wins (
  id TEXT PRIMARY KEY,
  experience_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  member_display TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT,
  amount_cents INTEGER,
  currency TEXT DEFAULT 'usd',
  tenure_days INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  approved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_day0_wins_experience ON day0_wins(experience_id, created_at DESC);

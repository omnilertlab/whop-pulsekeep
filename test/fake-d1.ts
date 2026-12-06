// Minimal in-memory D1Database-compatible fake for Vitest (node env).
// Implements prepare(sql).bind(...).run()/.all()/.first() for the exact SQL
// the server issues: INSERT [OR REPLACE|OR IGNORE], SELECT ... WHERE ...
// [ORDER BY ...] [LIMIT n], UPDATE ... SET ... WHERE ... , DELETE ... WHERE ...
// . No network, no wrangler, no real D1. Tracks read/write counts so tests
// can assert zero-write behaviour (e.g. public embeds).

export type Row = Record<string, unknown>;

const PRIMARY_KEYS: Record<string, string[]> = {
  companies: ["id"],
  experiences: ["id"],
  onboarding_tracks: ["id"],
  member_progress: ["company_id", "user_id"],
  verified_wins: ["id"],
  risk_events: ["id"],
  webhook_receipts: ["webhook_id"],
  entitlements: ["company_id"],
  alert_settings: ["company_id"],
  // Day-0 (6 Dec 2026): experience-scoped rows with no company yet.
  day0_progress: ["experience_id", "user_id"],
  day0_wins: ["id"],
};

const TABLES = Object.keys(PRIMARY_KEYS);

function norm(sql: string): string {
  return sql.replace(/\s+/g, " ").trim();
}

interface Condition {
  column: string;
  op: "=" | "IS NULL" | "IS NOT NULL" | "IN";
  paramIndex: number | null; // index into bound params for "="; null otherwise
  paramIndices?: number[]; // bound-param indexes for "IN"
  literal: unknown; // literal value for "= 'x'" / "= 1"; undefined when param-bound
}

function parseConditions(where: string): Condition[] {
  if (!where) return [];
  const parts = where.split(/\s+AND\s+/i);
  let paramCursor = 0;
  return parts.map((part) => {
    const trimmed = part.trim();
    const isNull = /^(\w+)\s+IS\s+NULL$/i.exec(trimmed);
    if (isNull) return { column: isNull[1] as string, op: "IS NULL" as const, paramIndex: null, literal: undefined };
    const isNotNull = /^(\w+)\s+IS\s+NOT\s+NULL$/i.exec(trimmed);
    if (isNotNull) return { column: isNotNull[1] as string, op: "IS NOT NULL" as const, paramIndex: null, literal: undefined };
    // col IN (?, ?, ...) — real D1 supports this; consume one param per "?".
    const inList = /^(\w+)\s+IN\s*\(([^)]*)\)$/i.exec(trimmed);
    if (inList) {
      const slots = (inList[2] as string).split(",").map((s) => s.trim()).filter(Boolean);
      if (slots.length === 0 || slots.some((s) => s !== "?")) {
        throw new Error(`fake-d1: only "?" placeholders supported in IN list: "${trimmed}"`);
      }
      const paramIndices = slots.map(() => paramCursor++);
      return { column: inList[1] as string, op: "IN" as const, paramIndex: null, paramIndices, literal: undefined };
    }
    const eq = /^(\w+)\s*=\s*(.+)$/.exec(trimmed);
    if (!eq) throw new Error(`fake-d1: unsupported condition "${trimmed}"`);
    const column = eq[1] as string;
    const rhs = (eq[2] as string).trim();
    if (rhs === "?") {
      return { column, op: "=" as const, paramIndex: paramCursor++, literal: undefined };
    }
    const quoted = /^'(.*)'$/.exec(rhs);
    if (quoted) return { column, op: "=" as const, paramIndex: null, literal: quoted[1] };
    const num = Number(rhs);
    if (Number.isFinite(num)) return { column, op: "=" as const, paramIndex: null, literal: num };
    throw new Error(`fake-d1: unsupported RHS "${rhs}"`);
  });
}

function rowMatches(row: Row, conditions: Condition[], params: unknown[]): boolean {
  return conditions.every((cond) => {
    const value = row[cond.column];
    if (cond.op === "IS NULL") return value === null || value === undefined;
    if (cond.op === "IS NOT NULL") return value !== null && value !== undefined;
    if (cond.op === "IN") {
      const allowed = (cond.paramIndices ?? []).map((i) => params[i]);
      return allowed.includes(value);
    }
    const expected = cond.paramIndex !== null ? params[cond.paramIndex] : cond.literal;
    return value === expected;
  });
}

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  return String(a) < String(b) ? -1 : 1;
}

class FakeStatement {
  private params: unknown[] = [];

  constructor(
    private readonly db: FakeD1,
    private readonly sql: string,
  ) {}

  bind(...params: unknown[]): this {
    this.params = params;
    return this;
  }

  async run(): Promise<{ success: boolean; meta: { changes: number } }> {
    const sql = norm(this.sql);
    const insert = /^INSERT(?: OR (REPLACE|IGNORE))? INTO (\w+) \(([^)]+)\) VALUES \(([^)]+)\)$/i.exec(sql);
    if (insert) {
      const mode = insert[1] as string | undefined;
      const table = insert[2] as string;
      const cols = (insert[3] as string).split(",").map((c) => c.trim());
      const placeholders = (insert[4] as string).split(",").map((c) => c.trim());
      if (placeholders.some((p) => p !== "?")) {
        throw new Error(`fake-d1: only "?" placeholders supported in INSERT: ${sql}`);
      }
      if (cols.length !== this.params.length) {
        throw new Error(`fake-d1: INSERT param count mismatch: ${sql}`);
      }
      const row: Row = {};
      cols.forEach((col, i) => {
        row[col] = this.params[i];
      });
      const pk = PRIMARY_KEYS[table] ?? ["id"];
      const existingIdx = this.db.tables[table]?.findIndex((r) =>
        pk.every((k) => r[k] === row[k]),
      );
      if (existingIdx !== undefined && existingIdx >= 0) {
        if (mode === "IGNORE") return { success: true, meta: { changes: 0 } };
        (this.db.tables[table] as Row[])[existingIdx] = row;
        this.db.writeCount += 1;
        return { success: true, meta: { changes: 1 } };
      }
      (this.db.tables[table] as Row[]).push(row);
      this.db.writeCount += 1;
      return { success: true, meta: { changes: 1 } };
    }

    const update = /^UPDATE (\w+) SET (.+?) WHERE (.+)$/i.exec(sql);
    if (update) {
      const table = update[1] as string;
      const setPart = update[2] as string;
      const wherePart = update[3] as string;
      const assignments = setPart.split(",").map((a) => a.trim());
      const setCols: string[] = [];
      let paramCursor = 0;
      for (const a of assignments) {
        const m = /^(\w+)\s*=\s*\?$/i.exec(a);
        if (!m) throw new Error(`fake-d1: unsupported SET assignment "${a}"`);
        setCols.push(m[1] as string);
        paramCursor += 1;
      }
      const conditions = parseConditions(wherePart);
      const whereParams = this.params.slice(paramCursor);
      let changes = 0;
      for (const row of this.db.tables[table] as Row[]) {
        if (!rowMatches(row, conditions, whereParams)) continue;
        setCols.forEach((col, i) => {
          row[col] = this.params[i];
        });
        changes += 1;
      }
      this.db.writeCount += changes;
      return { success: true, meta: { changes } };
    }

    // DELETE FROM <table> [WHERE ...] — used by the Day-0 backfill, which
    // moves rows out of the day0_* tables once their company is known.
    const del = /^DELETE FROM (\w+)(?: WHERE (.+))?$/i.exec(sql);
    if (del) {
      const table = del[1] as string;
      const wherePart = del[2] as string | undefined;
      const before = (this.db.tables[table] as Row[]).length;
      if (!wherePart) {
        this.db.tables[table] = [];
      } else {
        const conditions = parseConditions(wherePart);
        this.db.tables[table] = (this.db.tables[table] as Row[]).filter(
          (row) => !rowMatches(row, conditions, this.params),
        );
      }
      const changes = before - (this.db.tables[table] as Row[]).length;
      this.db.writeCount += changes;
      return { success: true, meta: { changes } };
    }

    throw new Error(`fake-d1: unsupported statement for run(): ${sql}`);
  }

  async all(): Promise<{ results: Row[] }> {
    const rows = this.select();
    return { results: rows.map((r) => ({ ...r })) };
  }

  async first(): Promise<Row | null> {
    const rows = this.select();
    return rows.length > 0 ? { ...(rows[0] as Row) } : null;
  }

  private select(): Row[] {
    const sql = norm(this.sql);
    const m =
      /^SELECT (.+?) FROM (\w+)(?: WHERE (.+?))?(?: ORDER BY (.+?))?(?: LIMIT (\d+))?$/.exec(sql);
    if (!m) throw new Error(`fake-d1: unsupported SELECT: ${sql}`);
    this.db.readCount += 1;
    const colsPart = (m[1] as string).trim();
    const table = m[2] as string;
    const wherePart = m[3] as string | undefined;
    const orderPart = m[4] as string | undefined;
    const limitPart = m[5] as string | undefined;

    let rows = [...(this.db.tables[table] as Row[])];
    if (wherePart) {
      const conditions = parseConditions(wherePart);
      rows = rows.filter((row) => rowMatches(row, conditions, this.params));
    }
    if (orderPart) {
      const keys = orderPart.split(",").map((k) => {
        const parts = k.trim().split(/\s+/);
        return { col: parts[0] as string, desc: (parts[1] ?? "").toUpperCase() === "DESC" };
      });
      rows.sort((a, b) => {
        for (const { col, desc } of keys) {
          const cmp = compareValues(a[col], b[col]);
          if (cmp !== 0) return desc ? -cmp : cmp;
        }
        return 0;
      });
    }
    if (limitPart) rows = rows.slice(0, Number(limitPart));

    const countMatch = /^COUNT\(\*\) AS (\w+)$/i.exec(colsPart);
    if (countMatch) return [{ [countMatch[1] as string]: rows.length }];
    if (colsPart === "*") return rows;
    const cols = colsPart.split(",").map((c) => {
      const alias = /^(\w+)(?:\s+AS\s+(\w+))?$/i.exec(c.trim());
      if (!alias) throw new Error(`fake-d1: unsupported column "${c}"`);
      return { name: alias[1] as string, out: (alias[2] ?? alias[1]) as string };
    });
    return rows.map((row) => {
      const out: Row = {};
      for (const { name, out: key } of cols) out[key] = row[name];
      return out;
    });
  }
}

export class FakeD1 {
  tables: Record<string, Row[]> = {};
  writeCount = 0;
  readCount = 0;

  constructor() {
    for (const t of TABLES) this.tables[t] = [];
  }

  prepare(sql: string): FakeStatement {
    return new FakeStatement(this, sql);
  }

  resetCounts(): void {
    this.writeCount = 0;
    this.readCount = 0;
  }

  /** Direct row access for assertions (returns live rows — read-only use). */
  rows(table: string): Row[] {
    return this.tables[table] as Row[];
  }
}

// ---- Seed helpers (tests) -------------------------------------------------

export async function seedCompany(
  db: FakeD1,
  overrides: Partial<{
    id: string;
    slug: string;
    title: string;
    plan: string;
    white_label: number;
  }> = {},
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      "INSERT INTO companies (id, slug, title, plan, white_label, installed_at, uninstalled_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      overrides.id ?? "biz_A",
      overrides.slug ?? "company-a",
      overrides.title ?? "Company A",
      overrides.plan ?? "free",
      overrides.white_label ?? 0,
      now,
      null,
      now,
      now,
    )
    .run();
}

export async function seedWin(
  db: FakeD1,
  overrides: Partial<{
    id: string;
    company_id: string;
    user_id: string;
    member_display: string;
    title: string;
    status: string;
  }> = {},
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      "INSERT INTO verified_wins (id, company_id, user_id, member_display, title, detail, amount_cents, currency, tenure_days, status, created_at, approved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      overrides.id ?? `win_${Math.random().toString(36).slice(2, 10)}`,
      overrides.company_id ?? "biz_A",
      overrides.user_id ?? "user_1",
      overrides.member_display ?? "Member One",
      overrides.title ?? "First win",
      null,
      null,
      "usd",
      5,
      overrides.status ?? "approved",
      now,
      null,
    )
    .run();
}

export async function seedMember(
  db: FakeD1,
  overrides: Partial<{ company_id: string; user_id: string; is_silent: number }> = {},
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      "INSERT INTO member_progress (company_id, user_id, experience_id, goal, checklist_json, activated_at, last_seen_at, is_silent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      overrides.company_id ?? "biz_A",
      overrides.user_id ?? "user_1",
      null,
      null,
      "{}",
      null,
      now,
      overrides.is_silent ?? 1,
      now,
    )
    .run();
}

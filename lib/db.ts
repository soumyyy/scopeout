import { mkdirSync } from "node:fs";

type Row = Record<string, unknown>;
type Query = (text: string, params?: unknown[]) => Promise<Row[]>;

const SCHEMA = [
  `create table if not exists guides (
    slug text not null, version int not null, data jsonb not null, created_at timestamptz not null default now(),
    primary key (slug, version))`,
  `create table if not exists runs (
    id text primary key, input text not null, input_key text not null, visitor text not null,
    status text not null default 'running', stage text not null default 'start',
    slug text, draft jsonb, problem jsonb, usage jsonb,
    created_at timestamptz not null default now(), heartbeat_at timestamptz not null default now(), finished_at timestamptz)`,
  `create unique index if not exists runs_one_active on runs (input_key) where status = 'running'`,
  `alter table runs add column if not exists joined text`,
  `create unique index if not exists runs_one_per_app on runs (slug) where status = 'running'`,
  `create index if not exists runs_created on runs (created_at)`,
  `create table if not exists run_events (
    run_id text not null references runs(id) on delete cascade, seq int not null, type text not null,
    data jsonb not null, at timestamptz not null default now(), primary key (run_id, seq))`,
];

type Store = { query: Query; transaction: <T>(work: (query: Query) => Promise<T>) => Promise<T> };

async function connect(): Promise<Store> {
  let query: Query;
  let transaction: Store["transaction"];
  if (process.env.DATABASE_URL) {
    const { default: postgres } = await import("postgres");
    const sql = postgres(process.env.DATABASE_URL, { max: 5, idle_timeout: 20, prepare: false, onnotice: () => {} });
    query = async (text, params = []) => (await sql.unsafe(text, params as never[])) as unknown as Row[];
    transaction = async (work) =>
      (await sql.begin((tx) => work(async (text, params = []) => (await tx.unsafe(text, params as never[])) as unknown as Row[]))) as never;
  } else {
    if (process.env.VERCEL) throw new Error("DATABASE_URL is not set");
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = process.env.SCOPEOUT_DATA_DIR ?? ".data/pg";
    mkdirSync(dir, { recursive: true });
    const pg = await PGlite.create(dir);
    query = async (text, params = []) => (await pg.query<Row>(text, params)).rows;
    transaction = (work) => pg.transaction((tx) => work(async (text, params = []) => (await tx.query<Row>(text, params)).rows)) as never;
  }
  for (const statement of SCHEMA) await query(statement);
  return { query, transaction };
}

// Kept on globalThis so dev reloads share one embedded database.
const store = globalThis as unknown as { __scopeoutDb?: Promise<Store> };

function open(): Promise<Store> {
  store.__scopeoutDb ??= connect().catch((err) => {
    store.__scopeoutDb = undefined;
    throw err;
  });
  return store.__scopeoutDb;
}

export async function db(text: string, params: unknown[] = []): Promise<Row[]> {
  return (await open()).query(text, params);
}

/** All of it happens, or none of it does. */
export async function transaction<T>(work: (query: Query) => Promise<T>): Promise<T> {
  return (await open()).transaction(work);
}

/** postgres.js returns jsonb parsed; a value stored through a text parameter may still be a string. */
export function json<T>(value: unknown): T {
  return (typeof value === "string" ? JSON.parse(value) : value) as T;
}

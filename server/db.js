import pg from "pg";

if (!process.env.DATABASE_URL)
  throw new Error("Set DATABASE_URL to the PostgreSQL connection URL");
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
pool.on("error", (error) =>
  console.error("Idle PostgreSQL connection failed", error.code),
);
await pool.query(`  CREATE TABLE IF NOT EXISTS workspace_model (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    state_json TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS scenarios (
    id SERIAL PRIMARY KEY,
    source_scenario_id INTEGER,
    source_name TEXT NOT NULL DEFAULT 'Legacy snapshot',
    source_revision INTEGER,
    description TEXT NOT NULL DEFAULT '',
    revision INTEGER NOT NULL DEFAULT 1,
    name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
    state_json TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS scenario_revisions (
    id SERIAL PRIMARY KEY,
    scenario_id INTEGER NOT NULL,
    revision INTEGER NOT NULL,
    state_json TEXT NOT NULL,
    change_note TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(scenario_id, revision),
    FOREIGN KEY(scenario_id) REFERENCES scenarios(id) ON DELETE CASCADE
  );
  ALTER TABLE scenario_revisions ADD COLUMN IF NOT EXISTS merged_from_id INTEGER;
  ALTER TABLE scenario_revisions ADD COLUMN IF NOT EXISTS merged_from_revision INTEGER;
  CREATE TABLE IF NOT EXISTS product_photos (
    id TEXT PRIMARY KEY,
    mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
    data BYTEA NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 5242880),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

export async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

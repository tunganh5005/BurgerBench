import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dataDir = process.env.BURGER_DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || join(root, 'data');
mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(join(dataDir, 'burger-bench.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS workspace_model (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    state_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS scenarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
    state_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const scenarioColumns = new Set(db.prepare('PRAGMA table_info(scenarios)').all().map(column => column.name));
if (!scenarioColumns.has('description')) db.exec("ALTER TABLE scenarios ADD COLUMN description TEXT NOT NULL DEFAULT ''");
if (!scenarioColumns.has('source_scenario_id')) db.exec('ALTER TABLE scenarios ADD COLUMN source_scenario_id INTEGER');
if (!scenarioColumns.has('source_name')) db.exec("ALTER TABLE scenarios ADD COLUMN source_name TEXT NOT NULL DEFAULT 'Legacy snapshot'");
if (!scenarioColumns.has('revision')) db.exec('ALTER TABLE scenarios ADD COLUMN revision INTEGER NOT NULL DEFAULT 1');
if (!scenarioColumns.has('source_revision')) db.exec('ALTER TABLE scenarios ADD COLUMN source_revision INTEGER');
db.exec(`
  CREATE TABLE IF NOT EXISTS scenario_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scenario_id INTEGER NOT NULL,
    revision INTEGER NOT NULL,
    state_json TEXT NOT NULL,
    change_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(scenario_id, revision),
    FOREIGN KEY(scenario_id) REFERENCES scenarios(id) ON DELETE CASCADE
  );
  INSERT OR IGNORE INTO scenario_revisions (scenario_id, revision, state_json, change_note, created_at)
    SELECT id, revision, state_json, 'Imported existing snapshot', updated_at FROM scenarios;
`);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

const parseState = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('State must be a JSON object');
  return JSON.stringify(value);
};
const parseName = value => {
  const name = String(value || '').trim();
  if (!name || name.length > 80) throw new Error('Scenario name must be 1–80 characters');
  return name;
};
const parseDescription = value => {
  const description = String(value || '').trim();
  if (description.length > 500) throw new Error('Scenario notes must be 500 characters or fewer');
  return description;
};
const scenarioPayload = row => ({
  id: row.id,
  name: row.name,
  description: row.description,
  sourceScenarioId: row.source_scenario_id,
  sourceName: row.source_name,
  sourceRevision: row.source_revision,
  revision: row.revision,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  ...(row.state_json ? { state: JSON.parse(row.state_json) } : {})
});

app.get('/api/health', (_req, res) => res.json({ ok: true, database: 'sqlite', now: new Date().toISOString() }));
app.get('/api/model', (_req, res) => {
  const row = db.prepare('SELECT state_json, updated_at FROM workspace_model WHERE id = 1').get();
  res.json(row ? { state: JSON.parse(row.state_json), updatedAt: row.updated_at } : { state: null, updatedAt: null });
});
app.put('/api/model', (req, res) => {
  try {
    const json = parseState(req.body.state);
    db.prepare(`INSERT INTO workspace_model (id, state_json, updated_at) VALUES (1, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = CURRENT_TIMESTAMP`).run(json);
    res.json({ ok: true });
  } catch (error) { res.status(400).json({ error: error.message }); }
});
app.get('/api/scenarios', (_req, res) => {
  const rows = db.prepare(`SELECT id, name, description, source_scenario_id, source_name, source_revision, revision, created_at, updated_at
    FROM scenarios ORDER BY updated_at DESC, id DESC`).all();
  res.json({ scenarios: rows.map(scenarioPayload) });
});
app.get('/api/scenarios/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM scenarios WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Scenario not found' });
  res.json(scenarioPayload(row));
});
app.get('/api/scenarios/:id/revisions', (req, res) => {
  const scenario = db.prepare('SELECT id FROM scenarios WHERE id = ?').get(Number(req.params.id));
  if (!scenario) return res.status(404).json({ error: 'Scenario not found' });
  const rows = db.prepare(`SELECT revision, change_note, created_at FROM scenario_revisions
    WHERE scenario_id = ? ORDER BY revision DESC`).all(scenario.id);
  res.json({ revisions: rows.map(row => ({ revision: row.revision, changeNote: row.change_note, createdAt: row.created_at })) });
});
app.post('/api/scenarios', (req, res) => {
  try {
    const name = parseName(req.body.name);
    const description = parseDescription(req.body.description);
    const sourceType = req.body.sourceType;
    let sourceScenarioId = null;
    let sourceName;
    let sourceRevision = null;
    let json;

    if (sourceType === 'current') {
      sourceName = 'Current working model';
      json = parseState(req.body.state);
    } else if (sourceType === 'scenario') {
      sourceScenarioId = Number(req.body.sourceScenarioId);
      const source = db.prepare('SELECT id, name, revision, state_json FROM scenarios WHERE id = ?').get(sourceScenarioId);
      if (!source) throw new Error('The selected source scenario no longer exists');
      sourceName = source.name;
      sourceRevision = source.revision;
      json = source.state_json;
    } else {
      throw new Error('Choose a source for the new scenario');
    }

    let row;
    db.exec('BEGIN');
    try {
      const result = db.prepare(`INSERT INTO scenarios
        (name, description, state_json, source_scenario_id, source_name, source_revision, revision)
        VALUES (?, ?, ?, ?, ?, ?, 1)`).run(name, description, json, sourceScenarioId, sourceName, sourceRevision);
      row = db.prepare('SELECT * FROM scenarios WHERE id = ?').get(result.lastInsertRowid);
      db.prepare(`INSERT INTO scenario_revisions (scenario_id, revision, state_json, change_note)
        VALUES (?, 1, ?, ?)`).run(row.id, json, `Created from ${sourceName}${sourceRevision ? ` (revision ${sourceRevision})` : ''}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    res.status(201).json(scenarioPayload(row));
  } catch (error) { res.status(400).json({ error: error.message }); }
});
app.put('/api/scenarios/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM scenarios WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Scenario not found' });
    const name = req.body.name === undefined ? existing.name : parseName(req.body.name);
    const description = req.body.description === undefined ? existing.description : parseDescription(req.body.description);
    const json = req.body.state === undefined ? existing.state_json : parseState(req.body.state);
    const nextRevision = existing.revision + 1;
    const changeNote = parseDescription(req.body.changeNote || 'Updated from current working model');
    db.exec('BEGIN');
    try {
      db.prepare(`UPDATE scenarios SET name = ?, description = ?, state_json = ?, revision = ?,
        updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(name, description, json, nextRevision, id);
      db.prepare(`INSERT INTO scenario_revisions (scenario_id, revision, state_json, change_note)
        VALUES (?, ?, ?, ?)`).run(id, nextRevision, json, changeNote);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    res.json(scenarioPayload(db.prepare('SELECT * FROM scenarios WHERE id = ?').get(id)));
  } catch (error) { res.status(400).json({ error: error.message }); }
});
app.post('/api/scenarios/:id/revisions/:revision/restore', (req, res) => {
  try {
    const id = Number(req.params.id);
    const revision = Number(req.params.revision);
    const existing = db.prepare('SELECT * FROM scenarios WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Scenario not found' });
    const snapshot = db.prepare(`SELECT state_json FROM scenario_revisions
      WHERE scenario_id = ? AND revision = ?`).get(id, revision);
    if (!snapshot) return res.status(404).json({ error: 'Revision not found' });
    const nextRevision = existing.revision + 1;
    db.exec('BEGIN');
    try {
      db.prepare(`UPDATE scenarios SET state_json = ?, revision = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`).run(snapshot.state_json, nextRevision, id);
      db.prepare(`INSERT INTO scenario_revisions (scenario_id, revision, state_json, change_note)
        VALUES (?, ?, ?, ?)`).run(id, nextRevision, snapshot.state_json, `Restored revision ${revision}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    res.json(scenarioPayload(db.prepare('SELECT * FROM scenarios WHERE id = ?').get(id)));
  } catch (error) { res.status(400).json({ error: error.message }); }
});
app.delete('/api/scenarios/:id', (req, res) => {
  const result = db.prepare('DELETE FROM scenarios WHERE id = ?').run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: 'Scenario not found' });
  res.status(204).end();
});

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(join(root, 'dist')));
  app.get('*splat', (_req, res) => res.sendFile(join(root, 'dist', 'index.html')));
}
const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
const server = app.listen(port, host, error => {
  if (error) { console.error(error); process.exitCode = 1; return; }
  console.log(`Burger Bench API listening on http://${host}:${server.address().port}`);
});

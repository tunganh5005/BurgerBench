import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaults } from '../src/model.js';

test('scenario migration, source cloning, revisions, restore and persistence', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'burger-scenarios-test-'));
  let child;
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }
  t.after(async () => { await stop(); await rm(dataDir, { recursive: true, force: true }); });

  // Seed the old schema to exercise migration with an existing customer snapshot.
  const db = new DatabaseSync(join(dataDir, 'burger-bench.sqlite'));
  db.exec(`CREATE TABLE scenarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
    state_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  db.prepare('INSERT INTO scenarios (name, state_json) VALUES (?, ?)').run('Existing baseline', JSON.stringify(defaults));
  db.close();

  async function start(production = false) {
    child = spawn(process.execPath, ['server/index.js'], {
      cwd: new URL('..', import.meta.url),
      env: {
        ...process.env,
        PORT: '0',
        HOST: '',
        NODE_ENV: production ? 'production' : 'development',
        BURGER_DATA_DIR: production ? '' : dataDir,
        RAILWAY_VOLUME_MOUNT_PATH: production ? dataDir : ''
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    return new Promise((resolve, reject) => {
      let output = '';
      const timeout = setTimeout(() => reject(new Error(`API startup timed out: ${output}`)), 10000);
      child.on('error', error => { clearTimeout(timeout); reject(error); });
      child.on('exit', () => { clearTimeout(timeout); reject(new Error(`API exited: ${output}`)); });
      child.stderr.on('data', chunk => { output += chunk; });
      child.stdout.on('data', chunk => {
        output += chunk;
        const url = output.match(/http:\/\/(?:127\.0\.0\.1|0\.0\.0\.0):\d+/)?.[0];
        if (url) { clearTimeout(timeout); resolve(url.replace('0.0.0.0', '127.0.0.1')); }
      });
    });
  }
  let base = await start();
  async function request(path, method = 'GET', body, expected = 200) {
    const response = await fetch(`${base}/api${path}`, {
      method, headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const data = response.status === 204 ? null : await response.json();
    assert.equal(response.status, expected, JSON.stringify(data));
    return data;
  }

  const legacy = await request('/scenarios/1');
  assert.deepEqual(legacy.state, defaults);
  assert.equal(legacy.sourceName, 'Legacy snapshot');
  assert.equal((await request('/scenarios/1/revisions')).revisions.length, 1);
  await request('/scenarios', 'POST', { name: 'Missing source', state: defaults }, 400);
  await request('/scenarios', 'POST', { name: 'Invalid source', sourceType: 'scenario', sourceScenarioId: 9999 }, 400);

  const parent = await request('/scenarios', 'POST', {
    name: 'Base case', description: 'Steady demand', sourceType: 'current', state: defaults
  }, 201);
  const updatedState = { ...defaults, customersPerDay: 210 };
  const updated = await request(`/scenarios/${parent.id}`, 'PUT', { state: updatedState });
  assert.equal(updated.revision, 2);

  const clone = await request('/scenarios', 'POST', {
    name: 'Growth case', description: 'Copied from base', sourceType: 'scenario', sourceScenarioId: parent.id,
    state: { ...defaults, customersPerDay: 999 }
  }, 201);
  assert.deepEqual(clone.state, updatedState, 'The source saved state wins over unrelated working data');
  assert.equal(clone.sourceScenarioId, parent.id);
  assert.equal(clone.sourceRevision, 2);
  assert.equal(clone.sourceName, 'Base case');
  await request(`/scenarios/${clone.id}`, 'PUT', { state: { ...defaults, customersPerDay: 300 } });
  assert.deepEqual((await request(`/scenarios/${parent.id}`)).state, updatedState, 'Child changes must not alter the parent');

  const restored = await request(`/scenarios/${clone.id}/revisions/1/restore`, 'POST');
  assert.equal(restored.revision, 3);
  assert.deepEqual(restored.state, updatedState);
  assert.deepEqual((await request(`/scenarios/${clone.id}/revisions`)).revisions.map(x => x.revision), [3, 2, 1]);
  await request(`/scenarios/${clone.id}/revisions/99/restore`, 'POST', undefined, 404);
  await request(`/scenarios/${clone.id}`, 'PUT', { name: '' }, 400);
  await request(`/scenarios/${clone.id}`, 'PUT', { description: 'x'.repeat(501) }, 400);
  assert.equal((await request(`/scenarios/${clone.id}`)).revision, 3);

  await request(`/scenarios/${parent.id}`, 'DELETE', undefined, 204);
  assert.equal((await request(`/scenarios/${clone.id}`)).sourceName, 'Base case');
  await stop();
  // Production must bind publicly and reopen the database from the mounted volume.
  base = await start(true);
  assert.equal((await request('/health')).ok, true);
  assert.deepEqual((await request(`/scenarios/${clone.id}`)).state, updatedState);
  assert.equal((await request(`/scenarios/${clone.id}/revisions`)).revisions.length, 3);
  await request(`/scenarios/${clone.id}`, 'DELETE', undefined, 204);
  await request(`/scenarios/${clone.id}`, 'GET', undefined, 404);
  await request(`/scenarios/${clone.id}/revisions`, 'GET', undefined, 404);
  const inspection = new DatabaseSync(join(dataDir, 'burger-bench.sqlite'));
  assert.equal(inspection.prepare('SELECT count(*) AS n FROM scenario_revisions WHERE scenario_id = ?').get(clone.id).n, 0);
  inspection.close();
});

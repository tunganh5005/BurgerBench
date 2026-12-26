import express from "express";
import { timingSafeEqual } from "node:crypto";
import { pool, transaction } from "./db.js";
import { photoRoutes, seedPhotos, validatePhotos } from "./photos.js";
import { initKiosk, kioskRoutes, applyScenario } from "./kiosk.js";
import { planMerge } from "./merge.js";
import { calculate } from "../src/model.js";
import { withProductPhotos } from "../src/productPhotos.js";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));

const app = express();
app.disable("x-powered-by");
app.get("/api/health", async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ ok: true, database: "postgresql", now: new Date().toISOString() });
});

// Keep the test deployment private, including its API and binary photo routes.
const password = process.env.PREVIEW_PASSWORD;
if (process.env.RAILWAY_PROJECT_ID && !password) {
  throw new Error(
    "Set PREVIEW_PASSWORD before deploying Burger Bench to Railway",
  );
}
if (password) {
  const expected = Buffer.from(
    "Basic " + Buffer.from("admin:" + password).toString("base64"),
  );
  app.use((req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const supplied = Buffer.from(req.get("Authorization") || "");
    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    ) {
      res.set("WWW-Authenticate", 'Basic realm="Burger Bench preview"');
      return res.status(401).send("Sign in to view Burger Bench.");
    }
    const protocol = process.env.RAILWAY_PROJECT_ID ? "https" : req.protocol;
    if (
      !["GET", "HEAD"].includes(req.method) &&
      req.get("Origin") &&
      req.get("Origin") !== protocol + "://" + req.get("Host")
    ) {
      return res.sendStatus(403);
    }
    next();
  });
}
await transaction(seedPhotos);
await transaction(initKiosk);
app.use("/api/photos", photoRoutes(pool));
app.use(express.json({ limit: "2mb" }));
app.use("/api", kioskRoutes);

const parseState = async (db, value) => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("State must be a JSON object");
  await validatePhotos(db, value);
  return JSON.stringify(withProductPhotos(value));
};
const parseName = (value) => {
  const name = String(value || "").trim();
  if (!name || name.length > 80)
    throw new Error("Scenario name must be 1–80 characters");
  return name;
};
const parseDescription = (value) => {
  const description = String(value || "").trim();
  if (description.length > 500)
    throw new Error("Scenario notes must be 500 characters or fewer");
  return description;
};
const scenarioPayload = (row) => ({
  id: row.id,
  name: row.name,
  description: row.description,
  sourceScenarioId: row.source_scenario_id,
  sourceName: row.source_name,
  sourceRevision: row.source_revision,
  revision: row.revision,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  ...(row.state_json
    ? { state: withProductPhotos(JSON.parse(row.state_json)) }
    : {}),
});

app.get("/api/model", async (_req, res) => {
  const {
    rows: [row],
  } = await pool.query("SELECT * FROM workspace_model WHERE id=1");
  res.json({
    state: row ? withProductPhotos(JSON.parse(row.state_json)) : null,
    updatedAt: row?.updated_at ?? null,
  });
});
app.put("/api/model", async (req, res) => {
  await pool.query(
    `INSERT INTO workspace_model(id,state_json) VALUES(1,$1)
    ON CONFLICT(id) DO UPDATE SET state_json=excluded.state_json,updated_at=CURRENT_TIMESTAMP`,
    [await parseState(pool, req.body.state)],
  );
  res.json({ ok: true });
});
app.get("/api/scenarios", async (_req, res) => {
  const {
    rows: [live],
  } = await pool.query("SELECT scenario_id FROM kiosk_menu WHERE id=1");
  const { rows } =
    await pool.query(`SELECT id,name,description,source_scenario_id,source_name,source_revision,revision,created_at,updated_at
    FROM scenarios ORDER BY updated_at DESC,id DESC`);
  res.json({
    activeScenarioId: live.scenario_id,
    scenarios: rows.map(scenarioPayload),
  });
});
async function find(db, id, lock = false) {
  const { rows } = await db.query(
    "SELECT * FROM scenarios WHERE id=$1" + (lock ? " FOR UPDATE" : ""),
    [id],
  );
  if (!rows.length)
    throw Object.assign(new Error("Scenario not found"), { status: 404 });
  return rows[0];
}
app.get("/api/scenarios/:id", async (req, res) =>
  res.json(scenarioPayload(await find(pool, req.params.id))),
);
app.get("/api/scenarios/:id/revisions", async (req, res) => {
  const { id } = await find(pool, req.params.id);
  const { rows } = await pool.query(
    `SELECT revision,change_note AS "changeNote",created_at AS "createdAt"
    FROM scenario_revisions WHERE scenario_id=$1 ORDER BY revision DESC`,
    [id],
  );
  res.json({ revisions: rows });
});
async function snapshot(db, row, note, mergedFrom) {
  await db.query(
    "INSERT INTO scenario_revisions(scenario_id,revision,state_json,change_note,merged_from_id,merged_from_revision) VALUES($1,$2,$3,$4,$5,$6)",
    [
      row.id,
      row.revision,
      row.state_json,
      note,
      mergedFrom?.id,
      mergedFrom?.revision,
    ],
  );
  return scenarioPayload(row);
}
app.post("/api/scenarios", async (req, res) => {
  const body = req.body;
  const created = await transaction(async (db) => {
    let source;
    if (body.sourceType === "current")
      source = {
        name: "Current working model",
        state_json: await parseState(db, body.state),
      };
    else if (body.sourceType === "scenario") {
      const result = await db.query("SELECT * FROM scenarios WHERE id=$1", [
        body.sourceScenarioId,
      ]);
      source = result.rows[0];
      if (!source)
        throw new Error("The selected source scenario no longer exists");
      checkRevision(source, body.sourceRevision);
    } else throw new Error("Choose a source for the new scenario");
    const {
      rows: [row],
    } = await db.query(
      `INSERT INTO scenarios(name,description,state_json,source_scenario_id,source_name,source_revision)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
      [
        parseName(body.name),
        parseDescription(body.description),
        source.state_json,
        source.id,
        source.name,
        source.revision,
      ],
    );
    return snapshot(
      db,
      row,
      "Created from " +
        source.name +
        (source.revision ? " (revision " + source.revision + ")" : ""),
    );
  });
  res.status(201).json(created);
});
function checkRevision(row, expected) {
  if (expected !== undefined && expected !== row.revision)
    throw Object.assign(
      new Error("The saved revision changed. Refresh before continuing."),
      { status: 409 },
    );
}
app.post("/api/scenarios/:id/activate", async (req, res) => {
  const result = await transaction(async (db) => {
    const row = await find(db, req.params.id, true);
    checkRevision(row, req.body?.revision);
    await applyScenario(db, row, {
      activate: true,
      expectedActiveId: req.body?.expectedActiveId,
    });
    return scenarioPayload(row);
  });
  res.json(result);
});
app.post("/api/scenarios/:id/merge", async (req, res) => {
  const {
    sourceId,
    sourceRevision,
    targetRevision,
    preview,
    choices,
    expectedActiveId,
  } = req.body || {};
  const id = Number(req.params.id);
  if (!Number.isInteger(sourceId) || id === sourceId)
    throw new Error("Choose two different scenarios.");
  const result = await transaction(async (db) => {
    const { rows } = await db.query(
      "SELECT * FROM scenarios WHERE id IN ($1,$2) ORDER BY id FOR UPDATE",
      [sourceId, id],
    );
    const source = rows.find((row) => row.id === sourceId);
    const target = rows.find((row) => row.id === id);
    if (!source || !target) throw new Error("Scenario not found.");
    if (!preview && (!sourceRevision || !targetRevision))
      throw new Error("Review the merge first.");
    checkRevision(source, sourceRevision);
    checkRevision(target, targetRevision);
    const { changes, state, base } = await planMerge(
      db,
      source,
      target,
      choices,
    );
    if (preview)
      return {
        changes,
        base,
        sourceRevision: source.revision,
        targetRevision: target.revision,
      };
    if (changes.some((c) => !["source", "target"].includes(c.choice)))
      throw new Error("Resolve all conflicts first.");
    if (!changes.some((c) => c.choice === "source"))
      throw new Error("No incoming changes selected.");
    const json = await parseState(db, state);
    const errors = calculate(state).plan.errors;
    if (errors.length)
      throw new Error("Check the merged catalogue. " + errors[0]);
    const {
      rows: [row],
    } = await db.query(
      "UPDATE scenarios SET state_json=$1,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=$2 RETURNING *",
      [json, id],
    );
    await applyScenario(db, row, { expectedActiveId });
    return snapshot(
      db,
      row,
      `Merged “${source.name}” (revision ${source.revision})`,
      source,
    );
  });
  res.json(result);
});
async function revise(req, res) {
  const saved = await transaction(async (db) => {
    const old = await find(db, req.params.id, true);
    checkRevision(old, req.body?.revision);
    let {
      name = old.name,
      description = old.description,
      state,
      changeNote,
    } = req.body || {};
    let json =
      state === undefined ? old.state_json : await parseState(db, state);
    if (req.params.revision) {
      const { rows } = await db.query(
        "SELECT state_json FROM scenario_revisions WHERE scenario_id=$1 AND revision=$2",
        [old.id, req.params.revision],
      );
      if (!rows.length)
        throw Object.assign(new Error("Revision not found"), { status: 404 });
      json = rows[0].state_json;
      changeNote = "Restored revision " + req.params.revision;
    }
    const {
      rows: [row],
    } = await db.query(
      `UPDATE scenarios SET name=$1,description=$2,state_json=$3,revision=revision+1,
      updated_at=CURRENT_TIMESTAMP WHERE id=$4 RETURNING *`,
      [parseName(name), parseDescription(description), json, old.id],
    );
    await applyScenario(db, row, {
      expectedActiveId: req.body?.expectedActiveId,
    });
    return snapshot(
      db,
      row,
      parseDescription(changeNote || "Updated from current working model"),
    );
  });
  res.json(saved);
}
app.put("/api/scenarios/:id", revise);
app.post("/api/scenarios/:id/revisions/:revision/restore", revise);
app.delete("/api/scenarios/:id", async (req, res) => {
  await transaction(async (db) => {
    const row = await find(db, req.params.id, true);
    const live = await db.query(
      "SELECT 1 FROM kiosk_menu WHERE scenario_id=$1",
      [row.id],
    );
    if (live.rowCount)
      throw Object.assign(
        new Error("Activate another scenario before deleting this one."),
        { status: 409 },
      );
    await db.query("DELETE FROM scenarios WHERE id=$1", [row.id]);
  });
  res.status(204).end();
});
app.use((error, _req, res, _next) => {
  if (error.code && error.code !== "22P02") {
    console.error("Database request failed", error.code);
    return res.status(500).json({ error: "Database request failed" });
  }
  res.status(error.status || 400).json({ error: error.message });
});

if (process.env.NODE_ENV === "production") {
  app.get("/", (req, res) => {
    const { search } = new URL(req.originalUrl, "http://localhost");
    res.redirect(302, "/customer/order" + search);
  });
  app.use(express.static(join(root, "dist")));
  app.get("*splat", (_req, res) =>
    res.sendFile(join(root, "dist", "index.html")),
  );
}
const port = Number(process.env.PORT || 8787);
const host =
  process.env.HOST ||
  (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
const server = app.listen(port, host, (error) => {
  if (error) {
    console.error(error);
    process.exitCode = 1;
    return;
  }
  console.log(
    `Burger Bench API listening on http://${host}:${server.address().port}`,
  );
});

import { DatabaseSync } from "node:sqlite";
import { pool, transaction } from "./db.js";

const source = new DatabaseSync(process.argv[2] || "data/burger-bench.sqlite", {
  readOnly: true,
});
function read(table) {
  if (
    !source
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?")
      .get(table)
  )
    return [];
  return source.prepare("SELECT * FROM " + table).all();
}
try {
  source.exec("BEGIN");
  const scenarios = read("scenarios");
  const revisions = read("scenario_revisions");
  const workspace = read("workspace_model");
  if (!scenarios.length && !workspace.length)
    throw new Error("No Burger Bench data in source");
  await transaction(async (db) => {
    await db.query(
      "LOCK TABLE workspace_model, scenarios, scenario_revisions IN ACCESS EXCLUSIVE MODE",
    );
    const existing = await db.query(
      "SELECT id FROM scenarios UNION ALL SELECT id FROM workspace_model",
    );
    if (existing.rowCount)
      throw new Error("Import requires an empty destination");
    for (const row of workspace) {
      await db.query(
        "INSERT INTO workspace_model(id,state_json,updated_at) VALUES(1,$1,$2)",
        [row.state_json, row.updated_at],
      );
    }
    for (const row of scenarios) {
      await db.query(
        `INSERT INTO scenarios(id,name,state_json,created_at,updated_at,description,source_name,source_revision,source_scenario_id,revision)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          row.id,
          row.name,
          row.state_json,
          row.created_at,
          row.updated_at,
          row.description ?? "",
          row.source_name ?? "Legacy snapshot",
          row.source_revision,
          row.source_scenario_id,
          row.revision ?? 1,
        ],
      );
    }
    for (const row of revisions) {
      await db.query(
        `INSERT INTO scenario_revisions(scenario_id,revision,state_json,change_note,created_at)
        VALUES($1,$2,$3,$4,$5)`,
        [
          row.scenario_id,
          row.revision,
          row.state_json,
          row.change_note,
          row.created_at,
        ],
      );
    }
    await db.query(`INSERT INTO scenario_revisions(scenario_id,revision,state_json,change_note,created_at)
      SELECT id,revision,state_json,'Imported existing snapshot',updated_at FROM scenarios ON CONFLICT DO NOTHING`);
    await db.query(
      "SELECT setval('scenarios_id_seq',COALESCE(MAX(id),0)+1,false) FROM scenarios",
    );
  });
  console.log(
    "Imported",
    scenarios.length,
    "scenarios and",
    workspace.length,
    "working models",
  );
} finally {
  source.close();
  await pool.end();
}

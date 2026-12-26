import { isDeepStrictEqual as equal } from "node:util";
import { upgrade } from "../src/catalog.js";

const record = (value) =>
  value != null && typeof value === "object" && !Array.isArray(value);
const readable = (name) =>
  name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (x) => x.toUpperCase());

// Build a new document, never applying client-supplied paths to saved state.
// Records keep stable identities even if the two catalogues use different ordering.
export function mergeStates(base, incoming, target, choices = {}) {
  const changes = [];
  const names = new Map(
    [...(target.catalog ?? []), ...(incoming.catalog ?? [])].map((x) => [
      x.id,
      x.name,
    ]),
  );
  function visit(before, from, to, path) {
    if (equal(from, to) || equal(from, before)) return to;
    if (record(from) && record(to) && (record(before) || !base)) {
      const entries = [];
      for (const key of new Set([...Object.keys(to), ...Object.keys(from)])) {
        const value = visit(before?.[key], from[key], to[key], [
          ...path,
          readable(key),
        ]);
        if (value !== undefined) entries.push([key, value]);
      }
      return Object.fromEntries(entries);
    }
    if (
      Array.isArray(from) &&
      Array.isArray(to) &&
      (Array.isArray(before) || !base)
    ) {
      const lists = [before ?? [], from, to];
      const key = ["id", "ref"].find((k) =>
        lists.every(
          (list) =>
            list.every((r) => r?.[k] != null) &&
            new Set(list.map((r) => r[k])).size === list.length,
        ),
      );
      if (key) {
        const [old, source, destination] = lists.map(
          (list) => new Map(list.map((row) => [row[key], row])),
        );
        const rows = [];
        for (const id of new Set([...destination.keys(), ...source.keys()])) {
          const label =
            source.get(id)?.name ||
            destination.get(id)?.name ||
            names.get(id) ||
            String(id);
          const next = visit(old.get(id), source.get(id), destination.get(id), [
            ...path,
            label,
          ]);
          if (next !== undefined) rows.push(next);
        }
        return rows;
      }
    }
    const conflict = !equal(to, before);
    const index = changes.length;
    const choice = choices[index] ?? (conflict ? null : "source");
    changes.push({
      index,
      label: path.join(" › "),
      from,
      to,
      conflict,
      choice,
    });
    return choice === "source" ? from : to;
  }
  const state = visit(base, incoming, target, []);
  return { state, changes };
}

// Both the previous revision and the incoming revision of a merge are parents.
// Revision 1 of a branch points at the exact snapshot it inherited.
export async function planMerge(db, source, target, choices) {
  const {
    rows: [ancestor],
  } = await db.query(
    `
    WITH RECURSIVE ancestors(origin,scenario_id,revision) AS (
      SELECT id,id,revision FROM scenarios WHERE id IN ($1,$2)
      UNION
      SELECT a.origin, parent.sid, parent.rev
      FROM ancestors a
      JOIN scenario_revisions r ON (r.scenario_id,r.revision)=(a.scenario_id,a.revision)
      JOIN scenarios s ON s.id=a.scenario_id
      CROSS JOIN LATERAL (VALUES
        (CASE WHEN a.revision>1 THEN a.scenario_id ELSE s.source_scenario_id END,
         CASE WHEN a.revision>1 THEN a.revision-1 ELSE s.source_revision END),
        (r.merged_from_id,r.merged_from_revision)
      ) parent(sid,rev)
      WHERE parent.sid IS NOT NULL
    )
    SELECT s.name,r.revision,r.state_json FROM ancestors a
    JOIN ancestors b USING(scenario_id,revision)
    JOIN scenario_revisions r USING(scenario_id,revision)
    JOIN scenarios s ON s.id=r.scenario_id
    WHERE a.origin<>b.origin ORDER BY r.id DESC LIMIT 1`,
    [source.id, target.id],
  );
  const stateOf = (row) => upgrade(JSON.parse(row.state_json));
  const plan = mergeStates(
    ancestor && stateOf(ancestor),
    stateOf(source),
    stateOf(target),
    choices,
  );
  return {
    ...plan,
    base: ancestor
      ? { name: ancestor.name, revision: ancestor.revision }
      : null,
  };
}

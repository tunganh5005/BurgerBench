import React, { useState } from "react";
import Dropdown from "./Dropdown.jsx";

function Value({ value }) {
  if (value === undefined) return <i>Absent</i>;
  if (typeof value === "object" && value !== null)
    return (
      <details>
        <summary>
          {value.name ||
            (Array.isArray(value) ? value.length + " entries" : "Details")}
        </summary>
        <pre>{JSON.stringify(value, null, 2)}</pre>
      </details>
    );
  return <span>{String(value) || "Empty"}</span>;
}

export default function ScenarioMerge({
  scenarios,
  source,
  activeId,
  api,
  close,
  saved,
}) {
  const [destination, setDestination] = useState(
    activeId !== source.id && scenarios.some((s) => s.id === activeId)
      ? activeId
      : "",
  );
  const [plan, setPlan] = useState(null);
  const [choices, choose] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const target = scenarios.find((s) => s.id === destination);
  const live = activeId === destination;
  const selection = (c) => choices[c.index] ?? c.choice;
  const pending = plan?.changes.filter((c) => !selection(c)).length;
  const count = plan?.changes.filter((c) => selection(c) === "source").length;
  async function run() {
    setBusy(true);
    setError("");
    try {
      const result = await api("/api/scenarios/" + destination + "/merge", {
        method: "POST",
        body: JSON.stringify({
          sourceId: source.id,
          sourceRevision: source.revision,
          targetRevision: target.revision,
          expectedActiveId: activeId,
          preview: !plan,
          choices,
        }),
      });
      if (!plan) setPlan(result);
      else saved(result);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop">
      <div
        className="modal merge-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Merge scenarios"
      >
        <h3>Merge scenarios</h3>
        <p>
          Apply changes from{" "}
          <strong>
            {source.name} · r{source.revision}
          </strong>{" "}
          to a new revision of the destination. The source stays unchanged.
        </p>
        <div className="scenario-form">
          <label>
            Destination
            <Dropdown
              label="Destination scenario"
              disabled={busy}
              value={destination}
              onChange={(id) => {
                setDestination(id);
                setPlan(null);
                choose({});
                setError("");
              }}
              options={[
                { value: "", label: "Choose a destination…" },
                ...scenarios
                  .filter((x) => x.id !== source.id)
                  .map((x) => ({
                    value: x.id,
                    label:
                      x.name +
                      " · r" +
                      x.revision +
                      (x.id === activeId ? " · Active" : ""),
                  })),
              ]}
            />
          </label>
          {plan && (
            <>
              <small>
                {plan.base
                  ? "Shared revision · " +
                    plan.base.name +
                    " · r" +
                    plan.base.revision
                  : "No shared revision. Choose which differences to apply."}
              </small>
              {!plan.changes.length && <strong>No incoming changes.</strong>}
              {plan.changes.map((c) => (
                <div key={c.index} className="merge-change">
                  <strong>{c.label}</strong>
                  {c.conflict && <small> Both versions differ</small>}
                  <div>
                    {[
                      ["target", "Keep destination", c.to],
                      ["source", "Use incoming", c.from],
                    ].map(([key, label, value]) => (
                      <div
                        key={key}
                        className={selection(c) === key ? "chosen" : ""}
                      >
                        <label>
                          <input
                            type="radio"
                            name={"field" + c.index}
                            checked={selection(c) === key}
                            onChange={() =>
                              choose({ ...choices, [c.index]: key })
                            }
                          />
                          {label}
                        </label>
                        <Value value={value} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="modal-actions">
          {plan && (
            <small>
              {pending ? pending + " unresolved" : count + " selected"}
              {live ? " · This updates the live kiosk." : ""}
            </small>
          )}
          <button className="button ghost" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button
            className="button"
            disabled={busy || !target || !!(plan && (pending || !count))}
            onClick={run}
          >
            {busy
              ? "Please wait…"
              : !plan
                ? "Review changes"
                : live
                  ? "Merge and publish"
                  : "Merge changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

import "./styles.css";
import ScenarioMerge from "./ScenarioMerge.jsx";
import KioskMenu from "./KioskMenu.jsx";
import { PhotoPicker, ProductPhoto } from "./ProductPhoto.jsx";
import { SizeFields, PortionField, ComponentQuantity } from "./Quantity.jsx";
import { displayUnit, formatQuantity } from "./units.js";
import Dropdown, { ActionMenu } from "./Dropdown.jsx";
import { upgrade } from "./catalog.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  calculate,
  customersForTarget,
  deepClone,
  defaults,
  monthlyProfitAt,
  uid,
} from "./model.js";

const AUD = new Intl.NumberFormat("en-AU", {
  style: "currency",
  currency: "AUD",
  maximumFractionDigits: 0,
});
const AUD2 = new Intl.NumberFormat("en-AU", {
  style: "currency",
  currency: "AUD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const NUM = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });
const money = (v, cents = false) => (cents ? AUD2 : AUD).format(Number(v) || 0);
const num = (v, digits = 1) =>
  Number(v || 0).toLocaleString("en-AU", { maximumFractionDigits: digits });
const pct = (v) => `${num(v, 1)}%`;

const scenarioTimestamp = new Intl.DateTimeFormat("en-AU", {
  dateStyle: "medium",
  timeStyle: "short",
});
function formatTimestamp(value) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? scenarioTimestamp.format(date) : "—";
}

function currentPage(){
  const hash = window.location.hash.slice(1);
  return SECTIONS.some(([id]) => id === hash) ? hash : "overview";
}
const SECTIONS = [
  ["overview", "Overview"],
  ["scenarios", "Scenario management"],
  ["profit", "Profit calculator"],
  ["menu", "Product designer"],
  ["forecast", "Sales forecast"],
  ["prep", "Production"],
  ["compare", "Compare changes"],
  ["schedule", "Trading schedule"],
  ["expenses", "Operating expenses"],
  ["gst", "GST settings"],
  ["targets", "Profit targets"],
  ["procurement", "Procurement"],
  ["sensitivity", "Sensitivity"],
];
const BASIS = {
  monthly: "Monthly",
  weekly: "Weekly",
  annual: "Annual",
  tradingDay: "Per trading day",
  tradingHour: "Per trading hour",
  customer: "Per customer",
  revenuePct: "% of revenue",
};

function getPath(obj, path) {
  return path.split(".").reduce((v, key) => v?.[key], obj);
}
function setPath(obj, path, value) {
  const copy = deepClone(obj);
  const keys = path.split(".");
  let cursor = copy;
  keys.slice(0, -1).forEach((key) => {
    cursor = cursor[key];
  });
  cursor[keys.at(-1)] = value;
  return copy;
}
async function api(path, options) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!response.ok)
    throw new Error(
      (await response.json().catch(() => ({}))).error ||
        `Request failed (${response.status})`,
    );
  return response.status === 204 ? null : response.json();
}

function Brand() {
  return (
    <a className="brand" href="#overview">
      <span className="brand-mark">
        <i />
        <i />
        <i />
      </span>
      <span>
        Burger <b>Bench</b>
      </span>
    </a>
  );
}
function Button({ children, variant = "", ...props }) {
  return (
    <button className={`button ${variant}`} {...props}>
      {children}
    </button>
  );
}
function Tip({ children }) {
  return (
    <span className="tip" title={children}>
      ?
    </span>
  );
}
function SectionTitle({ kicker, title, text, onReset }) {
  return (
    <div className="section-heading">
      <div>
        <span className="section-kicker">{kicker}</span>
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
      {onReset && (
        <Button variant="ghost" onClick={onReset}>
          Reset section
        </Button>
      )}
    </div>
  );
}
function Card({ children, className = "" }) {
  return <article className={`card ${className}`}>{children}</article>;
}
function CardTitle({ title, text, aside }) {
  return (
    <div className="card-heading">
      <div>
        <h3>{title}</h3>
        {text && <p>{text}</p>}
      </div>
      {aside}
    </div>
  );
}
function Validation({ ok, children }) {
  return (
    <div className={`validation ${ok ? "ok" : "bad"}`}>
      <span>{ok ? "✓" : "!"}</span>
      {children}
    </div>
  );
}
function Input({
  value,
  onChange,
  type = "number",
  prefix,
  suffix,
  min,
  max,
  step = "0.01",
  className = "",
}) {
  const input = (
    <input
      className={className}
      type={type}
      value={value ?? ""}
      min={min}
      max={max}
      step={step}
      onChange={(e) =>
        onChange(
          type === "number"
            ? e.target.value === ""
              ? ""
              : Number(e.target.value)
            : e.target.value,
        )
      }
    />
  );
  return prefix || suffix ? (
    <span className="adorned">
      {prefix && <b>{prefix}</b>}
      {input}
      {suffix && <b>{suffix}</b>}
    </span>
  ) : (
    input
  );
}
function Toggle({ checked, onChange, label }) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={!!checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <i />
      <span>{label}</span>
    </label>
  );
}
function DeleteButton({ onClick, label = "Remove" }) {
  return (
    <button
      className="icon-button"
      onClick={onClick}
      title={label}
      aria-label={label}
    >
      ×
    </button>
  );
}

function LineChart({
  points,
  xLabel = (x) => x,
  yLabel = (y) => money(y),
  markerX,
  id = "chart",
}) {
  const width = 760,
    height = 280,
    pad = { l: 68, r: 20, t: 20, b: 44 };
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y).concat([0]);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys);
  const spreadY = maxY - minY || 1;
  const sx = (x) =>
    pad.l + ((x - minX) / (maxX - minX || 1)) * (width - pad.l - pad.r);
  const sy = (y) => pad.t + ((maxY - y) / spreadY) * (height - pad.t - pad.b);
  const path = points
    .map(
      (p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`,
    )
    .join(" ");
  const zeroY = sy(0);
  const fill = `${path} L${sx(maxX)},${zeroY} L${sx(minX)},${zeroY} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <svg
      className="chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Interactive financial line chart"
    >
      <defs>
        <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--blue)" stopOpacity=".22" />
          <stop offset="1" stopColor="var(--blue)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((t) => {
        const y = pad.t + t * (height - pad.t - pad.b);
        const val = maxY - t * spreadY;
        return (
          <g key={t}>
            <line
              x1={pad.l}
              x2={width - pad.r}
              y1={y}
              y2={y}
              className="grid-line"
            />
            <text x={pad.l - 10} y={y + 4} textAnchor="end">
              {yLabel(val)}
            </text>
          </g>
        );
      })}
      <line
        x1={pad.l}
        x2={width - pad.r}
        y1={zeroY}
        y2={zeroY}
        className="zero-line"
      />
      <path d={fill} fill={`url(#${id}-fill)`} />
      <path d={path} className="data-line" />
      {ticks.map((t) => {
        const value = minX + t * (maxX - minX);
        return (
          <text key={t} x={sx(value)} y={height - 14} textAnchor="middle">
            {xLabel(value)}
          </text>
        );
      })}
      {markerX != null && markerX >= minX && markerX <= maxX && (
        <g>
          <line
            x1={sx(markerX)}
            x2={sx(markerX)}
            y1={pad.t}
            y2={height - pad.b}
            className="marker-line"
          />
          <circle
            cx={sx(markerX)}
            cy={sy(
              points.reduce((best, p) =>
                Math.abs(p.x - markerX) < Math.abs(best.x - markerX) ? p : best,
              ).y,
            )}
            r="6"
            className="marker-dot"
          />
        </g>
      )}
    </svg>
  );
}

export default function App() {
  const [working, setWorking] = useState(() => upgrade(deepClone(defaults)));
  const [ready, setReady] = useState(false);
  const [saveState, setSaveState] = useState("Connecting…");
  const [scenarios, setScenarios] = useState([]);
  const [toast, setToast] = useState("");
  const [active, setActive] = useState(currentPage);
  const [scenarioDraft, setScenarioDraft] = useState({
    name: "",
    description: "",
    source: "",
  });
  const [showSave, setShowSave] = useState(false);
  const [viewId, view] = useState(null);
  const [liveId, setLiveId] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [merge, setMerge] = useState(null);
  const viewed = scenarios.find(x => x.id === viewId);
  const live = scenarios.find(x => x.id === liveId);
  const state = drafts[viewId]?.state ?? viewed?.state ?? working;
  function setState(value) {
    if (!viewed) return setWorking(value);
    setDrafts(previous => {
      const draft=previous[viewId];
      const updated=typeof value === "function" ? value(draft?.state ?? viewed.state) : value;
      const next={...previous};
      if (JSON.stringify(updated)===JSON.stringify(viewed.state)) delete next[viewId];
      else next[viewId]={state:updated,revision:draft?.revision ?? viewed.revision};
      return next;
    });
  }
  function discard(id) {
    setDrafts(previous => {
      const next={...previous};
      delete next[id];
      return next;
    });
  }
  useEffect(()=>{
    if (!Object.keys(drafts).length) return;
    const warn=e=>{e.preventDefault(); e.returnValue=true};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[drafts]);
  const [history, setHistory] = useState(null);
  const [sensitivity, setSensitivity] = useState({
    key: "customers",
    range: 30,
  });
  const firstSave = useRef(true);
  const calc = useMemo(() => calculate(state), [state]);
  const sourceState =
    scenarioDraft.source === "current"
      ? working
      : scenarios.find((x) => `scenario:${x.id}` === scenarioDraft.source)
          ?.state;
  const sourcePreview = useMemo(
    () => (sourceState ? calculate(sourceState) : null),
    [sourceState],
  );
  const [creatingScenario, setCreatingScenario] = useState(false);
  const [savingRevision, setSavingRevision] = useState(false);
  const update = (path, value) => setState((s) => setPath(s, path, value));
  const updateItem = (collection, id, patch) =>
    setState((s) => ({
      ...s,
      [collection]: s[collection].map((x) =>
        x.id === id ? { ...x, ...patch } : x,
      ),
    }));
  const resetSection = (key) => {
    setState((s) => ({ ...s, [key]: deepClone(defaults[key]) }));
    flash(`${key[0].toUpperCase() + key.slice(1)} reset`);
  };
  const flash = (message) => {
    setToast(message);
    window.clearTimeout(flash.timer);
    flash.timer = window.setTimeout(() => setToast(""), 2400);
  };

  useEffect(() => {
    let cancelled = false;
    Promise.all([api("/api/model"), fetchScenarios()])
      .then(([model, list]) => {
        if (cancelled) return;
        if (model.state) setWorking(upgrade(model.state));
        setScenarios(list.scenarios);
        setLiveId(list.activeScenarioId);
        view(list.activeScenarioId);
        setReady(true);
        setSaveState("Saved to PostgreSQL");
      })
      .catch((error) => {
        if (cancelled) return;
        setReady(true);
        setSaveState("API unavailable");
        flash(error.message);
      });
    return ()=>{cancelled=true};
  }, []);
  useEffect(() => {
    if (!ready) return;
    if (firstSave.current) {
      firstSave.current = false;
      return;
    }
    setSaveState("Saving…");
    const timer = setTimeout(
      () =>
        api("/api/model", { method: "PUT", body: JSON.stringify({ state: working }) })
          .then(() => setSaveState("Saved to PostgreSQL"))
          .catch(() => setSaveState("Save failed")),
      450,
    );
    return () => clearTimeout(timer);
  }, [working, ready]);
  useEffect(() => {
    function navigate(){
      setActive(currentPage());
      window.scrollTo(0,0);
    }
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [ready]);

  async function fetchScenarios(){
    const list=await api("/api/scenarios");
    const detailed=await Promise.all(list.scenarios.map(async meta=>{
      const item=await api("/api/scenarios/"+meta.id);
      return {...item,state:upgrade(item.state)};
    }));
    return {scenarios:detailed,activeScenarioId:list.activeScenarioId ?? null};
  }
  function acceptScenario(saved) {
    const item={...saved,state:upgrade(saved.state)};
    setScenarios(old=>[item,...old.filter(x=>x.id!==item.id)]);
    discard(item.id);
    view(item.id);
  }
  async function activate(item) {
    if(drafts[item.id])return flash("Save or discard edits before activation.");
    if(!window.confirm(`Make “${item.name}” (r${item.revision}) active? This sets the business default and replaces the live kiosk menu with its enabled products and prices.`))return;
    try{
      const saved=await api("/api/scenarios/"+item.id+"/activate",{method:"POST",body:JSON.stringify({revision:item.revision,expectedActiveId:liveId})});
      setLiveId(saved.id);
      acceptScenario(saved);
      flash("Active in Business and on the kiosk");
    }catch(e){flash(e.message)}
  }
  function beginMerge(item) {
    const available=scenarios.filter(s=>s.id!==item.id&&!drafts[s.id]);
    if(drafts[item.id])return flash("Save or discard edits before merging.");
    if(!available.length)return flash("Merge needs a second saved scenario without edits.");
    setMerge(item);
  }
  const openNewScenario = (sourceId, saveWorking = false) => {
    const source = scenarios.find((x) => x.id === sourceId);
    setScenarioDraft({
      name: source ? `${source.name.slice(0, 71)} — branch` : "",
      branch: !!source,
      saveWorking,
      description: "",
      source: source ? `scenario:${source.id}` : saveWorking ? "current" : "",
    });
    setShowSave(true);
  };
  const saveScenario = async () => {
    if (creatingScenario) return;
    if (!scenarioDraft.name.trim()) return flash("Enter a scenario name");
    if (!scenarioDraft.source) return flash("Choose the source scenario");
    setCreatingScenario(true);
    try {
      const fromCurrent = scenarioDraft.source === "current";
      const created = await api("/api/scenarios", {
        method: "POST",
        body: JSON.stringify({
          name: scenarioDraft.name,
          description: scenarioDraft.description,
          sourceType: fromCurrent ? "current" : "scenario",
          sourceScenarioId: fromCurrent
            ? undefined
            : Number(scenarioDraft.source.split(":")[1]),
          sourceRevision: scenarios.find(x => `scenario:${x.id}` === scenarioDraft.source)?.revision,
          state: fromCurrent ? working : undefined,
        }),
      });
      acceptScenario(created);
      setScenarioDraft({ name: "", description: "", source: "" });
      setShowSave(false);
      flash(`Created “${created.name}” from ${created.sourceName}`);
    } catch (e) {
      flash(e.message);
    } finally {
      setCreatingScenario(false);
    }
  };
  async function saveRevision(item) {
    const draft=drafts[item.id];
    if(!draft || savingRevision)return;
    const publish=item.id===liveId?" This will update the live kiosk.":"";
    if(!window.confirm(`Save edits to “${item.name}” as revision ${item.revision+1}?${publish}`))return;
    setSavingRevision(true);
    try{
      const saved=await api("/api/scenarios/"+item.id,{method:"PUT",body:JSON.stringify({
        revision:draft.revision,expectedActiveId:liveId,state:draft.state,changeNote:"Saved scenario edits",
      })});
      setScenarios(old=>old.map(x=>x.id===saved.id?{...saved,state:upgrade(saved.state)}:x));
      setDrafts(old=>{
        const next={...old};
        if(old[item.id]===draft) delete next[item.id];
        else if(old[item.id]) next[item.id]={...old[item.id],revision:saved.revision};
        return next;
      });
      flash("Saved revision "+saved.revision);
    }catch(e){flash(e.message)}finally{setSavingRevision(false)}
  }
  const deleteScenario = async (id) => {
    const item = scenarios.find((x) => x.id === id);
    if (
      !item ||
      !window.confirm(`Delete “${item.name}” and all of its revisions?`)
    )
      return;
    try {
      await api(`/api/scenarios/${id}`, { method: "DELETE" });
      if (viewId === id) view(liveId);
      discard(id);
      setScenarios(old=>old.filter(x=>x.id!==id));
      if (history?.scenario.id === id) setHistory(null);
      flash("Scenario deleted");
    } catch (e) {
      flash(e.message);
    }
  };
  const openHistory = async (scenario) => {
    try {
      const result = await api(`/api/scenarios/${scenario.id}/revisions`);
      setHistory({ scenario, revisions: result.revisions });
    } catch (e) {
      flash(e.message);
    }
  };
  const restoreRevision = async (revision) => {
    if (
      !history ||
      drafts[history.scenario.id] ||
      !window.confirm(
        `Restore revision ${revision} as a new revision of “${history.scenario.name}”?${history.scenario.id===liveId?" This will update the live kiosk.":""}`,
      )
    )
      return;
    try {
      const restored = await api(
        `/api/scenarios/${history.scenario.id}/revisions/${revision}/restore`,
        { method: "POST",body:JSON.stringify({revision:history.scenario.revision,expectedActiveId:liveId}) },
      );
      acceptScenario(restored);
      const result = await api(`/api/scenarios/${restored.id}/revisions`);
      setHistory({ scenario: restored, revisions: result.revisions });
      flash(`Restored revision ${revision} as revision ${restored.revision}`);
    } catch (e) {
      flash(e.message);
    }
  };
  const exportFile = (type) => {
    let contents, mime, ext;
    if (type === "json") {
      contents = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          assumptions: state,
          results: calc,
        },
        null,
        2,
      );
      mime = "application/json";
      ext = "json";
    } else {
      const rows = [
        ["Metric", "Value"],
        ["Daily customers", state.customersPerDay],
        ["Average transaction value", calc.avgTransaction],
        ["Monthly revenue", calc.monthlyGrossRevenue],
        ["Monthly ingredient expense", calc.monthlyIngredientCost],
        ["Monthly operating expenses", calc.monthlyOperatingExpenses],
        ["Monthly operating profit", calc.monthlyProfit],
        ["Break-even customers/day", calc.breakEvenCustomersDay],
        ["Required customers/day", calc.requiredCustomersDay],
      ];
      contents = rows
        .map((r) =>
          r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","),
        )
        .join("\n");
      mime = "text/csv";
      ext = "csv";
    }
    const url = URL.createObjectURL(new Blob([contents], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `burger-bench-${new Date().toISOString().slice(0, 10)}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!ready)
    return (
      <div className="loading">
        <Brand />
        <div className="spinner" />
        <p>Opening the financial model…</p>
      </div>
    );
  const validCount = Object.values(calc.validation).filter(Boolean).length;
  return (
    <>
      <header className="topbar">
        <Brand />
        <div className="top-actions">
          <Dropdown
            label="View scenario"
            value={viewId ?? ""}
            onChange={id=>view(id || null)}
            options={[
              { value: "", label: "Working model" },
              ...scenarios.map(x=>({
                value:x.id,
                label:`${x.name} · r${x.revision}${x.id===liveId?" · Active":""}${drafts[x.id]?" · Unsaved":""}`,
              })),
            ]}
          />
          <Button
            variant="ghost save-scenario"
            disabled={savingRevision || (!!viewed && !drafts[viewId])}
            title={viewed && !drafts[viewId] ? "No unsaved edits" : undefined}
            onClick={()=>viewed ? saveRevision(viewed) : openNewScenario(null, true)}
          >
            {savingRevision ? "Saving…" : "Save scenario"}
          </Button>
        </div>
      </header>
      <div className="shell">
        <aside className="sidebar">
          <span className="sidebar-label">Financial model</span>
          <nav>
            {SECTIONS.map(([id, label], i) => (
              <a
                key={id}
                className={active === id ? "active" : ""}
                aria-current={active === id ? "page" : undefined}
                href={`#${id}`}
              >
                <span>{String(i + 1).padStart(2, "0")}</span>
                {label}
              </a>
            ))}
          </nav>
          <div className="health">
            <div>
              <span>Model health</span>
              <b>{validCount}/{Object.keys(calc.validation).length} checks</b>
            </div>
            <progress max={Object.keys(calc.validation).length} value={validCount} />
            <small>
              {calc.achievable
                ? "Positive contribution margin"
                : "Target currently unachievable"}
            </small>
          </div>
        </aside>
        <main>
          {active === "scenarios" && (
            <ScenarioManagement {...{scenarios,live,viewed,drafts,view,saveState,saveRevision,activate,
              openNewScenario,openHistory,deleteScenario,beginMerge,exportFile}}
              discard={()=>{if(window.confirm("Discard your unsaved edits to this scenario?")) discard(viewId)}}
              reset={()=>{if(window.confirm("Reset the working model to defaults? Saved scenarios will be kept."))setWorking(upgrade(deepClone(defaults)))}}
            />
          )}
          {active === "overview" && (<Overview state={state} calc={calc} update={update} />)}
          {active === "profit" && (<Profit state={state} calc={calc} />)}
          {["menu","forecast","prep","compare"].includes(active) && (<Catalog key={viewId ?? "working"} page={active}
            scenarioId={viewId}
            canPublish={viewId===liveId&&!drafts[viewId]}
            state={state}
            setState={setState}
            calc={calc}
            scenarios={scenarios}
          />)}
          {active === "schedule" && (<Schedule
            state={state}
            calc={calc}
            setState={setState}
            update={update}
            reset={() => resetSection("schedule")}
          />)}
          {active === "expenses" && (<Expenses
            state={state}
            calc={calc}
            setState={setState}
            reset={() => resetSection("expenses")}
          />)}
          {active === "gst" && (<Gst
            state={state}
            calc={calc}
            update={update}
            reset={() => resetSection("gst")}
          />)}
          {active === "targets" && (<Targets state={state} calc={calc} update={update} />)}
          {active === "procurement" && (<Procurement calc={calc} />)}
          {active === "sensitivity" && (<Sensitivity
            state={state}
            calc={calc}
            sensitivity={sensitivity}
            setSensitivity={setSensitivity}
          />)}
        </main>
      </div>
      {merge && <ScenarioMerge source={merge} activeId={liveId}
        scenarios={scenarios.filter(x=>!drafts[x.id])} api={api} close={()=>setMerge(null)}
        saved={saved=>{acceptScenario(saved);setMerge(null);flash("Merged into "+saved.name+" · r"+saved.revision)}} />}
      {showSave && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) =>
            e.target === e.currentTarget && setShowSave(false)
          }
        >
          <div
            className="modal scenario-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="scenario-title"
          >
            <h3 id="scenario-title">{scenarioDraft.saveWorking?"Save scenario":scenarioDraft.branch?"Branch scenario":"Create a new scenario"}</h3>
            <p>
              {scenarioDraft.saveWorking?"Save the current working model as a named scenario. The active kiosk menu will stay the same.":"Choose the model this scenario should inherit. Branches use the saved revision."}
            </p>
            <div className="scenario-form">
              <label>
                Scenario name
                <input
                  type="text"
                  maxLength={80}
                  autoFocus
                  value={scenarioDraft.name}
                  onChange={(e) =>
                    setScenarioDraft((x) => ({ ...x, name: e.target.value }))
                  }
                />
              </label>
              {!scenarioDraft.saveWorking && <label>
                Source scenario
                <Dropdown
                  label="Source scenario"
                  value={scenarioDraft.source}
                  onChange={(source) => setScenarioDraft((x) => ({ ...x, source }))}
                  options={[
                    { value: "", label: "Choose a source…" },
                    ...(!scenarioDraft.branch ? [{ value: "current", label: "Working model" }] : []),
                    ...scenarios.map((x) => ({
                      value: `scenario:${x.id}`,
                      label: `${x.name} · revision ${x.revision}`,
                    })),
                  ]}
                />
              </label>}
              <label>
                Notes <span className="optional">optional</span>
                <textarea
                  maxLength="500"
                  value={scenarioDraft.description}
                  onChange={(e) =>
                    setScenarioDraft((x) => ({
                      ...x,
                      description: e.target.value,
                    }))
                  }
                  placeholder="What assumptions or decision does this scenario test?"
                />
              </label>
              {sourcePreview && (
                <div className="scenario-source-preview">
                  <span>Source preview</span>
                  <div>
                    <b>{sourceState.customersPerDay} customers/day</b>
                    <b>{money(sourcePreview.monthlyGrossRevenue)} revenue</b>
                    <b
                      className={
                        sourcePreview.monthlyProfit < 0 ? "negative" : ""
                      }
                    >
                      {money(sourcePreview.monthlyProfit)} profit
                    </b>
                  </div>
                </div>
              )}
            </div>
            <div className="modal-actions">
              <Button variant="ghost" onClick={() => setShowSave(false)}>
                Cancel
              </Button>
              <Button
                onClick={saveScenario}
                disabled={
                  creatingScenario ||
                  !scenarioDraft.name.trim() ||
                  !scenarioDraft.source
                }
              >
                {creatingScenario ? "Saving…" : scenarioDraft.saveWorking ? "Save scenario" : scenarioDraft.branch ? "Create branch" : "Create scenario"}
              </Button>
            </div>
          </div>
        </div>
      )}
      {history && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => e.target === e.currentTarget && setHistory(null)}
        >
          <div
            className="modal history-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Scenario revision history"
          >
            <h3>{history.scenario.name}</h3>
            <p>
              Every update is retained. Restoring an earlier version creates a
              new revision, so no history is lost.
            </p>
            <div className="revision-list">
              {history.revisions.map((item, index) => (
                <div key={item.revision}>
                  <div>
                    <strong>Revision {item.revision}</strong>
                    {index === 0 && <span className="pill green">Current</span>}
                    <small>
                      {formatTimestamp(item.createdAt)} ·{" "}
                      {item.changeNote}
                    </small>
                  </div>
                  {index > 0 && (
                    <Button
                      variant="ghost"
                      disabled={!!drafts[history.scenario.id]}
                      title={drafts[history.scenario.id]?"Save or discard edits before restoring":undefined}
                      onClick={() => restoreRevision(item.revision)}
                    >
                      Restore
                    </Button>
                  )}
                </div>
              ))}
            </div>
            <div className="modal-actions">
              <Button onClick={() => setHistory(null)}>Done</Button>
            </div>
          </div>
        </div>
      )}
      <div className={`toast ${toast ? "show" : ""}`}>{toast}</div>
    </>
  );
}

function Overview({ state, calc, update }) {
  const kpis = [
    [
      "Average transaction",
      money(calc.avgTransaction, true),
      "Gross, per customer",
    ],
    ["Monthly revenue", money(calc.monthlyGrossRevenue), "GST-inclusive"],
    [
      "Monthly profit",
      money(calc.monthlyProfit),
      pct(calc.operatingMarginPct) + " operating margin",
    ],
    [
      "Break-even",
      calc.breakEvenCustomersDay == null
        ? "—"
        : `${calc.breakEvenCustomersDay}/day`,
      "Whole customers",
    ],
    [
      "Target requirement",
      calc.requiredCustomersDay == null
        ? "—"
        : `${calc.requiredCustomersDay}/day`,
      `${money(state.targetProfit)} monthly profit`,
    ],
    [
      "Units sold / day",
      num(calc.menu.reduce((a, x) => a + x.daily, 0)),
      "Including add-ons",
    ],
  ];
  return (
    <section id="overview" className="section hero">
      <div className="eyebrow">
        Live business model <span />
      </div>
      <div className="hero-grid">
        <div>
          <h1>
            Know your numbers.
            <br />
            <em>Plan your menu.</em>
          </h1>
          <p>
            Every ingredient, menu price and operating assumption flows through
            the model instantly. All figures are AUD.
          </p>
        </div>
        <div className="hero-control">
          <label>
            Daily customers <Tip>Average customers per trading day.</Tip>
          </label>
          <div className="hero-number">
            <Input
              value={state.customersPerDay}
              min={0}
              step="1"
              onChange={(v) => update("customersPerDay", v)}
            />
            <span>people</span>
          </div>
          <input
            className="range"
            type="range"
            min="0"
            max="600"
            value={state.customersPerDay}
            onChange={(e) => update("customersPerDay", Number(e.target.value))}
          />
          <div className="range-labels">
            <span>0</span>
            <span>300</span>
            <span>600</span>
          </div>
        </div>
      </div>
      <div className="kpi-grid">
        {kpis.map(([label, value, meta]) => (
          <div className="kpi" key={label}>
            <span>{label}</span>
            <strong
              className={
                label === "Monthly profit" && calc.monthlyProfit < 0
                  ? "negative"
                  : ""
              }
            >
              {value}
            </strong>
            <small>{meta}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function Profit({ state, calc }) {
  const max = Math.max(300, state.customersPerDay * 1.7);
  const points = Array.from({ length: 31 }, (_, i) => {
    const x = (i * max) / 30;
    return { x, y: monthlyProfitAt(state, x) };
  });
  const periods = [
    [
      "Gross revenue",
      calc.dailyGrossRevenue,
      calc.monthlyGrossRevenue,
      calc.annualGrossRevenue,
    ],
    [
      "GST-exclusive revenue",
      calc.dailyNetRevenue,
      calc.monthlyNetRevenue,
      calc.annualNetRevenue,
    ],
    [
      "Ingredient expense",
      calc.dailyIngredientCost,
      calc.monthlyIngredientCost,
      calc.annualIngredientCost,
    ],
    [
      "Contribution",
      calc.dailyContribution,
      calc.monthlyContribution,
      calc.annualContribution,
    ],
    [
      "Operating profit",
      calc.dailyProfit,
      calc.monthlyProfit,
      calc.annualProfit,
    ],
  ];
  return (
    <section id="profit" className="section">
      <SectionTitle
        kicker="Performance"
        title="Profit calculator"
        text="From the average order to annual operating profit."
      />
      <div className="split-grid">
        <Card>
          <CardTitle
            title="Monthly profit by customer volume"
            text="Current assumptions • fixed costs included"
          />
          <LineChart
            id="profit"
            points={points}
            xLabel={(x) => `${Math.round(x)}`}
            markerX={state.customersPerDay}
          />
        </Card>
        <Card>
          <CardTitle
            title="Monthly operating statement"
            text={`${num(calc.monthlyDays)} average trading days`}
          />
          <div className="statement">
            <div>
              <span>GST-exclusive revenue</span>
              <b>{money(calc.monthlyNetRevenue)}</b>
            </div>
            <div>
              <span>Food &amp; ingredients</span>
              <b>− {money(calc.monthlyIngredientCost)}</b>
            </div>
            <div>
              <span>Variable operating expenses</span>
              <b>− {money(calc.monthlyVariableOperating)}</b>
            </div>
            <div>
              <span>Fixed operating expenses</span>
              <b>− {money(calc.monthlyFixedCosts)}</b>
            </div>
            <div className="statement-total">
              <span>Operating profit</span>
              <strong className={calc.monthlyProfit < 0 ? "negative" : ""}>
                {money(calc.monthlyProfit)}
              </strong>
            </div>
          </div>
          <div className="margin-chips">
            <span>
              <b>{pct(calc.foodCostPct)}</b> food cost
            </span>
            <span>
              <b>{pct(calc.contributionMarginPct)}</b> contribution
            </span>
            <span>
              <b>{pct(calc.operatingMarginPct)}</b> operating
            </span>
          </div>
        </Card>
      </div>
      <Card className="table-card">
        <CardTitle
          title="Daily / monthly / annual view"
          text="Before income tax and startup investment recovery"
        />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Metric</th>
                <th>Daily</th>
                <th>Monthly</th>
                <th>Annual</th>
              </tr>
            </thead>
            <tbody>
              {periods.map((r) => (
                <tr key={r[0]}>
                  <th>{r[0]}</th>
                  {r.slice(1).map((v, i) => (
                    <td
                      key={i}
                      className={
                        r[0] === "Operating profit" && v < 0 ? "negative" : ""
                      }
                    >
                      {money(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </section>
  );
}

function RecordEditor({ children, close, item, label, commit, duplicate }) {
  const ref = useRef(null);
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const product = item.type === "Product";
  const missingPhoto = product && !item.photoId && !file;

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function saveChanges() {
    if (!file) return commit(item);
    setUploading(true);
    setError("");
    try {
      const { id } = await api("/api/photos", {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      commit({ ...item, photoId: id });
    } catch (err) {
      setError(err.message);
      setUploading(false);
    }
  }

  return (
    <dialog className="record-editor studio" ref={ref} aria-labelledby="record-name"
      onCancel={(e) => { e.preventDefault(); if (!uploading) close(); }}>
      <header>
        <div><small>{label}</small><h2 id="record-name">{item.name || label}</h2></div>
        <button type="button" disabled={uploading} aria-label="Close without saving" className="record-close" onClick={close}>×</button>
      </header>
      <div className="record-body" inert={uploading}>
        <div className="record-options">
          {product && (
            <PhotoPicker id={item.photoId} file={file}
              onChange={(next) => { setFile(next); setError(""); }} />
          )}
          <Button variant="ghost" onClick={duplicate}>{product ? "Copy as variant" : "Duplicate"}</Button>
        </div>
        {children}
      </div>
      <div className="record-actions">
        {error && <small className="photo-error" role="alert">{error}</small>}
        <Button variant="ghost" disabled={uploading} onClick={close}>Cancel</Button>
        <Button disabled={uploading || !item.name.trim() || missingPhoto} onClick={saveChanges}>
          {uploading ? "Uploading…" : "Save changes"}
        </Button>
      </div>
    </dialog>
  );
}

function Catalog({ state, setState, calc, scenarios, page, scenarioId, canPublish }) {
  const [type, choose] = useState("Product");
  const [item, editItem] = useState(null);
  const [query, search] = useState("");
  const catalog=state.catalog;
  const exists=item && catalog.some(x=>x.id===item.id);
  const draft=item ? (exists ? catalog.map(x=>x.id===item.id?item:x) : [...catalog,item]) : catalog;
  const preview=item ? calculate({...state,catalog:draft}) : calc;
  const labels={Product:"Product",Recipe:"Recipe",Stock:"Ingredient"};
  const { rows, products, errors } = preview.plan;
  const list = catalog.filter(
    (x) =>
      x.type === type &&
      [x.name, x.category, x.group, x.supplier]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const result = rows.find((x) => x.id === item?.id);
  const costUnit = displayUnit(item?.size, item?.unit) || "sale";
  const selling = type === "Product";
  const recipe = type === "Recipe";
  const save = (next) => setState({ ...state, catalog: next });
  function patch(x, changes) {
    if (
      changes.unit &&
      changes.unit !== x.unit &&
      (users.length || (x.ratio && x.lines.length))
    ) {
      alert(
        "Remove existing references and percentage lines before changing units.",
      );
      return false;
    }
    if (item?.id===x.id) editItem({...item,...changes});
    else save(catalog.map(row=>row.id===x.id?{...row,...changes}:row));
    return true;
  }
  function create(copy) {
    const x = {
      type,
      id: uid(),
      name: "New " + labels[type],
      category: "",
      ...(selling
        ? {
            group: "",
            active: true,
            rate: 0,
            price: 0,
            lines: [],
          }
        : {
            unit: "g",
            size: 1000,
            yield: 100,
            ...(recipe
              ? { portion: 100, lines: [] }
              : { price: 0, history: [] }),
          }),
    };
    if (copy)
      Object.assign(x, deepClone(item), {
        id: x.id,
        name: item.name + " copy",
        ...(selling ? { rate: 0, photoId: undefined } : {}),
      });
    editItem(x);
  }
  const entry = (key, label, initial = 0) => (
    <label>
      {label}
      <Input
        type={typeof initial === "string" ? "text" : "number"}
        value={item[key] ?? initial}
        onChange={(value) =>
          patch(item, {
            [key]: typeof initial === "string" ? value : Math.max(0, Number(value)),
          })
        }
      />
    </label>
  );
  const users = [
    ...state.expenses.filter((e) => e.basis === "usage:" + item?.id),
    ...catalog.filter(
      (x) => x.lines?.some((l) => l.ref === item?.id),
    ),
  ];
  function allowed(x) {
    if (x.id === item?.id || !["Stock", "Recipe"].includes(x.type)) return false;
    if (item?.ratio && x.unit !== item.unit) return false;
    return !x.lines?.some((l) =>
      rows.find((r) => r.id === l.ref)?.usage.has(item?.id),
    );
  }
  const eligible = item ? catalog.filter(allowed) : [];
  const divisor = state.gst.enabled ? 1 + state.gst.ratePct / 100 : 1;
  const [comparison, compare] = useState("");
  const other = scenarios.find((x) => String(x.id) === comparison);
  const previous = other ? upgrade(other.state) : null;
  const variants = selling && item?.group
    ? products.filter(x => x.group === item.group && x.type === type)
    : [];
  return (
    <>
      {page==="menu" && <section id="menu" className="section studio">
        <SectionTitle
          kicker="Menu management"
          title="Product designer"
          text="Build a serving from purchased ingredients, prepared batches and packaging."
        />
        <div className="tools">
          {["Product", "Recipe", "Stock"].map((t, i) => (
            <Button
              key={t}
              aria-pressed={type === t}
              variant={type === t ? "" : "ghost"}
              onClick={() => {
                choose(t);
                search("");
                editItem(null);
              }}
            >
              {["Products", "Recipes", "Ingredients"][i]}
            </Button>
          ))}
        </div>
        <Card>
          <div className="tools">
            <input
              type="search"
              aria-label="Search name, category or supplier"
              placeholder="Search name, category or supplier"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {selling && canPublish && <KioskMenu catalog={scenarioId?catalog.filter(x=>x.active!==false):catalog} scenarioId={scenarioId} api={api} />}
            <Button onClick={() => create(false)}>+ Add {labels[type].toLowerCase()}</Button>
          </div>
          <div className="record-list">
            <div className="record-row record-columns"><span>{labels[type]}</span>
              <span>{selling?"Price":recipe?"Batch output":"Pack size"}</span>
              <span>{selling?"Food cost":recipe?"Batch cost":"Pack price"}</span><span/></div>
            {list.map(x=>{
              const r=rows.find(row=>row.id===x.id);
              const detail=selling?[x.category,x.group].filter(Boolean).join(" · "):recipe?
                x.lines.length+" components":x.supplier||x.category;
              return <button type="button" className="record-row record-link" key={x.id} onClick={()=>editItem(x)}>
                <span className="record-name">
                  {selling && <ProductPhoto id={x.photoId} />}
                  <span><b>{x.name}</b>{detail&&<small>{detail}</small>}</span>
                </span>
                <span>{selling?money(x.price,true):formatQuantity(recipe ? r.output : x.size, x.unit)}</span>
                <span>{money(selling?r.cost:recipe?r.batchCost:x.price,true)}</span><span aria-hidden="true" />
              </button>
            })}
            {!list.length&&<p>{query?"No matching records.":"Add your first "+labels[type].toLowerCase()+"."}</p>}
          </div>
        </Card>
      </section>}
      {item && <RecordEditor key={item.id} item={item} label={labels[type]}
        close={() => editItem(null)} duplicate={() => create(true)}
        commit={(saved) => {
          save(draft.map(x => x.id === saved.id ? saved : x));
          editItem(null);
          search("");
        }}>
        <div>
              <div className="fields">
                {entry("name", "Name", "")}
                {entry("category", "Category", "")}
                {selling ? (
                  <>
                    {entry("group", "Variant group", "")}
                    {entry("minutes", "Prep minutes")}
                    {entry("price", "Selling price $")}
                  </>
                ) : (
                  <>
                    <SizeFields
                      item={item}
                      label={recipe ? "Batch size" : "Pack size"}
                      patch={(changes) => patch(item, changes)}
                    />
                    {entry("yield", "Usable yield %")}
                    {recipe ? (
                      <>
                        <PortionField
                          item={item}
                          label="Portion size"
                          onChange={(portion) => patch(item, { portion })}
                        />
                        {entry("minutes", "Minutes per batch")}
                      </>
                    ) : (
                      <>
                        {entry("supplier", "Supplier", "")}
                        <PortionField
                          item={item}
                          label="Portion size (optional)"
                          onChange={(portion) => patch(item, { portion })}
                        />
                        {entry("price", "Pack price $")}
                      </>
                    )}
                  </>
                )}
              </div>
              {selling && (
                <div className="tools">
                  <Toggle
                    label="Active"
                    checked={item.active}
                    onChange={(active) => patch(item, { active })}
                  />
                  {entry("margin", "Target margin %", 65)}
                  <b>
                    Suggested price{" "}
                    {(item.margin ?? 65) < 100
                      ? money(
                          (result.cost * divisor) /
                            (1 - (item.margin ?? 65) / 100),
                          true,
                        )
                      : "—"}
                  </b>
                </div>
              )}
              {recipe && (
                <div className="tools">
                  <Toggle
                    label="Percentage mix"
                    checked={item.ratio}
                    onChange={(ratio) => {
                      if (
                        ratio &&
                        item.lines.some(
                          (l) =>
                            rows.find((r) => r.id === l.ref).unit !== item.unit,
                        )
                      )
                        return alert(
                          "Percentage mixes require matching input and output units.",
                        );
                      patch(item, {
                        ratio,
                        lines: item.lines.map((l, i) => ({
                          ...l,
                          portions: false,
                          qty: ratio
                            ? (result.components[i].qty * 100) /
                              (item.size || 1)
                            : result.components[i].qty,
                        })),
                      });
                    }}
                  />
                  {entry("notes", "Preparation instructions", "")}
                </div>
              )}
              {item.lines ? (
                <>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Component</th>
                          <th>Quantity</th>
                          <th>Unit</th>
                          <th>Used</th>
                          <th>Cost</th>
                          <th>Share</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {item.lines.map((l, i) => {
                          const part = rows.find((r) => r.id === l.ref);
                          const c = result.components[i];
                          const edit = (changes) =>
                            patch(item, {
                              lines: item.lines.map((a, j) =>
                                i === j ? { ...a, ...changes } : a,
                              ),
                            });
                          return (
                            <tr key={i}>
                              <th>{part.name}</th>
                              <ComponentQuantity
                                key={l.ref}
                                line={l}
                                part={part}
                                ratio={item.ratio}
                                edit={edit}
                              />
                              <td>{formatQuantity(c.qty, part.unit || "each", 3)}</td>
                              <td>{money(c.cost, true)}</td>
                              <td>
                                {pct((c.cost * 100) / (result.batchCost || 1))}
                              </td>
                              <td>
                                <DeleteButton
                                  onClick={() =>
                                    patch(item, {
                                      lines: item.lines.filter(
                                        (_, j) => i !== j,
                                      ),
                                    })
                                  }
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="tools">
                    <Dropdown
                      label="Add component"
                      placeholder="+ Add component"
                      value=""
                      onChange={(ref) =>
                        patch(item, { lines: [...item.lines, { ref, qty: 1 }] })
                      }
                      options={eligible.map((x) => ({
                        value: x.id,
                        label: `${x.name} · ${x.unit || "each"}`,
                      }))}
                    />
                    {recipe && (
                      <span>
                        Batch {money(result.batchCost, true)} ·{" "}
                        {num(result.output / (item.portion || 1))} portions ·{" "}
                        {money(result.cost * item.portion, true)} per portion
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <div className="tools">
                  <Button
                    variant="ghost"
                    onClick={() =>
                      patch(item, {
                        history: [
                          ...(item.history || []),
                          {
                            date: new Date().toLocaleDateString("en-AU"),
                            price: item.price,
                            size: item.size,
                            unit: item.unit,
                          },
                        ],
                      })
                    }
                  >
                    Record current price
                  </Button>
                  {item.history?.map((h, i) => (
                    <small key={i}>
                      {h.date} · {money(h.price, true)} / {formatQuantity(h.size, h.unit)}
                    </small>
                  ))}
                </div>
              )}
              <div className="tools">
                <strong>
                  Cost ${(result.cost * (costUnit === "kg" ? 1000 : 1)).toLocaleString("en-AU", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 5,
                  })} / {costUnit}
                </strong>
                {selling && (
                  <b>
                    Gross profit {money(result.unitGrossProfit, true)} ·{" "}
                    {pct(
                      (result.unitGrossProfit * divisor * 100) /
                        (item.price || 1),
                    )}
                  </b>
                )}
                {users.length ? (
                  <small>Used by {users.map((x) => x.name).join(", ")}</small>
                ) : (
                  <Button
                    variant="danger"
                    onClick={() => {
                      if (!exists || confirm("Remove " + item.name + "?")) {
                        if(exists) save(catalog.filter(x=>x.id!==item.id));
                        editItem(null);
                      }
                    }}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
        {variants.length>1 && <Card>
          <CardTitle title={item.group} text="Compare quantities across variants. Choose a variant to edit its serving."/>
          <div className="table-scroll"><table><thead><tr><th>Component</th>{variants.map(v=>
            <th key={v.id}><button onClick={()=>editItem(catalog.find(x=>x.id===v.id))}>{v.name}</button></th>)}</tr></thead>
            <tbody>{[...new Set(variants.flatMap(v=>v.lines.map(l=>l.ref)))].map(id=>{
              const part=rows.find(r=>r.id===id)
              return <tr key={id}>
                <th>{part.name}</th>
                {variants.map(v => {
                  const total = v.components.reduce(
                    (sum, c, i) => sum + (v.lines[i].ref === id ? c.qty : 0), 0,
                  );
                  return <td key={v.id}>{formatQuantity(total, part.unit || "each", 3)}</td>;
                })}
              </tr>
            })}
            <tr><th>Cost</th>{variants.map(v=><td key={v.id}>{money(v.cost,true)}</td>)}</tr>
            <tr><th>Price</th>{variants.map(v=><td key={v.id}>{money(v.price,true)}</td>)}</tr>
            </tbody></table></div>
        </Card>}
      {errors.map(e=><Validation key={e} ok={false}>{e}</Validation>)}
      </RecordEditor>}
      {page==="forecast" && <section id="forecast" className="section studio">
        <SectionTitle
          kicker="Sales forecast"
          title="What customers order"
          text="Enter the percentage of all customers who buy each item. One customer can buy several items, so the percentages can total more than 100%."
        />
        <div className="tools">
          <label>Customers per day
            <Input value={state.customersPerDay} onChange={v=>setState({...state,customersPerDay:Math.max(0,Number(v))})}/>
          </label>
          <strong>{num(products.reduce((a,x)=>a+x.daily,0),2)} items/day</strong>
          <b>{money(calc.dailyGrossRevenue,true)} sales/day</b>
        </div>
        {errors.map((e) => (
          <Validation key={e} ok={false}>
            {e}
          </Validation>
        ))}
        <Card className="table-card">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Sell",
                    "Item",
                    "Customers buying (%)",
                    "Units/day",
                    "Sales/day",
                    "Price",
                    "Cost",
                    "Gross profit",
                    "Margin",
                    "Gross profit/mo",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {products.map((x) => {
                  const row = catalog.find((r) => r.id === x.id);
                  return (
                    <tr key={x.id}>
                      <td>
                        <Toggle
                          checked={x.active}
                          onChange={(active) => patch(row, { active })}
                        />
                      </td>
                      <th>
                        <a
                          href="#forecast"
                          onClick={() => {
                            choose(x.type);
                            editItem(row);
                            search("");
                          }}
                        >
                          {x.name}
                        </a>
                        <small>
                          {x.category} · {x.group}
                        </small>
                      </th>
                      <td>
                        <Input value={row.rate} min={0} max={100} suffix="%"
                          onChange={v=>patch(row,{rate:Math.min(100,Math.max(0,Number(v)))})}/>
                      </td>
                      <td>{num(x.daily,2)}</td>
                      <td>{money(x.daily*x.price,true)}</td>
                      <td>{money(x.price,true)}</td>
                      <td>{money(x.cost, true)}</td>
                      <td>{money(x.unitGrossProfit, true)}</td>
                      <td>
                        {pct(
                          (x.unitGrossProfit * divisor * 100) / (x.price || 1),
                        )}
                      </td>
                      <td>
                        {money(x.unitGrossProfit * x.daily * calc.monthlyDays)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </section>}
      {page==="prep" && <section id="prep" className="section">
        <SectionTitle
          kicker="Production"
          title="Daily preparation"
          text="Full batches rounded up before carryover."
        />
        <Card>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Recipe</th>
                  <th>Required</th>
                  <th>Full batches</th>
                  <th>Prep minutes</th>
                </tr>
              </thead>
              <tbody>
                {rows
                  .filter((x) => x.type === "Recipe")
                  .map((x) => (
                    <tr key={x.id}>
                      <th>{x.name}</th>
                      <td>
                        {formatQuantity(x.dailyQty, x.unit, 1)}
                      </td>
                      <td>{Math.ceil(x.dailyQty / x.output - 1e-10)}</td>
                      <td>
                        {Math.ceil(x.dailyQty / x.output - 1e-10) *
                          (x.minutes || 0)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>}
      {page==="compare" && <section id="compare" className="section">
        <SectionTitle
          kicker="Scenario comparison"
          title="Changes from saved model"
        />
        <Card>
          <Dropdown
            label="Comparison baseline"
            value={comparison}
            onChange={compare}
            options={[
              { value: "", label: "Choose baseline" },
              ...scenarios.map((x) => ({ value: String(x.id), label: x.name })),
            ]}
          />
          {previous && (
            <>
              <h3>
                Monthly profit change{" "}
                {money(
                  calc.monthlyProfit - calculate(previous).monthlyProfit,
                  true,
                )}
              </h3>
              {[
                "catalog",
                "expenses",
                "schedule",
                "gst",
                "owners",
                "customersPerDay",
                "targetProfit",
              ].map((k) => {
                const arr = (s) =>
                  Array.isArray(s[k])
                    ? s[k]
                    : [{ id: k, name: k, value: s[k] }];
                const old = arr(previous),
                  current = arr(state);
                return [...new Set([...old, ...current].map((x) => x.id))].map(
                  (id) => {
                    const a = old.find((x) => x.id === id),
                      b = current.find((x) => x.id === id);
                    if (JSON.stringify(a) === JSON.stringify(b)) return null;
                    return (
                      <details key={id}>
                        <summary>
                          {b?.name || a.name} ·{" "}
                          {!a ? "Added" : !b ? "Removed" : "Changed"}
                        </summary>
                        <pre>
                          {JSON.stringify(a, null, 2)} →{" "}
                          {JSON.stringify(b, null, 2)}
                        </pre>
                      </details>
                    );
                  },
                );
              })}
            </>
          )}
        </Card>
      </section>}
    </>
  );
}
function Schedule({ state, calc, setState, update, reset }) {
  const edit = (id, patch) =>
    setState((s) => ({
      ...s,
      schedule: {
        ...s.schedule,
        sessions: s.schedule.sessions.map((x) =>
          x.id === id ? { ...x, ...patch } : x,
        ),
      },
    }));
  return (
    <section id="schedule" className="section">
      <SectionTitle
        kicker="When you trade"
        title="Trading schedule"
        text="Sessions determine throughput and fixed-cost allocation."
        onReset={reset}
      />
      <div className="control-strip">
        <label>
          Days / week
          <Input
            suffix="days"
            value={state.schedule.daysPerWeek}
            min={1}
            max={7}
            step="1"
            onChange={(v) => update("schedule.daysPerWeek", v)}
          />
        </label>
        <label>
          Weeks / year
          <Input
            suffix="weeks"
            value={state.schedule.weeksPerYear}
            min={1}
            max={53}
            step="1"
            onChange={(v) => update("schedule.weeksPerYear", v)}
          />
        </label>
        <label>
          Lunch customer share
          <Input
            suffix="%"
            value={state.schedule.lunchSharePct}
            min={0}
            max={100}
            onChange={(v) => update("schedule.lunchSharePct", v)}
          />
        </label>
        <div>
          <span>Monthly days</span>
          <strong>{num(calc.monthlyDays)}</strong>
        </div>
        <div>
          <span>Monthly hours</span>
          <strong>{num(calc.monthlyDays * calc.dailyHours)}</strong>
        </div>
      </div>
      <Validation ok={calc.validation.tradingHours}>
        {calc.dailyHours
          ? `${num(calc.dailyHours)} trading hours per day`
          : "Enable a valid trading session"}
      </Validation>
      <div className="split-grid">
        {calc.sessions.map((session) => (
          <Card key={session.id}>
            <div className="session-head">
              <Toggle
                checked={session.enabled}
                onChange={(v) => edit(session.id, { enabled: v })}
                label={session.name}
              />
              <strong>{num(session.hours)} hours</strong>
            </div>
            <div className="form-grid">
              <label>
                Opening
                <Input
                  type="time"
                  step="60"
                  value={session.open}
                  onChange={(v) => edit(session.id, { open: v })}
                />
              </label>
              <label>
                Closing
                <Input
                  type="time"
                  step="60"
                  value={session.close}
                  onChange={(v) => edit(session.id, { close: v })}
                />
              </label>
            </div>
            <div className="session-metric">
              <span>Expected customers</span>
              <b>
                {num(
                  (state.customersPerDay *
                    (session.id === "lunch"
                      ? state.schedule.lunchSharePct
                      : 100 - state.schedule.lunchSharePct)) /
                    100,
                  0,
                )}
              </b>
            </div>
          </Card>
        ))}
      </div>
    </section>
  );
}

function Expenses({ state, calc, setState, reset }) {
  const basisOptions = [
    ...Object.entries(BASIS).map(([value, label]) => ({ value, label })),
    ...state.catalog.map((row) => ({
      value: `usage:${row.id}`,
      label: `Per ${row.name} (${row.portion ? "portion" : row.unit || "sale"})`,
    })),
  ];
  const edit = (id, patch) =>
    setState((s) => ({
      ...s,
      expenses: s.expenses.map((x) => (x.id === id ? { ...x, ...patch } : x)),
    }));
  return (
    <section id="expenses" className="section">
      <SectionTitle
        kicker="Cost control"
        title="Operating expenses"
        text="Specific line items can replace broad allowances."
        onReset={reset}
      />
      <div className="note">
        <b>Avoid double-counting:</b> disable the general allowance when
        itemised costs cover the same expense.
      </div>
      <Card className="table-card">
        <div className="table-scroll">
          <table className="editor-table">
            <thead>
              <tr>
                <th>Use</th>
                <th>Expense</th>
                <th>Amount</th>
                <th>Basis</th>
                <th>GST credit</th>
                <th>Monthly</th>
                <th>Class</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {state.expenses.map((x) => {
                const row = calc.expenseRows.find((r) => r.id === x.id);
                return (
                  <tr key={x.id} className={!x.active ? "muted-row" : ""}>
                    <td>
                      <Toggle
                        checked={x.active}
                        onChange={(v) => edit(x.id, { active: v })}
                      />
                    </td>
                    <td>
                      <Input
                        type="text"
                        value={x.name}
                        onChange={(v) => edit(x.id, { name: v })}
                      />
                    </td>
                    <td>
                      <Input
                        prefix={x.basis === "revenuePct" ? null : "$"}
                        suffix={x.basis === "revenuePct" ? "%" : null}
                        value={x.amount}
                        min={0}
                        onChange={(v) => edit(x.id, { amount: v })}
                      />
                    </td>
                    <td>
                      <Dropdown
                        label={`Basis for ${x.name || "expense"}`}
                        value={x.basis}
                        onChange={(basis) => edit(x.id, { basis })}
                        options={basisOptions}
                      />
                    </td>
                    <td>
                      <Toggle
                        checked={x.gstClaimable}
                        onChange={(v) => edit(x.id, { gstClaimable: v })}
                      />
                    </td>
                    <td>{row ? money(row.monthly) : "—"}</td>
                    <td>
                      <span
                        className={`pill ${row?.variable ? "amber" : "green"}`}
                      >
                        {row?.variable ? "Variable" : "Fixed"}
                      </span>
                    </td>
                    <td>
                      <DeleteButton
                        onClick={() =>
                          setState((s) => ({
                            ...s,
                            expenses: s.expenses.filter((i) => i.id !== x.id),
                          }))
                        }
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="card-footer">
          <Button
            variant="ghost"
            onClick={() =>
              setState((s) => ({
                ...s,
                expenses: [
                  ...s.expenses,
                  {
                    id: uid("expense"),
                    active: true,
                    name: "New expense",
                    amount: 0,
                    basis: "monthly",
                    gstClaimable: false,
                  },
                ],
              }))
            }
          >
            Add expense
          </Button>
          <b>{money(calc.monthlyOperatingExpenses)} / month</b>
        </div>
      </Card>
    </section>
  );
}

function Gst({ state, calc, update, reset }) {
  return (
    <section id="gst" className="section">
      <SectionTitle
        kicker="Tax model"
        title="GST settings"
        text="Takeaway menu prices are treated as GST-inclusive when enabled."
        onReset={reset}
      />
      <div className="split-grid">
        <Card>
          <Toggle
            checked={state.gst.enabled}
            onChange={(v) => update("gst.enabled", v)}
            label="Model GST"
          />
          <label className="block-label">
            GST rate
            <Input
              suffix="%"
              value={state.gst.ratePct}
              min={0}
              max={100}
              step=".1"
              onChange={(v) => update("gst.ratePct", v)}
            />
          </label>
          <p className="fineprint">
            Expense credits remain zero unless each expense is explicitly marked
            as containing claimable GST.
          </p>
        </Card>
        <Card>
          <CardTitle
            title="Estimated monthly GST"
            text="Planning estimate only"
          />
          <div className="statement">
            <div>
              <span>Gross revenue</span>
              <b>{money(calc.monthlyGrossRevenue)}</b>
            </div>
            <div>
              <span>GST-exclusive revenue</span>
              <b>{money(calc.monthlyNetRevenue)}</b>
            </div>
            <div>
              <span>GST collected</span>
              <b>{money(calc.gstCollectedMonthly)}</b>
            </div>
            <div>
              <span>Expense GST credits</span>
              <b>− {money(calc.expenseGstCreditsMonthly)}</b>
            </div>
            <div className="statement-total">
              <span>Net GST liability</span>
              <strong>{money(calc.netGstLiabilityMonthly)}</strong>
            </div>
          </div>
        </Card>
      </div>
    </section>
  );
}

function Targets({ state, calc, update }) {
  const targets = [0, 5000, 10000, 15000, 20000, 30000];
  const required = calc.requiredCustomersDay;
  const dailyHours = calc.dailyHours || 1;
  const lunch =
    required == null ? 0 : (required * state.schedule.lunchSharePct) / 100;
  return (
    <section id="targets" className="section">
      <SectionTitle
        kicker="Work backwards"
        title="Profit targets & break-even"
        text="Required customer volumes round upward to whole people."
      />
      <div className="target-hero">
        <div>
          <label>Monthly operating profit target</label>
          <div className="target-input">
            <span>$</span>
            <Input
              value={state.targetProfit}
              min={0}
              step="500"
              onChange={(v) => update("targetProfit", v)}
            />
          </div>
          <input
            className="range"
            type="range"
            min="0"
            max="50000"
            step="500"
            value={state.targetProfit}
            onChange={(e) => update("targetProfit", Number(e.target.value))}
          />
        </div>
        <div>
          <span>Required daily customers</span>
          <strong>{required ?? "—"}</strong>
          <small>
            {required != null
              ? `${Math.ceil(required * state.schedule.daysPerWeek)} per week`
              : "Target not achievable"}
          </small>
        </div>
      </div>
      {!calc.achievable && (
        <Validation ok={false}>
          Contribution per customer is zero or negative. Raise prices or reduce
          variable costs.
        </Validation>
      )}
      <div className="split-grid">
        <Card>
          <CardTitle
            title="Required operating pace"
            text="At the current profit target"
          />
          <div className="stat-list">
            <div>
              <span>Customers / trading hour</span>
              <b>{required == null ? "—" : num(required / dailyHours, 1)}</b>
            </div>
            <div>
              <span>Lunch customers</span>
              <b>{required == null ? "—" : Math.ceil(lunch)}</b>
            </div>
            <div>
              <span>Dinner customers</span>
              <b>{required == null ? "—" : Math.ceil(required - lunch)}</b>
            </div>
            <div>
              <span>Average time / customer</span>
              <b>
                {required ? `${num((dailyHours * 60) / required, 1)} min` : "—"}
              </b>
            </div>
          </div>
        </Card>
        <Card>
          <CardTitle
            title="Required daily sales"
            text="Expected volume by active menu product"
          />
          <div className="mini-list">
            {calc.menu.map((x) => (
              <div key={x.id}>
                <span>{x.name}</span>
                <b>
                  {required == null
                    ? "—"
                    : `${num(required * x.weight, 1)} • ${money((required * x.weight) * x.price)}`}
                </b>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <Card className="table-card">
        <CardTitle
          title="Profit target comparison"
          text="Daily customers required under the current model"
        />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Monthly target</th>
                <th>5 days/week</th>
                <th>6 days/week</th>
                <th>Current schedule</th>
              </tr>
            </thead>
            <tbody>
              {targets.map((t) => (
                <tr key={t}>
                  <th>{t ? money(t) : "Break-even"}</th>
                  <td>{customersForTarget(state, t, 5) ?? "—"}</td>
                  <td>{customersForTarget(state, t, 6) ?? "—"}</td>
                  <td>
                    <b>
                      {customersForTarget(
                        state,
                        t,
                        state.schedule.daysPerWeek,
                      ) ?? "—"}
                    </b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </section>
  );
}

function Procurement({ calc }) {
  return (
    <section id="procurement" className="section">
      <SectionTitle
        kicker="Prep & purchasing"
        title="Procurement requirements"
        text="Expected consumption and package-rounded quantities."
      />
      <Card className="table-card">
        <CardTitle
          title="Ingredient consumption"
          text="At the current daily customer volume"
        />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Ingredient</th>
                <th>Daily use</th>
                <th>Weekly use</th>
                <th>Monthly use</th>
                <th>Monthly cost</th>
                <th>Packages / month</th>
                <th>Purchase spend</th>
              </tr>
            </thead>
            <tbody>
              {calc.procurementRows.map((x, i) => (
                <tr key={`${x.name}-${i}`}>
                  <th>{x.name}</th>
                  <td>
                    {formatQuantity(x.dailyQty, x.unit)}
                  </td>
                  <td>
                    {formatQuantity(x.weeklyQty, x.unit)}
                  </td>
                  <td>
                    {formatQuantity(x.monthlyQty, x.unit)}
                  </td>
                  <td>{money(x.monthlyCost)}</td>
                  <td>{num(x.monthlyPackages, 0)}</td>
                  <td>
                    {money(
                      x.monthlyPackages * x.packageSize * x.priceUnit,
                      true,
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </section>
  );
}

function Sensitivity({ state, calc, sensitivity, setSensitivity }) {
  const config = {
    ...Object.fromEntries(
      state.expenses.map((e, i) => [
        "expense" + e.id,
        {
          label: e.name + " · expense",
          base: e.amount,
          set: (s, v) => (s.expenses[i].amount = v),
          fmt: (v) => money(v, true),
        },
      ]),
    ),
    customers: {
      label: "Daily customers",
      base: state.customersPerDay,
      set: (s, v) => (s.customersPerDay = v),
      fmt: (v) => num(v, 0),
    },
    ...Object.fromEntries(
      state.catalog.flatMap((x, i) =>
        ["price", "rate", "portion"]
          .filter((k) => k in x)
          .map((k) => [
            x.id + k,
            {
              label: x.name + " · " + (k==="rate"?"customers buying (%)":k),
              base: x[k],
              set: (s, v) => (s.catalog[i][k] = k==="rate"?Math.min(100,v):v),
              fmt: (v) => {
                if (k === "portion") return formatQuantity(v, x.unit);
                return k === "price" ? money(v, true) : num(v, 2);
              },
            },
          ]),
      ),
    ),
    days: {
      label: "Trading days/week",
      base: state.schedule.daysPerWeek,
      set: (s, v) => (s.schedule.daysPerWeek = v),
      fmt: (v) => num(v, 1),
    },
  };
  const c = config[sensitivity.key] || config.customers;
  const range = sensitivity.range / 100;
  const points = Array.from({ length: 31 }, (_, i) => {
    const x = Math.max(0, c.base * (1 - range + (2 * range * i) / 30));
    const copy = deepClone(state);
    c.set(copy, x);
    return { x, y: calculate(copy).monthlyProfit };
  });
  return (
    <section id="sensitivity" className="section">
      <SectionTitle
        kicker="Stress test"
        title="Sensitivity analysis"
        text="Vary one assumption while all others stay fixed."
      />
      <Card>
        <div className="sensitivity-controls">
          <label>
            Parameter
            <Dropdown
              label="Parameter"
              value={config[sensitivity.key] ? sensitivity.key : "customers"}
              onChange={(key) => setSensitivity((x) => ({ ...x, key }))}
              options={Object.entries(config).map(([value, item]) => ({
                value,
                label: item.label,
              }))}
            />
          </label>
          <label>
            Range around current
            <Input
              suffix="%"
              value={sensitivity.range}
              min={5}
              max={100}
              step="5"
              onChange={(v) => setSensitivity((x) => ({ ...x, range: v }))}
            />
          </label>
          <div>
            <span>Current monthly profit</span>
            <strong>{money(calc.monthlyProfit)}</strong>
          </div>
        </div>
        <LineChart
          id="sensitivity"
          points={points}
          markerX={c.base}
          xLabel={c.fmt}
        />
      </Card>
    </section>
  );
}

function ScenarioManagement({scenarios,live,viewed,drafts,view,saveState,saveRevision,activate,openNewScenario,openHistory,deleteScenario,beginMerge,exportFile,discard,reset}) {
  const edited=viewed && drafts[viewed.id];
  return (
    <section id="scenarios" className="section">
      <SectionTitle kicker="Business settings" title="Scenario management"
        text="Switch views in the top bar. Only the active scenario supplies the kiosk menu."/>
      <div className="scenario-workspace">
        <div>
          <strong>{live?"Active · "+live.name+" · r"+live.revision:"No active scenario"}</strong>
          <small>{live?"Default for Business and the takeaway kiosk.":"The kiosk uses the published menu until you activate a scenario."}</small>
        </div>
        <div><Button onClick={()=>openNewScenario()}>New scenario</Button></div>
      </div>
      <div className="scenario-workspace">
        <div>
          <strong>Viewing · {viewed ? viewed.name+" · r"+viewed.revision:"Working model"}</strong>
          <small>{!viewed?saveState:edited?"Unsaved edits are kept in this tab until you save or discard them.":"Changes to this view are drafts until you save a revision."}</small>
        </div>
        <div>
          <ActionMenu label="Model tools" actions={[
            {label:"Export CSV",run:()=>exportFile("csv")},
            {label:"Export full JSON model",run:()=>exportFile("json")},
            ...(!viewed?[{label:"Reset working model",danger:true,run:reset}]:[]),
          ]}/>
          {edited&&<Button variant="ghost" onClick={discard}>Discard edits</Button>}
          {viewed&&<Button onClick={()=>saveRevision(viewed)} disabled={!edited}>Save revision</Button>}
        </div>
      </div>
      <Card className="table-card scenario-library">
        <CardTitle title="Saved scenarios" text="Open the three-dot menu to activate, branch, merge or view history."/>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Scenario</th>
                <th>Source</th>
                <th>Customers / day</th>
                <th>Monthly revenue</th>
                <th>Operating profit</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {scenarios.length ? (
                scenarios.map((x) => {
                  const r = x.state ? calculate(x.state) : null;
                  return (
                    <tr key={x.id}>
                      <th>
                        <span className="scenario-name">{x.name}
                          {live?.id===x.id && <span className="pill green">Active</span>}
                          {viewed?.id===x.id&&<span className="view-tag">Viewing</span>}
                          {drafts[x.id]&&<span className="view-tag">Unsaved</span>}
                        </span>
                        <small className="scenario-note">r{x.revision} · {formatTimestamp(x.updatedAt)}</small>
                        {x.description && (
                          <small className="scenario-note">
                            {x.description}
                          </small>
                        )}
                      </th>
                      <td>
                        <span className="lineage">
                          ← {x.sourceName}
                          {x.sourceRevision ? ` · r${x.sourceRevision}` : ""}
                        </span>
                      </td>
                      <td>{x.state?.customersPerDay ?? "—"}</td>
                      <td>{r ? money(r.monthlyGrossRevenue) : "—"}</td>
                      <td className={r?.monthlyProfit < 0 ? "negative" : ""}>
                        {r ? money(r.monthlyProfit) : "—"}
                        {r && <small className="scenario-note">{pct(r.operatingMarginPct)} margin</small>}
                      </td>
                      <td>
                        <ActionMenu
                          iconOnly
                          label={`Actions for ${x.name}`}
                          actions={[
                            {label:"View",run:()=>view(x.id)},
                            ...(drafts[x.id]?[{label:"Save revision",run:()=>saveRevision(x)}]:[]),
                            ...(x.id!==live?.id?[{label:"Set active",run:()=>activate(x)}]:[]),
                            {label:"Branch",run:()=>openNewScenario(x.id)},
                            {label:"Merge into…",run:()=>beginMerge(x)},
                            { label: "History", run: () => openHistory(x) },
                            ...(x.id!==live?.id?[{ label: "Delete", danger: true, run: () => deleteScenario(x.id) }]:[]),
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="6" className="empty">
                    No saved scenarios yet. Create one and choose either the
                    working model or an existing scenario as its source.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </section>
  );
}

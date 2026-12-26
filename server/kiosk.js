import { Router } from "express";
import { pool, transaction } from "./db.js";
import { upgrade } from "../src/catalog.js";
import { defaults } from "../src/model.js";
import { menuDraft, lineDetails, lineTotal } from "../src/kiosk/menu.js";

function check(valid, message, status = 400) {
  if (!valid) throw Object.assign(new Error(message), { status });
}
function text(value, length, required = false) {
  check(
    typeof value === "string" &&
      value.length <= length &&
      (!required || value.trim()),
    "Check the menu names and text lengths.",
  );
  return value.trim();
}
function integer(value, min, max) {
  check(
    Number.isInteger(value) && value >= min && value <= max,
    "Invalid quantity or price.",
  );
  return value;
}

// Whitelist the fields that may appear in the kiosk. Never send a model or recipe.
function publicProduct(item) {
  check(
    item && ["hidden", "sold", "available"].includes(item.status),
    "Choose availability.",
  );
  check(
    Array.isArray(item.options) && item.options.length <= 40,
    "Check product options.",
  );
  const options = item.options.map((option) => {
    check(
      option && ["extra", "remove", "choice"].includes(option.kind),
      "Unknown option type.",
    );
    const base = { kind: option.kind, name: text(option.name, 70, true) };
    return option.kind === "extra"
      ? {
          ...base,
          price: integer(option.price, 0, 100000),
          max: integer(option.max, 1, 10),
        }
      : base;
  });
  return {
    id: text(item.id, 100, true),
    name: text(item.name, 120, true),
    price: integer(item.price, 0, 1000000),
    category: text(item.category, 80, true),
    photoId: text(item.photoId, 64, true),
    status: item.status,
    notes: item.notes === true,
    description: text(item.description, 300),
    allergens: text(item.allergens, 300),
    options,
  };
}

async function validateMenu(db, items) {
  check(Array.isArray(items) && items.length <= 500, "Invalid menu.");
  const products = items.map(publicProduct);
  check(
    new Set(products.map((x) => x.id)).size === products.length,
    "Duplicate menu item.",
  );
  const ids = [...new Set(products.map((x) => x.photoId))];
  const images = await db.query(
    "SELECT id FROM product_photos WHERE id=ANY($1::text[])",
    [ids],
  );
  check(
    images.rowCount === ids.length,
    "Every product needs an uploaded photo.",
  );
  return products;
}

export async function initKiosk(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS kiosk_menu (
      id INTEGER PRIMARY KEY CHECK (id=1),
      version INTEGER NOT NULL DEFAULT 1,
      products JSONB NOT NULL,
      published_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    ALTER TABLE kiosk_menu ADD COLUMN IF NOT EXISTS scenario_id INTEGER REFERENCES scenarios(id) ON DELETE RESTRICT;
    ALTER TABLE kiosk_menu ADD COLUMN IF NOT EXISTS retained_products JSONB NOT NULL DEFAULT '[]';
    CREATE TABLE IF NOT EXISTS kiosk_orders (
      id BIGSERIAL PRIMARY KEY,
      request_id UUID UNIQUE NOT NULL,
      menu_version INTEGER NOT NULL,
      items JSONB NOT NULL,
      total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
      payment_status TEXT NOT NULL CHECK (payment_status = 'simulated'),
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  if ((await db.query("SELECT id FROM kiosk_menu WHERE id=1")).rowCount) return;
  const {
    rows: [model],
  } = await db.query("SELECT state_json FROM workspace_model WHERE id=1");
  const state = model ? JSON.parse(model.state_json) : defaults;
  const draft = menuDraft(upgrade(state).catalog).filter((p) => p.photoId);
  const products = await validateMenu(db, draft);
  await db.query(
    "INSERT INTO kiosk_menu(id,products) VALUES(1,$1) ON CONFLICT DO NOTHING",
    [JSON.stringify(products)],
  );
}

export function priceOrder(products, lines) {
  check(
    Array.isArray(lines) && lines.length && lines.length <= 99,
    "Check your order quantity.",
  );
  return lines.map((line) => {
    const product = products.find((p) => p.id === line?.id);
    check(product?.status === "available", "This item is unavailable.");
    const quantity = integer(line.quantity, 1, 99);
    check(
      Array.isArray(line.selections) &&
        line.selections.length === product.options.length,
      "Check your customisations.",
    );
    let choices = 0;
    const selections = product.options.map((option, i) => {
      const n = integer(line.selections[i], 0, option.max ?? 1);
      if (option.kind === "choice") choices += n;
      return n;
    });
    if (product.options.some((o) => o.kind === "choice"))
      check(choices === 1, "Select one option.");
    const note = text(line.note ?? "", product.notes ? 120 : 0);
    const selection = { quantity, selections };
    return {
      id: product.id,
      name: product.name,
      quantity,
      note,
      details: lineDetails(product, selection),
      amount: lineTotal(product, selection),
    };
  });
}

// Lock the saved scenario first and the menu second in every activation and edit.
// Preserve kiosk-only settings for products absent from an alternate catalogue.
export async function applyScenario(
  db,
  scenario,
  { activate = false, expectedActiveId } = {},
) {
  const {
    rows: [menu],
  } = await db.query(
    "SELECT scenario_id, products, retained_products FROM kiosk_menu WHERE id=1 FOR UPDATE",
  );
  if (expectedActiveId !== undefined)
    check(
      menu.scenario_id === expectedActiveId,
      "The active scenario changed. Refresh before continuing.",
      409,
    );
  if (!activate && menu.scenario_id !== scenario.id) return;
  const state = upgrade(JSON.parse(scenario.state_json));
  const previous = [...menu.products, ...menu.retained_products];
  const draft = menuDraft(
    state.catalog.filter((p) => p.active !== false),
    previous,
  );
  const products = await validateMenu(db, draft);
  const current = new Set(products.map((p) => p.id));
  const retained = previous.filter((p) => !current.has(p.id));
  await db.query(
    `UPDATE kiosk_menu SET scenario_id=$1,products=$2,retained_products=$3,
       version=version+1,published_at=CURRENT_TIMESTAMP WHERE id=1`,
    [scenario.id, JSON.stringify(products), JSON.stringify(retained)],
  );
}

export const kioskRoutes = Router();
kioskRoutes.get(["/customer/menu", "/business/menu"], async (req, res) => {
  const {
    rows: [menu],
  } = await pool.query("SELECT version, products FROM kiosk_menu WHERE id=1");
  if (req.path === "/customer/menu")
    menu.products = menu.products.filter((p) => p.status !== "hidden");
  res.set("Cache-Control", "no-store").json(menu);
});
kioskRoutes.put("/business/menu", async (req, res) => {
  const {
    rows: [live],
  } = await pool.query(
    "SELECT scenario_id, products FROM kiosk_menu WHERE id=1",
  );
  const settings = await validateMenu(pool, req.body?.products);
  let products = settings;
  if (live.scenario_id !== null) {
    check(
      live.scenario_id === req.body.scenarioId,
      "Open the active scenario to edit kiosk settings.",
      409,
    );
    // Only kiosk settings can change here. Prices, photos and products come from the saved revision.
    products = live.products.map((p) => {
      const edit = settings.find((x) => x.id === p.id);
      check(edit, "The active menu changed. Reopen the kiosk menu.", 409);
      const { description, allergens, notes, status, options } = edit;
      return { ...p, description, allergens, notes, status, options };
    });
  }
  const {
    rows: [menu],
  } = await pool.query(
    `UPDATE kiosk_menu SET products=$1,version=version+1,published_at=CURRENT_TIMESTAMP
      WHERE id=1 AND version=$2 RETURNING version`,
    [JSON.stringify(products), integer(req.body.version, 1, 2147483646)],
  );
  check(menu, "Someone else published changes. Reopen the kiosk menu.", 409);
  res.json(menu);
});

const receipt = (row) => ({
  number: String(row.id).padStart(3, "0"),
  total: row.total_cents,
  payment: "simulated",
});
kioskRoutes.post("/customer/orders", async (req, res) => {
  const { requestId, version, lines, total } = req.body || {};
  check(
    typeof requestId === "string" &&
      /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId),
    "Invalid checkout reference.",
  );
  const order = await transaction(async (db) => {
    // A retry after a lost response returns the same collection number.
    const existing = async () =>
      (
        await db.query(
          "SELECT id,total_cents FROM kiosk_orders WHERE request_id=$1",
          [requestId],
        )
      ).rows[0];
    const previous = await existing();
    if (previous) return previous;
    const {
      rows: [menu],
    } = await db.query(
      "SELECT version,products FROM kiosk_menu WHERE id=1 FOR SHARE",
    );
    check(
      menu.version === version,
      "The menu has changed. Review your order again.",
      409,
    );
    const items = priceOrder(menu.products, lines);
    const amount = items.reduce((sum, item) => sum + item.amount, 0);
    check(
      amount === total && amount <= 2147483647,
      "The order total has changed. Review your order again.",
    );
    const {
      rows: [saved],
    } = await db.query(
      `INSERT INTO kiosk_orders(request_id,menu_version,items,total_cents,payment_status)
       VALUES($1,$2,$3,$4,'simulated') ON CONFLICT(request_id) DO NOTHING RETURNING id,total_cents`,
      [requestId, version, JSON.stringify(items), amount],
    );
    return saved || existing();
  });
  res.status(201).json(receipt(order));
});

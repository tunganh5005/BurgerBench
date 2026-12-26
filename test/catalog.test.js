import { test } from "node:test";
import assert from "node:assert/strict";
import { upgrade } from "../src/catalog.js";
import { defaults, calculate, deepClone } from "../src/model.js";

test("original photos resolve on older catalogs without changing replacements or copies", () => {
  const state = { catalog: [
    { type: "Product", id: "single" },
    { type: "Product", id: "double", photoId: "replacement" },
    { type: "Product", id: "new-variant" },
    { type: "Stock", id: "penta" },
  ] };
  const migrated = upgrade(state);
  assert.deepEqual(migrated.catalog.map(x => x.photoId), [
    "original-single", "replacement", undefined, undefined,
  ]);
  assert.equal(state.catalog[0].photoId, undefined);
  assert.equal(upgrade(migrated), migrated);
});

test("upgrading the planning model preserves cash flow and raw purchasing totals", () => {
  const state = upgrade(deepClone(defaults));
  const result = calculate(state);
  assert.equal(result.monthlyProfit, calculate(defaults).monthlyProfit);
  assert.ok(
    Math.abs(
      result.procurementRows.reduce((a, x) => a + x.monthlyCost, 0) -
        result.monthlyIngredientCost,
    ) < 1e-6,
  );
  assert.deepEqual(result.plan.errors, []);
  assert.equal(upgrade(state), state);
});

test("nested recipes and add-ons exclude archived meals from sales and stock", () => {
  const state = upgrade(deepClone(defaults));
  state.customersPerDay = 100;
  state.catalog = [
    {
      id: "milk",
      name: "Milk",
      type: "Stock",
      size: 1000,
      yield: 100,
      unit: "ml",
      price: 2,
    },
    {
      id: "cream",
      name: "Cream",
      type: "Recipe",
      size: 100,
      yield: 80,
      unit: "ml",
      lines: [{ ref: "milk", qty: 100 }],
    },
    {
      id: "base",
      name: "Base",
      type: "Recipe",
      size: 100,
      yield: 100,
      unit: "ml",
      lines: [
        { ref: "cream", qty: 40 },
        { ref: "milk", qty: 60 },
      ],
    },
    {
      id: "shake",
      name: "Shake",
      type: "Product",
      mode: "Primary",
      active: true,
      rate: 50,
      price: 5,
      lines: [{ ref: "base", qty: 100 }],
    },
    {
      id: "deal",
      name: "Pair",
      type: "Meal",
      mode: "Primary",
      active: true,
      rate: 50,
      price: 8,
      lines: [{ ref: "shake", qty: 2 }],
    },
    {
      id: "extra",
      name: "Extra",
      type: "Product",
      mode: "Add-on",
      parent: "shake",
      active: true,
      rate: 20,
      price: 1,
      lines: [{ ref: "milk", qty: 50 }],
    },
  ];
  state.catalog.find(x=>x.id==="shake").rate=100;
  const r = calculate(state);
  const migrated = upgrade(state);
  assert.equal(migrated.archivedMeals.length, 1);
  assert.ok(!migrated.catalog.some(x => x.type === "Meal"));
  assert.equal(r.dailyGrossRevenue, 520);
  assert.equal(r.procurementRows.length, 1);
  assert.ok(Math.abs(r.procurementRows[0].dailyQty - 12000) < 1e-8);
  assert.ok(Math.abs(r.dailyIngredientCost - 24) < 1e-7);
  state.catalog[0].price = 4;
  assert.ok(Math.abs(calculate(state).dailyIngredientCost - 48) < 1e-7);
});

test("legacy daily sales become customer percentages and scale with traffic", () => {
  const s = upgrade(deepClone(defaults));
  s.catalog.push({
    type: "Product",
    id: "coffee",
    name: "Coffee",
    price: 4,
    mode: "Daily",
    rate: 10,
    active: true,
    lines: [],
  });
  const migrated=upgrade(s);
  assert.ok(Math.abs(migrated.catalog.at(-1).rate - 1000/s.customersPerDay)<1e-8);
  s.catalog=migrated.catalog;
  const target = calculate(s).requiredCustomersDay;
  s.customersPerDay = target;
  assert.ok(calculate(s).monthlyProfit >= s.targetProfit);
  s.customersPerDay--;
  assert.ok(calculate(s).monthlyProfit < s.targetProfit);
  s.customersPerDay = 0;
  assert.equal(calculate(s).dailyGrossRevenue, 0);
});

test("triple uses one bun and independent portions of each filling", () => {
  const state = upgrade(deepClone(defaults));
  const triple = state.catalog.find(x => x.id === "triple");
  assert.deepEqual(triple.lines.map(l => l.qty), [3, 1, 3, 3, 3]);
  const costs = () => calculate(state).plan.rows.find(x => x.id === "triple");
  assert.deepEqual(costs().components.map(c => c.qty), [300, 1, 24, 45, 60]);
  const before = costs().cost;
  state.catalog.find(x => x.id === "single").lines[1].qty = 5;
  assert.equal(costs().cost, before);
  triple.lines[2].qty = 2;
  assert.equal(costs().components[2].qty, 16);
  assert.equal(costs().components[1].qty, 1);
});

test("old variant multipliers convert once and preserve individually entered amounts", () => {
  const state = upgrade(deepClone(defaults));
  const triple = state.catalog.find(x => x.id === "triple");
  triple.factor = 3;
  triple.lines = [
    {ref:"patty", qty:1, portions:true, scale:"Multiply"},
    {ref:"part-bun", qty:1, scale:"Fixed"},
    {ref:"burger", qty:12, scale:"Custom"},
  ];
  const converted = upgrade(state);
  assert.equal(upgrade(converted), converted);
  const row = calculate(converted).plan.rows.find(x => x.id === "triple");
  assert.deepEqual(row.components.map(c => c.qty), [300,1,12]);
  assert.ok(!("factor" in row));
});

test("each item's percentage applies to all customers regardless of the other rates", () => {
  const state = upgrade(deepClone(defaults));
  const items = state.catalog.filter(x => x.type === "Product");
  state.customersPerDay = 150;
  items.forEach(x => x.rate = 0);
  items[0].rate = 20;
  const units = () => calculate(state).plan.products.map(x => x.daily);
  assert.equal(units()[0], 30);
  items[1].rate = 100;
  assert.deepEqual(units().slice(0, 2), [30, 150]);
  items[1].active = false;
  assert.deepEqual(units().slice(0, 2), [30, 0]);
  state.customersPerDay = 300;
  assert.equal(units()[0], 60);
});

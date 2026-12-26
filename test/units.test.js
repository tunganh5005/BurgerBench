import test from "node:test";
import assert from "node:assert/strict";
import { convertWeight, displayUnit, formatQuantity } from "../src/units.js";
import { calculate, defaults, deepClone } from "../src/model.js";
import { upgrade } from "../src/catalog.js";

test("weights switch at exactly one kilogram, without rounding away gram amounts", () => {
  assert.equal(formatQuantity(0, "g"), "0 g");
  assert.equal(formatQuantity(999.99, "g"), "999.99 g");
  assert.equal(formatQuantity(1000, "g"), "1 kg");
  assert.equal(formatQuantity(1001, "g"), "1.001 kg");
  assert.equal(formatQuantity(1250, "g"), "1.25 kg");
  assert.equal(formatQuantity(1250.25, "g"), "1.25025 kg");
  assert.equal(formatQuantity(0.125, "kg"), "125 g");
  assert.equal(formatQuantity(14.73, "kg"), "14.73 kg");
});

test("unit switching is reversible and leaves volume and counts alone", () => {
  for (const grams of [0, 0.5, 15, 999, 1000, 1001, 1210.75, 20000]) {
    const kg = convertWeight(grams, "g", "kg");
    assert.equal(convertWeight(kg, "kg", "g"), grams);
  }
  for (const unit of ["ml", "each", "portions", "%"]) {
    assert.equal(displayUnit(2000, unit), unit);
    assert.equal(convertWeight(2000, unit, "kg"), 2000);
  }
});

test("kg entry retains recipe yields, expense rates, product costs and pack counts", () => {
  const state = upgrade(deepClone(defaults));
  const before = calculate(state);
  const ingredient = state.catalog.find((x) => x.name === "Lean beef mince");
  const recipe = state.catalog.find((x) => x.id === "patty");
  ingredient.size = convertWeight(1, "kg", "g");
  recipe.size = convertWeight(20, "kg", "g");
  recipe.portion = convertWeight(0.1, "kg", "g");
  const after = calculate(state);
  assert.deepEqual(after.plan.errors, []);
  assert.deepEqual(after.plan.products, before.plan.products);
  assert.deepEqual(after.procurementRows, before.procurementRows);
  assert.equal(after.monthlyProfit, before.monthlyProfit);
  const beef = after.procurementRows.find((x) => x.name === ingredient.name);
  assert.equal(formatQuantity(beef.dailyQty, beef.unit), "14.73 kg");
  assert.equal(beef.monthlyPackages, 320);
});

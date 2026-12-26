import assert from "node:assert/strict";
import test from "node:test";
import { mergeStates } from "../server/merge.js";

test("merge matches products and ingredients across reordered lists", () => {
  const burger = {
    id: "burger",
    name: "Burger",
    price: 8,
    parts: [
      { ref: "bun", qty: 1 },
      { ref: "patty", qty: 1 },
    ],
  };
  const fries = { id: "fries", price: 3 };
  const base = { catalog: [burger, fries] };
  const incoming = structuredClone(base);
  incoming.catalog[0].parts[1].qty = 3;
  const target = {
    catalog: [fries, { ...burger, price: 12, parts: [...burger.parts].reverse() }],
  };
  const { state, changes } = mergeStates(base, incoming, target);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].conflict, false);
  assert.deepEqual(state.catalog[1].parts, [
    { ref: "patty", qty: 3 },
    { ref: "bun", qty: 1 },
  ]);
  assert.equal(state.catalog[1].price, 12);
  assert.equal(target.catalog[1].parts[0].qty, 1);
});

test("deleting an item edited in the destination requires a choice", () => {
  const base = { catalog: [{ id: "fries", price: 3 }] };
  const incoming = { catalog: [] };
  const target = { catalog: [{ id: "fries", price: 4 }] };
  const preview = mergeStates(base, incoming, target);
  assert.equal(preview.changes[0].choice, null);
  assert.deepEqual(preview.state, target);
  const merged = mergeStates(base, incoming, target, { 0: "source" });
  assert.deepEqual(merged.state, incoming);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, customersForTarget, deepClone, defaults } from '../src/model.js';

const near = (actual, expected, tolerance, label) => assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: expected ${expected} ± ${tolerance}, received ${actual}`);

test('default recipe and weighted order match the planning brief', () => {
  const result = calculate(defaults);
  near(result.pattyCost, 0.78, 0.01, 'patty cost');
  near(result.avgPatties, 2.455, 0.001, 'average patties');
  near(result.avgBurgerRevenue, 7.91, 0.001, 'average burger revenue');
  near(result.avgTransaction, 8.76, 0.001, 'average transaction value');
  near(result.variableCostCustomer, 3.45, 0.01, 'average variable cost');
  near(result.contributionCustomer, 4.51, 0.01, 'contribution per customer');
  assert.equal(result.breakEvenCustomersDay, 35);
  assert.equal(result.requiredCustomersDay, 137);
});

test('default burger assembly costs match expected progression', () => {
  const costs = calculate(defaults).menu.map(x => x.cost);
  [1.47, 2.53, 3.59, 4.64, 5.70].forEach((expected, i) => near(costs[i], expected, 0.015, `burger ${i + 1}`));
});

test('five- and six-day scenarios stay near supplied validation results', () => {
  const five = calculate(defaults);
  near(five.monthlyProfit, 11295, 15, '150 customers, 5 days');
  const sixState = deepClone(defaults);
  sixState.customersPerDay = 200;
  sixState.schedule.daysPerWeek = 6;
  const six = calculate(sixState);
  near(six.monthlyProfit, 19918, 25, '200 customers, 6 days');
});

test('target table rounds required daily customers upward', () => {
  assert.equal(customersForTarget(defaults, 0, 5), 35);
  assert.equal(customersForTarget(defaults, 5000, 5), 86);
  assert.equal(customersForTarget(defaults, 10000, 5), 137);
  assert.equal(customersForTarget(defaults, 20000, 6), 201);
});

test('zero trading time and negative contribution are handled safely', () => {
  const closed = deepClone(defaults);
  closed.schedule.sessions.forEach(x => { x.enabled = false; });
  const closedResult = calculate(closed);
  assert.equal(closedResult.dailyHours, 0);
  assert.equal(closedResult.validation.tradingHours, false);
  const loss = deepClone(defaults);
  loss.menu.forEach(x => { x.price = 0; });
  loss.sides.fries.attachmentPct = 0;
  loss.sides.drink.attachmentPct = 0;
  const lossResult = calculate(loss);
  assert.equal(lossResult.achievable, false);
  assert.equal(lossResult.requiredCustomersDay, null);
  assert.ok(Number.isFinite(lossResult.monthlyProfit));
});

test('package weights drive effective ingredient pricing', () => {
  const state = deepClone(defaults);
  const beef = state.patty.ingredients.find(x => x.id === 'beef');
  beef.packagePrice = 20;
  beef.packageWeightKg = 2;
  const result = calculate(state);
  assert.equal(result.pattyIngredients.find(x => x.id === 'beef').priceKg, 10);
  near(result.pattyCost, 0.66021, 0.00001, 'recalculated patty cost');
});

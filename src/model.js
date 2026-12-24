export const deepClone = (value) => JSON.parse(JSON.stringify(value));
export const defaults = {
  customersPerDay: 150, targetProfit: 10000,
  menu: [
    { id: 'single', active: true, name: 'Single Burger', patties: 1, price: 5, sharePct: 15 },
    { id: 'double', active: true, name: 'Double Burger', patties: 2, price: 7, sharePct: 37.5 },
    { id: 'triple', active: true, name: 'Triple Burger', patties: 3, price: 9, sharePct: 37.5 },
    { id: 'quadra', active: true, name: 'Quadra Burger', patties: 4, price: 11, sharePct: 7 },
    { id: 'penta', active: true, name: 'Penta Burger', patties: 5, price: 13, sharePct: 3 }
  ],
  patty: { weightG: 100, batchKg: 20, ingredients: [
    { id: 'beef', name: 'Lean beef mince', pct: 40, packagePrice: 12.99, packageWeightKg: 1 },
    { id: 'fat', name: 'Raw beef fat', pct: 12, packagePrice: 3.83, packageWeightKg: 1 },
    { id: 'tvp', name: 'Dry TVP mince', pct: 10, packagePrice: 12.2, packageWeightKg: 1 },
    { id: 'stock', name: 'Prepared beef stock', pct: 25, packagePrice: 0.77, packageWeightKg: 1 },
    { id: 'onion', name: 'Onion', pct: 7, packagePrice: 2.5, packageWeightKg: 1 },
    { id: 'panko', name: 'Panko', pct: 3, packagePrice: 6.8, packageWeightKg: 1 },
    { id: 'egg', name: 'Egg', pct: 3, packagePrice: 11.7, packageWeightKg: 1 }
  ]},
  sauces: {
    burger: { name: 'Burger sauce', batchKg: 5, yieldPct: 100, servingG: 15, ingredients: [
      { id: 'mayo', name: 'Mayonnaise', pct: 70, priceKg: 6.29 }, { id: 'tomato', name: 'Tomato sauce', pct: 25, priceKg: 2.5 }, { id: 'mustard', name: 'American mustard', pct: 5, priceKg: 10.77 }
    ]},
    cheese: { name: 'Cheese sauce', batchKg: 5, yieldPct: 100, servingG: 20, ingredients: [
      { id: 'cheddar', name: 'Cheddar cheese', pct: 50, priceKg: 9.3 }, { id: 'milk', name: 'Full cream milk', pct: 48, priceKg: 1.65 }, { id: 'cornflour', name: 'Cornflour', pct: 2, priceKg: 10 }
    ]}
  },
  assembly: [
    { id: 'bun', name: 'Bun', quantity: 1, unit: 'unit', price: 0.415, basis: 'unit', scaling: 'fixed', custom: {} },
    { id: 'pickles', name: 'Pickles', quantity: 8, unit: 'g', price: 10, basis: 'kg', scaling: 'perPatty', custom: {} },
    { id: 'burgerSauce', name: 'Burger sauce', quantity: 15, unit: 'g', price: 5.57, basis: 'linkedBurgerSauce', scaling: 'perPatty', custom: {} },
    { id: 'cheeseSauce', name: 'Cheese sauce', quantity: 20, unit: 'g', price: 5.64, basis: 'linkedCheeseSauce', scaling: 'perPatty', custom: {} }
  ],
  sides: { fries: { attachmentPct: 25, small: { price: 2, cost: 0.5, sharePct: 50 }, large: { price: 3, cost: 0.74, sharePct: 50 } }, drink: { attachmentPct: 15, price: 1.5, cost: 0.25 } },
  schedule: { daysPerWeek: 5, weeksPerYear: 52, lunchSharePct: 45, sessions: [
    { id: 'lunch', name: 'Lunch', enabled: true, open: '11:00', close: '14:00' }, { id: 'dinner', name: 'Dinner', enabled: true, open: '17:30', close: '21:00' }
  ]},
  expenses: [
    { id: 'rent', active: true, name: 'Rent', amount: 2500, basis: 'monthly', gstClaimable: false },
    { id: 'overhead', active: true, name: 'General operating overhead', amount: 40, basis: 'tradingDay', gstClaimable: false },
    { id: 'variable', active: true, name: 'Other variable expenses', amount: 0.25, basis: 'customer', gstClaimable: false },
    { id: 'employees', active: true, name: 'Employee expenses', amount: 0, basis: 'monthly', gstClaimable: false }
  ],
  gst: { enabled: true, ratePct: 10 }, owners: [{ id: 'owner1', name: 'Owner', sharePct: 100 }]
};

const n = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
const pct = (v) => n(v) / 100;
const safeDiv = (a, b) => b ? a / b : 0;
export const uid = (prefix = 'id') => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const hasNegativeNumber = value => {
  if (typeof value === 'number') return value < 0;
  if (Array.isArray(value)) return value.some(hasNegativeNumber);
  if (value && typeof value === 'object') return Object.values(value).some(hasNegativeNumber);
  return false;
};
export function hoursBetween(open, close) {
  const [oh, om] = String(open).split(':').map(Number); const [ch, cm] = String(close).split(':').map(Number);
  if (![oh, om, ch, cm].every(Number.isFinite)) return 0;
  return Math.max(0, ((ch * 60 + cm) - (oh * 60 + om)) / 60);
}

export function calculate(s = defaults) {
  const activeMenu = s.menu.filter(x => x.active); const shareTotal = activeMenu.reduce((a, x) => a + n(x.sharePct), 0); const menuWeight = shareTotal || 100;
  const gstRate = s.gst.enabled ? pct(s.gst.ratePct) : 0; const gstDivisor = 1 + gstRate; const customers = Math.max(0, n(s.customersPerDay));
  const sessions = s.schedule.sessions.map(x => ({ ...x, hours: x.enabled ? hoursBetween(x.open, x.close) : 0 }));
  const dailyHours = sessions.reduce((a, x) => a + x.hours, 0); const annualDays = Math.max(0, n(s.schedule.daysPerWeek) * n(s.schedule.weeksPerYear)); const monthlyDays = annualDays / 12;
  const weeklyCustomers = customers * n(s.schedule.daysPerWeek); const monthlyCustomers = customers * monthlyDays; const annualCustomers = customers * annualDays;
  const pattyIngredients = s.patty.ingredients.map(x => { const priceKg = safeDiv(n(x.packagePrice), n(x.packageWeightKg)); const weightG = n(s.patty.weightG) * pct(x.pct); const cost = weightG / 1000 * priceKg; return { ...x, priceKg, weightG, cost }; });
  const pattyCost = pattyIngredients.reduce((a, x) => a + x.cost, 0); const pattyCostKg = safeDiv(pattyCost, n(s.patty.weightG) / 1000); const pattyPctTotal = s.patty.ingredients.reduce((a, x) => a + n(x.pct), 0);
  const pureBeefPrice = s.patty.ingredients.find(x => x.id === 'beef')?.packagePrice || 0; const pureBeefPattyCost = n(s.patty.weightG) / 1000 * n(pureBeefPrice);
  const sauces = Object.fromEntries(Object.entries(s.sauces).map(([key, sauce]) => { const rawCostKg = sauce.ingredients.reduce((a, x) => a + pct(x.pct) * n(x.priceKg), 0); const costKg = safeDiv(rawCostKg, pct(sauce.yieldPct)); return [key, { ...sauce, pctTotal: sauce.ingredients.reduce((a, x) => a + n(x.pct), 0), rawCostKg, costKg, batchCost: n(sauce.batchKg) * costKg, servingCost: n(sauce.servingG) / 1000 * costKg }]; }));
  const assemblyUnitCost = item => { let price = n(item.price); if (item.basis === 'linkedBurgerSauce') price = sauces.burger.costKg; if (item.basis === 'linkedCheeseSauce') price = sauces.cheese.costKg; return item.unit === 'g' ? n(item.quantity) / 1000 * price : n(item.quantity) * price; };
  const menu = activeMenu.map(item => { const components = [{ id: 'patty', name: 'Patty', cost: pattyCost * n(item.patties) }]; s.assembly.forEach(c => { const multiplier = c.scaling === 'fixed' ? 1 : c.scaling === 'perPatty' ? n(item.patties) : n(c.custom?.[item.id]); components.push({ id: c.id, name: c.name, cost: assemblyUnitCost(c) * multiplier }); }); const cost = components.reduce((a, x) => a + x.cost, 0); const weight = n(item.sharePct) / menuWeight; return { ...item, weight, cost, components, unitGrossProfit: n(item.price) / gstDivisor - cost }; });
  const avgPatties = menu.reduce((a, x) => a + n(x.patties) * x.weight, 0); const avgBurgerRevenue = menu.reduce((a, x) => a + n(x.price) * x.weight, 0); const avgBurgerCost = menu.reduce((a, x) => a + x.cost * x.weight, 0);
  const friesShareTotal = n(s.sides.fries.small.sharePct) + n(s.sides.fries.large.sharePct); const sw = safeDiv(n(s.sides.fries.small.sharePct), friesShareTotal); const lw = safeDiv(n(s.sides.fries.large.sharePct), friesShareTotal);
  const avgFriesPrice = n(s.sides.fries.small.price) * sw + n(s.sides.fries.large.price) * lw; const avgFriesCost = n(s.sides.fries.small.cost) * sw + n(s.sides.fries.large.cost) * lw;
  const friesRevenueCustomer = pct(s.sides.fries.attachmentPct) * avgFriesPrice; const friesCostCustomer = pct(s.sides.fries.attachmentPct) * avgFriesCost; const drinkRevenueCustomer = pct(s.sides.drink.attachmentPct) * n(s.sides.drink.price); const drinkCostCustomer = pct(s.sides.drink.attachmentPct) * n(s.sides.drink.cost);
  const avgTransaction = avgBurgerRevenue + friesRevenueCustomer + drinkRevenueCustomer; const gstExclusiveTransaction = avgTransaction / gstDivisor; const ingredientCostCustomer = avgBurgerCost + friesCostCustomer + drinkCostCustomer; const monthlyRevenueGross = avgTransaction * monthlyCustomers;
  const expenseRows = s.expenses.filter(x => x.active).map(item => { const entered = n(item.amount); const effective = item.gstClaimable && gstRate ? entered / gstDivisor : entered; const creditRate = item.gstClaimable && gstRate ? entered - effective : 0; let monthly = 0; if (item.basis === 'monthly') monthly = effective; if (item.basis === 'weekly') monthly = effective * n(s.schedule.weeksPerYear) / 12; if (item.basis === 'annual') monthly = effective / 12; if (item.basis === 'tradingDay') monthly = effective * monthlyDays; if (item.basis === 'tradingHour') monthly = effective * dailyHours * monthlyDays; if (item.basis === 'customer') monthly = effective * monthlyCustomers; if (item.basis === 'patty') monthly = effective * avgPatties * monthlyCustomers; if (item.basis === 'revenuePct') monthly = pct(effective) * monthlyRevenueGross; const variable = ['customer', 'patty', 'revenuePct'].includes(item.basis); const gstCreditMonthly = item.gstClaimable && gstRate ? monthly * gstRate : 0; return { ...item, effective, monthly, variable, gstCreditMonthly, creditRate }; });
  const monthlyFixedCosts = expenseRows.filter(x => !x.variable).reduce((a, x) => a + x.monthly, 0); const monthlyVariableOperating = expenseRows.filter(x => x.variable).reduce((a, x) => a + x.monthly, 0); const variableOperatingCustomer = safeDiv(monthlyVariableOperating, monthlyCustomers); const variableCostCustomer = ingredientCostCustomer + variableOperatingCustomer; const contributionCustomer = gstExclusiveTransaction - variableCostCustomer; const contributionMarginPct = safeDiv(contributionCustomer, gstExclusiveTransaction) * 100;
  const dailyGrossRevenue = avgTransaction * customers; const monthlyGrossRevenue = dailyGrossRevenue * monthlyDays; const annualGrossRevenue = dailyGrossRevenue * annualDays; const dailyNetRevenue = dailyGrossRevenue / gstDivisor; const monthlyNetRevenue = monthlyGrossRevenue / gstDivisor; const annualNetRevenue = annualGrossRevenue / gstDivisor;
  const dailyIngredientCost = ingredientCostCustomer * customers; const monthlyIngredientCost = dailyIngredientCost * monthlyDays; const annualIngredientCost = dailyIngredientCost * annualDays; const dailyContribution = contributionCustomer * customers; const monthlyContribution = dailyContribution * monthlyDays; const annualContribution = dailyContribution * annualDays; const dailyFixed = safeDiv(monthlyFixedCosts, monthlyDays); const annualFixed = monthlyFixedCosts * 12; const dailyProfit = dailyContribution - dailyFixed; const monthlyProfit = monthlyContribution - monthlyFixedCosts; const annualProfit = annualContribution - annualFixed; const monthlyOperatingExpenses = monthlyFixedCosts + monthlyVariableOperating; const grossProfitMonthly = monthlyNetRevenue - monthlyIngredientCost;
  const foodCostPct = safeDiv(monthlyIngredientCost, monthlyNetRevenue) * 100; const grossMarginPct = safeDiv(grossProfitMonthly, monthlyNetRevenue) * 100; const operatingMarginPct = safeDiv(monthlyProfit, monthlyNetRevenue) * 100;
  const achievable = contributionCustomer > 0 && monthlyDays > 0; const requiredCustomersDay = achievable ? Math.ceil((Math.max(0, n(s.targetProfit)) + monthlyFixedCosts) / (contributionCustomer * monthlyDays)) : null; const breakEvenCustomersDay = achievable ? Math.ceil(monthlyFixedCosts / (contributionCustomer * monthlyDays)) : null; const requiredMonthlyCustomers = requiredCustomersDay == null ? null : requiredCustomersDay * monthlyDays; const requiredDailyPatties = requiredCustomersDay == null ? null : requiredCustomersDay * avgPatties;
  const totalDailyPatties = customers * avgPatties; const pattyMixtureKgDay = totalDailyPatties * n(s.patty.weightG) / 1000; const procurement = [];
  pattyIngredients.forEach(item => procurement.push({ name: item.name, unit: 'kg', dailyQty: totalDailyPatties * item.weightG / 1000, priceUnit: item.priceKg, packageSize: n(item.packageWeightKg) }));
  s.assembly.forEach(item => { let q = item.scaling === 'fixed' ? n(item.quantity) : item.scaling === 'perPatty' ? n(item.quantity) * avgPatties : menu.reduce((a, p) => a + n(item.custom?.[p.id]) * n(item.quantity) * p.weight, 0); const unit = item.unit === 'g' ? 'kg' : 'units'; const dailyQty = item.unit === 'g' ? q * customers / 1000 : q * customers; let priceUnit = n(item.price); if (item.basis === 'linkedBurgerSauce') priceUnit = sauces.burger.costKg; if (item.basis === 'linkedCheeseSauce') priceUnit = sauces.cheese.costKg; procurement.push({ name: item.name, unit, dailyQty, priceUnit, packageSize: 1 });
    const sauceKey = item.basis === 'linkedBurgerSauce' ? 'burger' : item.basis === 'linkedCheeseSauce' ? 'cheese' : null;
    if (sauceKey && item.unit === 'g') { const sauce = s.sauces[sauceKey]; const rawDailyKg = safeDiv(dailyQty, pct(sauce.yieldPct)); sauce.ingredients.forEach(ingredient => procurement.push({ name: `${sauce.name} — ${ingredient.name}`, unit: 'kg', dailyQty: rawDailyKg * pct(ingredient.pct), priceUnit: n(ingredient.priceKg), packageSize: 1 })); }
  });
  procurement.push({ name: 'Small fries portions', unit: 'units', dailyQty: customers * pct(s.sides.fries.attachmentPct) * sw, priceUnit: n(s.sides.fries.small.cost), packageSize: 1 }, { name: 'Large fries portions', unit: 'units', dailyQty: customers * pct(s.sides.fries.attachmentPct) * lw, priceUnit: n(s.sides.fries.large.cost), packageSize: 1 }, { name: 'Drinks', unit: 'units', dailyQty: customers * pct(s.sides.drink.attachmentPct), priceUnit: n(s.sides.drink.cost), packageSize: 1 });
  const procurementRows = procurement.map(x => { const weeklyQty = x.dailyQty * n(s.schedule.daysPerWeek); const monthlyQty = x.dailyQty * monthlyDays; return { ...x, weeklyQty, monthlyQty, monthlyCost: monthlyQty * x.priceUnit, monthlyPackages: x.packageSize ? Math.ceil(monthlyQty / x.packageSize) : 0 }; });
  const gstCollectedMonthly = monthlyGrossRevenue - monthlyNetRevenue; const expenseGstCreditsMonthly = expenseRows.reduce((a, x) => a + x.gstCreditMonthly, 0);
  const validation = { menuShare: Math.abs(shareTotal - 100) < .001, pattyPct: Math.abs(pattyPctTotal - 100) < .001, saucePct: Object.fromEntries(Object.entries(sauces).map(([k, v]) => [k, Math.abs(v.pctTotal - 100) < .001])), friesShare: Math.abs(friesShareTotal - 100) < .001, tradingHours: dailyHours > 0, nonNegative: !hasNegativeNumber(s) };
  return { activeMenu, menu, shareTotal, pattyIngredients, pattyPctTotal, pattyCost, pattyCostKg, pureBeefPattyCost, sauces, sessions, dailyHours, annualDays, monthlyDays, weeklyCustomers, monthlyCustomers, annualCustomers, avgPatties, avgBurgerRevenue, avgBurgerCost, avgFriesPrice, avgFriesCost, friesRevenueCustomer, friesCostCustomer, drinkRevenueCustomer, drinkCostCustomer, avgTransaction, gstExclusiveTransaction, ingredientCostCustomer, expenseRows, monthlyFixedCosts, monthlyVariableOperating, monthlyOperatingExpenses, variableOperatingCustomer, variableCostCustomer, contributionCustomer, contributionMarginPct, dailyGrossRevenue, monthlyGrossRevenue, annualGrossRevenue, dailyNetRevenue, monthlyNetRevenue, annualNetRevenue, dailyIngredientCost, monthlyIngredientCost, annualIngredientCost, dailyContribution, monthlyContribution, annualContribution, dailyFixed, annualFixed, dailyProfit, monthlyProfit, annualProfit, grossProfitMonthly, foodCostPct, grossMarginPct, operatingMarginPct, achievable, requiredCustomersDay, requiredMonthlyCustomers, requiredDailyPatties, breakEvenCustomersDay, totalDailyPatties, pattyMixtureKgDay, procurementRows, gstCollectedMonthly, expenseGstCreditsMonthly, netGstLiabilityMonthly: Math.max(0, gstCollectedMonthly - expenseGstCreditsMonthly), validation };
}
export function monthlyProfitAt(state, customers, daysPerWeek = state.schedule.daysPerWeek) { const copy = deepClone(state); copy.customersPerDay = customers; copy.schedule.daysPerWeek = daysPerWeek; return calculate(copy).monthlyProfit; }
export function customersForTarget(state, target, daysPerWeek) { const copy = deepClone(state); copy.targetProfit = target; copy.schedule.daysPerWeek = daysPerWeek; return calculate(copy).requiredCustomersDay; }

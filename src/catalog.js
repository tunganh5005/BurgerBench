import { withProductPhotos } from "./productPhotos.js";

export function upgrade(s) {
  return withProductPhotos(upgradeCatalog(s));
}

function upgradeCatalog(s) {
  if (s.catalog?.some(x => x.type === "Meal")) {
    const meals = s.catalog.filter(x => x.type === "Meal");
    // Preserve retired deals in snapshots without exposing them to planning.
    s = {
      ...s,
      archivedMeals: [...(s.archivedMeals || []), ...meals],
      catalog: s.catalog.filter(x => x.type !== "Meal"),
    };
  }
  // Translate old conditional and fixed forecasts once, at the saved traffic level.
  if (s.catalog?.some(x => x.type === "Product" && ("mode" in x || "parent" in x))) {
    const catalog = s.catalog.map(x => {
      if (x.type !== "Product") return x;
      const {mode, parent, ...product} = x;
      let rate = Number(x.rate) || 0;
      if (mode === "Daily") rate = s.customersPerDay > 0 ? rate * 100 / s.customersPerDay : 0;
      if (mode === "Add-on" && parent) {
        const base = s.catalog.find(p => p.id === parent && p.active && p.mode === "Primary");
        rate *= (base?.rate || 0) / 100;
      }
      return {...product, rate: Math.min(100, Math.max(0, rate))};
    });
    s = {...s, catalog};
  }
  if (s.catalog) {
    if (!s.catalog.some(x => 'factor' in x || x.lines?.some(l => 'scale' in l))) return s;
    const portions = new Map(s.catalog.map(x => [x.id, x.portion]));
    for (const x of s.catalog) {
      for (const line of x.lines || []) {
        const part = s.catalog.find(p => p.id === line.ref);
        if (part?.type === 'Stock' && line.scale === 'Multiply' && line.qty && !portions.get(line.ref)) {
          portions.set(line.ref, line.qty);
        }
      }
    }
    const catalog = s.catalog.map(({factor = 1, ...item}) => {
      if (!item.lines) return portions.get(item.id) ? {...item, portion: portions.get(item.id)} : item;
      const lines = item.lines.map(({scale, ...line}) => {
        const qty = scale === 'Multiply' ? line.qty * factor : line.qty;

        if (scale === 'Multiply' && !line.portions && portions.get(line.ref) === line.qty && line.qty) {
          return {...line, qty: factor, portions: true};
        }
        return {...line, qty};
      });
      return {...item, lines};
    });
    return {...s, catalog};
  }
  const { menu, patty, sauces, assembly, sides, ...business } = s;
  const catalog = [];
  function buy(id, name, price, size = 1, unit = "each") {
    catalog.push({
      id,
      name,
      price,
      size,
      unit,
      type: "Stock",
      yield: 100,
      history: [],
    });
    return id;
  }
  for (const [id, r] of Object.entries({
    patty: { name: "Signature patty", ...patty },
    ...sauces,
  })) {
    const lines = r.ingredients.map((i) => ({
      ref: buy(
        id + "-" + i.id,
        i.name,
        i.packagePrice ?? i.priceKg,
        (i.packageWeightKg ?? 1) * 1000,
        "g",
      ),
      qty: i.pct,
    }));
    catalog.push({
      id,
      name: r.name,
      type: "Recipe",
      unit: "g",
      size: r.batchKg * 1000,
      yield: r.yieldPct ?? 100,
      portion: r.weightG ?? r.servingG,
      ratio: true,
      lines,
    });
  }
  const refs = assembly.map((a) =>
    a.basis === "linkedBurgerSauce"
      ? "burger"
      : a.basis === "linkedCheeseSauce"
        ? "cheese"
        : buy(
            "part-" + a.id,
            a.name,
            a.price,
            a.unit === "g" ? 1000 : 1,
            a.unit === "g" ? "g" : "each",
          ),
  );
  assembly.forEach((a,i) => {
    const stock = catalog.find(x => x.id === refs[i]);
    if (stock.type === 'Stock' && a.scaling === 'perPatty' && a.quantity) stock.portion = a.quantity;
  });
  for (const m of menu) {
    catalog.push({
      id: m.id,
      name: m.name,
      type: "Product",
      category: "Burgers",
      group: "Signature Burger",
      active: m.active,
      price: m.price,
      rate: m.sharePct,
      lines: [
        { ref: "patty", qty: m.patties, portions: true },
        ...assembly.map((a, i) => {
          const ref = refs[i];
          const portion = catalog.find(x => x.id === ref)?.portion;
          const portions = !!portion && a.quantity === portion;
          let qty = portions ? 1 : a.quantity;
          if (a.scaling === "perPatty") qty *= m.patties;
          if (a.scaling === "custom") qty *= a.custom?.[m.id] ?? 0;
          return {ref, qty, portions};
        }),
      ],
    });
  }
  for (const id of ["small", "large", "drink"]) {
    const drink = id === "drink";
    const x = drink ? sides.drink : sides.fries[id];
    const name = drink
      ? "Drink"
      : id === "small"
        ? "Small fries"
        : "Large fries";
    catalog.push({
      id: "side-" + id,
      name,
      type: "Product",
      category: drink ? "Drinks" : "Sides",
      group: drink ? "Drink" : "Fries",
      price: x.price,
      active: true,
      rate: drink
        ? x.attachmentPct
        : (sides.fries.attachmentPct * x.sharePct) / 100,
      lines: [{ ref: buy("portion-" + id, name + " portion", x.cost), qty: 1 }],
    });
  }
  return {
    ...business,
    catalog,
    expenses: business.expenses.map((x) =>
      x.basis === "patty" ? { ...x, basis: "usage:patty" } : x,
    ),
  };
}

export function evaluate(catalog, customers, divisor) {
  const index = new Map(catalog.map((x) => [x.id, x]));
  const cache = new Map(),
    errors = new Set(),
    visiting = new Set();
  function resolve(id) {
    if (cache.has(id)) return cache.get(id);
    const x = index.get(id);
    if (!x || visiting.has(id)) {
      errors.add("Missing or circular component " + (x?.name || id));
      return { cost: 0, usage: new Map() };
    }
    visiting.add(id);
    const usage = new Map();
    const recipe = x.type === "Recipe";
    const output = x.size && x.yield ? (x.size * x.yield) / 100 : 1;
    if (x.size !== undefined && !(x.size * x.yield > 0))
      errors.add(x.name + " needs a positive usable output");
    if (x.ratio && x.lines.some((l) => index.get(l.ref)?.unit !== x.unit))
      errors.add(x.name + " needs matching mix units");
    if (
      x.ratio &&
      Math.abs(x.lines.reduce((a, l) => a + l.qty, 0) - 100) > 0.001
    )
      errors.add(x.name + " mix must total 100%");
    let cost = x.price || 0;
    const components = x.lines?.map((line) => {
      const part = index.get(line.ref);
      const result = resolve(line.ref);
      const qty =
        line.qty *
        (line.portions ? part?.portion || 0 : 1) *
        (x.ratio ? x.size / 100 : 1);
      for (const [key, value] of result.usage)
        usage.set(key, (usage.get(key) || 0) + (value * qty) / output);
      return { name: part?.name, qty, cost: qty * result.cost };
    });
    if (components) cost = components.reduce((a, c) => a + c.cost, 0);
    usage.set(id, 1);
    const result = {
      ...x,
      usage,
      components,
      batchCost: cost,
      cost: cost / output,
      output,
    };
    visiting.delete(id);
    cache.set(id, result);
    return result;
  }
  const rows = catalog.map((x) => resolve(x.id));
  const products = rows.filter((x) => x.type === "Product");
  const demand = new Map();
  let dailyGrossRevenue = 0,
    dailyIngredientCost = 0;
  for (const x of products) {
    x.weight = x.active ? Math.min(100, Math.max(0, Number(x.rate) || 0)) / 100 : 0;
    x.daily = x.weight * customers;
    x.unitGrossProfit = x.price / divisor - x.cost;
    dailyGrossRevenue += x.daily * x.price;
    dailyIngredientCost += x.daily * x.cost;
    for (const [id, q] of x.usage)
      demand.set(id, (demand.get(id) || 0) + q * x.daily);
  }
  for (const x of rows) x.dailyQty = demand.get(x.id) || 0;
  return {
    rows,
    products,
    dailyGrossRevenue,
    dailyIngredientCost,
    errors: [...errors],
  };
}

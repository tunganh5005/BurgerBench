// Prices on the published menu and every checkout calculation are in AUD cents.
export const dollars = (cents) => "$" + (cents / 100).toFixed(2);
export const photoUrl = (id) => "/api/photos/" + encodeURIComponent(id);
const burgers = ["single", "double", "triple", "quadra", "penta"];
const descriptions = {
  "side-small": "A small serve of golden, crispy fries.",
  "side-large": "A generous serve of golden, crispy fries.",
  "side-drink": "Ice-cold cola served over ice.",
};

function initialSettings(product) {
  const count = burgers.indexOf(product.id) + 1;
  const burger = count > 0;
  return {
    description: burger
      ? (count === 1 ? "One beef patty" : count + " beef patties") +
        ", pickles, burger sauce and cheese sauce on a soft bun."
      : (descriptions[product.id] ?? ""),
    allergens: "",
    status: product.active === false ? "hidden" : "available",
    notes: true,
    options: burger
      ? [
          { kind: "remove", name: "Pickles" },
          { kind: "remove", name: "Burger sauce" },
          { kind: "remove", name: "Cheese sauce" },
          { kind: "extra", name: "Extra patty", price: 200, max: 2 },
          { kind: "extra", name: "Extra cheese sauce", price: 50, max: 2 },
        ]
      : [],
  };
}

export function menuDraft(catalog, previous = []) {
  return catalog
    .filter((x) => x.type === "Product")
    .map((product) => ({
      ...(previous.find((x) => x.id === product.id) ||
        initialSettings(product)),
      id: product.id,
      name: product.name,
      category: product.category?.trim() || "Other",
      photoId: product.photoId,
      price: Math.round(product.price * 100),
    }));
}

export function blankLine(item) {
  return {
    id: item.id,
    quantity: 1,
    selections: item.options.map(() => 0),
    note: "",
  };
}

export function lineTotal(item, line) {
  return (
    line.quantity *
    item.options.reduce(
      (sum, option, i) =>
        sum + (option.kind === "extra" ? option.price * line.selections[i] : 0),
      item.price,
    )
  );
}

export function lineDetails(item, line) {
  return item.options.flatMap((option, i) => {
    const qty = line.selections[i];
    if (!qty) return [];
    if (option.kind === "remove") return ["No " + option.name.toLowerCase()];
    return [qty > 1 ? qty + " × " + option.name : option.name];
  });
}

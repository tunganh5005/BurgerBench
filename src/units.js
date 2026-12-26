// Catalog weights are stored in grams. Choose a display unit for each
// amount separately so a kilogram batch can still have a 100 g portion.
export const isWeight = (unit) => unit === "g" || unit === "kg";

export function convertWeight(amount, from, to) {
  if (from === to || !isWeight(from) || !isWeight(to)) return amount;
  // Remove floating point artifacts such as 1.001 kg becoming 1000.9999999999999 g.
  const value = from === "kg" ? amount * 1000 : amount / 1000;
  return Number(value.toPrecision(15));
}

export function displayUnit(amount, unit) {
  if (!isWeight(unit)) return unit;
  return convertWeight(amount, unit, "g") >= 1000 ? "kg" : "g";
}

export function formatQuantity(amount, unit, digits = 2) {
  const shown = displayUnit(amount, unit);
  const value = convertWeight(amount, unit, shown);
  // Keep the same gram-level precision after moving the decimal point.
  const precision = shown === "kg" ? digits + 3 : digits;
  return (
    value.toLocaleString("en-AU", { maximumFractionDigits: precision }) +
    " " +
    shown
  );
}

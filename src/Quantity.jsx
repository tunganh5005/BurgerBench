import React, { useState } from "react";
import Dropdown from "./Dropdown.jsx";
import { convertWeight, displayUnit, isWeight } from "./units.js";

const choices = (units) => units.map((value) => ({ value, label: value }));
const weightOptions = choices(["g", "kg"]);
const unitOptions = choices(["g", "kg", "ml", "each"]);

// Keep the chosen unit and partially typed number stable until blur.
// Only the canonical quantity is sent back to the model.
function useQuantity(amount, base, onChange, label) {
  const [override, setOverride] = useState(null);
  const [draft, setDraft] = useState(null);
  const unit =
    isWeight(base) && override ? override : displayUnit(amount, base);
  const input = (
    <input
      aria-label={label}
      type="number"
      min="0"
      step="any"
      value={draft ?? convertWeight(amount, base, unit)}
      onChange={(event) => {
        const raw = event.target.value;
        setOverride(unit);
        setDraft(raw);
        onChange(convertWeight(Math.max(0, Number(raw)), unit, base));
      }}
      onBlur={() => {
        if (draft !== null) {
          setDraft(null);
          setOverride(null);
        }
      }}
    />
  );
  return { unit, input, setOverride };
}

export function SizeFields({ item, label, patch }) {
  const { unit, input, setOverride } = useQuantity(
    item.size,
    item.unit,
    (size) => patch({ size }),
    label,
  );
  function changeUnit(next) {
    const base = isWeight(next) ? "g" : next;
    if (base !== item.unit && !patch({ unit: base })) return;
    setOverride(next);
  }
  return (
    <>
      <label>
        Unit
        <Dropdown
          label="Unit"
          value={unit}
          options={unitOptions}
          onChange={changeUnit}
        />
      </label>
      <label>
        {label}
        {input}
      </label>
    </>
  );
}

export function PortionField({ item, label, onChange }) {
  const { unit, input, setOverride } = useQuantity(
    item.portion ?? 0,
    item.unit,
    onChange,
    label,
  );
  return (
    <div className="portion-field">
      <label>
        {label}
        {input}
      </label>
      {isWeight(unit) && (
        <Dropdown
          label="Portion unit"
          value={unit}
          options={weightOptions}
          onChange={setOverride}
        />
      )}
    </div>
  );
}

export function ComponentQuantity({ line, part, ratio, edit }) {
  const base = ratio ? "%" : line.portions ? "portions" : part.unit;
  const { unit, input, setOverride } = useQuantity(
    line.qty,
    base,
    (qty) => edit({ qty }),
    `Quantity for ${part.name}`,
  );
  const units = isWeight(part.unit) ? ["g", "kg"] : [part.unit];
  if (part.portion) units.push("portions");

  function changeUnit(next) {
    const portions = next === "portions";
    if (portions !== Boolean(line.portions)) {
      // A portion is a count, never a scaled mass.
      const qty = portions ? line.qty / part.portion : line.qty * part.portion;
      edit({ portions, qty });
    }
    setOverride(next);
  }
  return (
    <>
      <td>{input}</td>
      <td>
        {!ratio && units.length > 1 ? (
          <Dropdown
            label={`Unit for ${part.name}`}
            value={unit}
            options={choices(units)}
            onChange={changeUnit}
          />
        ) : (
          unit
        )}
      </td>
    </>
  );
}

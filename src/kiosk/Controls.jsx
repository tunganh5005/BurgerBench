import React, { useEffect, useRef, useState } from "react";
import { blankLine, dollars, lineTotal, photoUrl } from "./menu.js";

const paths = {
  bag: "M5 7h14l2 14H3L5 7Zm4 2V6a3 3 0 0 1 6 0v3",
  next: "M4 12h16m-7-7 7 7-7 7",
  back: "M20 12H4m7-7-7 7 7 7",
  close: "m6 6 12 12M6 18 18 6",
  reset: "M4 11a8 8 0 1 1 2 7M4 4v7h7",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  check: "m4 13 5 5L20 6",
  bin: "M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6",
  card: "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM2 10h20M6 15h3",
  All: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  Burgers:
    "M3 10a9 7 0 0 1 18 0H3Zm0 4q2-2 4 0t4 0 4 0 6 0M3 17h18q0 4-4 4H7q-4 0-4-4Z",
  Sides:
    "M4 10q8 5 16 0l-2 11H6L4 10Zm2 0L4 5l3-1 2 7M10 11V2h4v9m1 0 2-7 3 1-2 6",
  Drinks: "M4 7h16M6 7l2 14h8l2-14m-6 0 2-5h4M8 12h8",
};
export function Icon({ name, size = 24 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name] || paths.bag} />
    </svg>
  );
}
export function Brand() {
  return (
    <span className="brand">
      <svg
        width="40"
        height="36"
        aria-hidden="true"
        viewBox="0 0 40 36"
        fill="currentColor"
      >
        <rect y="2" width="40" height="9" rx="4.5" />
        <rect x="4" y="14" width="32" height="8" rx="4" />
        <rect y="25" width="40" height="9" rx="4.5" />
      </svg>
      Burger Bench
    </span>
  );
}
export function Modal({ children, label, close, small = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className={small ? "prompt" : "customise"}
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}
export function Counter({ value, label, onChange, min = 1, max = 99 }) {
  return (
    <div className="counter">
      <button
        aria-label={"Decrease " + label}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Icon name="minus" />
      </button>
      <b aria-live="polite">{value}</b>
      <button
        aria-label={"Increase " + label}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Icon name="plus" />
      </button>
    </div>
  );
}
export function Customise({ item, current, save, close }) {
  const [line, setLine] = useState(() => current || blankLine(item));
  const patch = (change) => setLine((old) => ({ ...old, ...change }));
  function select(index, value) {
    const selections = line.selections.map((n, i) =>
      i === index
        ? value
        : item.options[index].kind === "choice" &&
            item.options[i].kind === "choice"
          ? 0
          : n,
    );
    patch({ selections });
  }
  const has = (kind) => item.options.some((x) => x.kind === kind);
  const incomplete =
    has("choice") &&
    !item.options.some((o, i) => o.kind === "choice" && line.selections[i]);
  return (
    <Modal label={item.name} close={close}>
      <button className="close" aria-label="Close product" onClick={close}>
        <Icon name="close" />
      </button>
      <div className="custom-body">
        <div className="detail-photo">
          <img alt="" src={photoUrl(item.photoId)} />
        </div>
        <div className="details">
          <div className="between">
            <h2>{item.name}</h2>
            <b>{dollars(item.price)}</b>
          </div>
          {item.description && <p>{item.description}</p>}
          {item.allergens && (
            <p>
              <b>Allergens</b> · {item.allergens}
            </p>
          )}
          {["choice", "remove", "extra"].map(
            (kind) =>
              has(kind) && (
                <section key={kind}>
                  <h3>
                    {
                      {
                        choice: "Choose one",
                        remove: "Leave it off",
                        extra: "Add extras",
                      }[kind]
                    }
                  </h3>
                  {item.options.map((option, i) => {
                    if (option.kind !== kind) return null;
                    const value = line.selections[i];
                    if (kind === "extra")
                      return (
                        <div className="between option" key={i}>
                          <span>
                            {option.name}
                            <small>+{dollars(option.price)} each</small>
                          </span>
                          <Counter
                            label={option.name}
                            min={0}
                            max={option.max}
                            value={value}
                            onChange={(v) => select(i, v)}
                          />
                        </div>
                      );
                    return (
                      <label key={i} className="option">
                        <input
                          type={kind === "remove" ? "checkbox" : "radio"}
                          name={kind === "choice" ? "choice" : undefined}
                          checked={!!value}
                          onChange={(e) => select(i, Number(e.target.checked))}
                        />
                        {kind === "remove"
                          ? "No " + option.name.toLowerCase()
                          : option.name}
                      </label>
                    );
                  })}
                </section>
              ),
          )}
          {item.notes && (
            <label className="note">
              Kitchen note <small>(optional)</small>
              <input
                placeholder="Add a request"
                value={line.note}
                maxLength={120}
                onChange={(e) => patch({ note: e.target.value })}
              />
            </label>
          )}
        </div>
      </div>
      <div className="dialog-actions">
        <Counter
          label="quantity"
          value={line.quantity}
          onChange={(quantity) => patch({ quantity })}
        />
        <button
          className="primary"
          disabled={incomplete}
          onClick={() => save({ ...line, note: line.note.trim() })}
        >
          {incomplete
            ? "Choose one"
            : (current ? "Update · " : "Add · ") +
              dollars(lineTotal(item, line))}
        </button>
      </div>
    </Modal>
  );
}

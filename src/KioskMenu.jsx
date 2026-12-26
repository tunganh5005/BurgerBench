import React, { useState, useRef, useEffect } from "react";
import Dropdown from "./Dropdown.jsx";
import { menuDraft, photoUrl, dollars } from "./kiosk/menu.js";
import "./kiosk-menu.css";

const availability = [
  { value: "available", label: "Available" },
  { value: "sold", label: "Sold out" },
  { value: "hidden", label: "Hidden" },
];
const kinds = [
  { value: "remove", label: "Removable" },
  { value: "extra", label: "Extra" },
  { value: "choice", label: "Required choice" },
];
function ProductSettings({ product: p, change }) {
  const patch = (values) => change({ ...p, ...values });
  const edit = (index, values) =>
    patch({
      options: p.options.map((o, i) => (i === index ? { ...o, ...values } : o)),
    });
  return (
    <details className="publish-item">
      <summary>
        <img alt="" src={photoUrl(p.photoId)} />
        <span>
          {p.name}
          <small>
            {p.category} ·{" "}
            {availability.find((a) => a.value === p.status)?.label}
          </small>
        </span>
        <b>{dollars(p.price)}</b>
      </summary>
      <div className="publish-fields">
        <div className="between-controls">
          <Dropdown
            label={"Availability of " + p.name}
            options={availability}
            value={p.status}
            onChange={(status) => patch({ status })}
          />
          <label>
            <input
              type="checkbox"
              checked={p.notes}
              onChange={(e) => patch({ notes: e.target.checked })}
            />
            Allow kitchen notes
          </label>
        </div>
        <label>
          Customer description
          <input
            maxLength={300}
            value={p.description}
            onChange={(e) => patch({ description: e.target.value })}
          />
        </label>
        <label>
          Verified allergen information
          <input
            maxLength={300}
            value={p.allergens}
            onChange={(e) => patch({ allergens: e.target.value })}
          />
        </label>
        <b>Customisation</b>
        {p.options.map((o, i) => (
          <div key={i} className="publish-option">
            <Dropdown
              label="Option type"
              value={o.kind}
              options={kinds}
              onChange={(kind) =>
                edit(i, { kind, price: o.price ?? 0, max: o.max ?? 1 })
              }
            />
            <input
              aria-label="Option name"
              maxLength={70}
              value={o.name}
              placeholder="Name"
              onChange={(e) => edit(i, { name: e.target.value })}
            />
            {o.kind === "extra" && (
              <>
                <label>
                  Price $
                  <input
                    type="number"
                    min="0"
                    max="1000"
                    step=".01"
                    value={o.inputPrice ?? o.price / 100}
                    onChange={(e) =>
                      edit(i, {
                        inputPrice: e.target.value,
                        price: Math.round(Number(e.target.value) * 100),
                      })
                    }
                  />
                </label>
                <label>
                  Max
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={o.max}
                    onChange={(e) => edit(i, { max: Number(e.target.value) })}
                  />
                </label>
              </>
            )}
            <button
              className="record-close"
              aria-label={"Delete option " + o.name}
              onClick={() =>
                patch({ options: p.options.filter((_, j) => j !== i) })
              }
            >
              ×
            </button>
          </div>
        ))}
        {p.options.some((o) => o.kind === "choice") && (
          <small>Customers must pick one of the required choices.</small>
        )}
        <button
          className="button ghost"
          onClick={() =>
            patch({ options: [...p.options, { name: "", kind: "remove" }] })
          }
        >
          + Add option
        </button>
      </div>
    </details>
  );
}
export default function KioskMenu({ catalog, scenarioId, api }) {
  const dialog = useRef(null);
  const [draft, setDraft] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [published, setPublished] = useState(false);
  useEffect(() => {
    if (!published) return;
    const timer = setTimeout(() => setPublished(false), 4000);
    return () => clearTimeout(timer);
  }, [published]);
  async function open() {
    setError("");
    setPending(true);
    setDraft(null);
    dialog.current.showModal();
    try {
      const { products, version } = await api("/api/business/menu");
      setDraft({
        version,
        products: menuDraft(catalog, products),
        missing: products
          .filter((p) => !catalog.some((x) => x.id === p.id))
          .map((p) => p.name),
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }
  async function publish() {
    setPending(true);
    setError("");
    try {
      await api("/api/business/menu", {
        method: "PUT",
        body: JSON.stringify({
          products: draft.products,
          version: draft.version,
          scenarioId,
        }),
      });
      dialog.current.close();
      setPublished(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <button className="button ghost" onClick={open} disabled={pending}>
        {published ? "Menu published ✓" : "Kiosk menu"}
      </button>
      <dialog
        ref={dialog}
        className="record-editor studio publisher"
        aria-label="Kiosk menu"
        onCancel={(e) => {
          if (pending) e.preventDefault();
        }}
      >
        <header>
          <div>
            <small>Takeaway · Simulated payments</small>
            <h2>Kiosk menu</h2>
          </div>
          <button
            className="record-close"
            disabled={pending}
            aria-label="Close"
            onClick={() => dialog.current.close()}
          >
            ×
          </button>
        </header>
        <div className="record-body" inert={pending}>
          <p>
            {scenarioId
              ? "The active scenario supplies products, photos and prices. Publishing updates the kiosk settings below."
              : "Publishing replaces the kiosk menu with these products, photos and selling prices from your working model."}{" "}
            Open a product to edit its kiosk settings.
          </p>
          <a href="/customer/order" target="_blank" rel="noreferrer">
            Open current kiosk ↗
          </a>
          {!!draft?.missing.length && (
            <p role="alert">
              Publishing will remove {draft.missing.join(", ")}.
            </p>
          )}
          {draft?.products.map((product, i) => (
            <ProductSettings
              key={product.id}
              product={product}
              change={(next) =>
                setDraft({
                  ...draft,
                  products: draft.products.map((p, j) => (i === j ? next : p)),
                })
              }
            />
          ))}
        </div>
        <div className="record-actions">
          {error && (
            <small role="alert" className="photo-error">
              {error}
            </small>
          )}
          <button
            className="button ghost"
            disabled={pending}
            onClick={() => dialog.current.close()}
          >
            Cancel
          </button>
          <button
            className="button"
            onClick={publish}
            disabled={pending || !draft}
          >
            {pending ? "Please wait…" : "Publish menu"}
          </button>
        </div>
      </dialog>
    </>
  );
}

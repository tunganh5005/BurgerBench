import React, { useEffect, useRef, useState } from "react";
import { Brand, Counter, Customise, Icon, Modal } from "./Controls.jsx";
import { dollars, photoUrl, lineDetails, lineTotal } from "./menu.js";
import "./kiosk.css";

async function request(path, body) {
  const response = await fetch("/api/customer/" + path, {
    signal: AbortSignal.timeout(12000),
    ...(body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok)
    throw Object.assign(new Error("Unable to complete request"), {
      status: response.status,
    });
  return response.json();
}
function Welcome({ products, start }) {
  const [slide, setSlide] = useState(0);
  const featured = ["double", "triple", "single"]
    .map((id) => products.find((x) => x.id === id))
    .filter(Boolean);
  const photos = featured.length ? featured : products.slice(0, 3);
  useEffect(() => {
    if (
      photos.length < 2 ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const clock = setInterval(() => setSlide((n) => n + 1), 5500);
    return () => clearInterval(clock);
  }, [photos.length]);
  return (
    <button className="welcome" onClick={start} aria-label="Start order">
      <span className="welcome-top">
        <Brand />
        <span className="takeaway">
          <Icon name="bag" />
          Takeaway only
        </span>
      </span>
      <span className="hero">
        <span className="pitch">
          <span className="headline">
            Big flavour.
            <br />
            <em>Made fresh.</em>
          </span>
          <span className="primary start">
            Start order <Icon name="next" size={32} />
          </span>
        </span>
        <span className="feature">
          {photos.map((p, i) => (
            <img
              key={p.id}
              className={slide % photos.length === i ? "show" : ""}
              alt=""
              src={photoUrl(p.photoId)}
            />
          ))}
          <svg className="seal" aria-hidden="true" viewBox="0 0 130 130">
            <defs>
              <path
                id="ring"
                d="M65 65m-46 0a46 46 0 1 1 92 0a46 46 0 1 1-92 0"
              />
            </defs>
            <circle cx="65" cy="65" r="64" fill="currentColor" />
            <circle cx="65" cy="65" r="58" fill="none" stroke="white" />
            <text
              fill="white"
              fontSize="12.5"
              fontWeight="800"
              letterSpacing="2.2"
            >
              <textPath href="#ring" textLength="288">
                MADE TO ORDER ✦ MADE TO ORDER ✦{" "}
              </textPath>
            </text>
            <g
              transform="translate(32 32) scale(2.75)"
              stroke="white"
              strokeWidth="1.55"
              strokeLinecap="round"
              fill="none"
            >
              <path d="M5 11v1m6-3v2m6-3v2m-11 5q5 6 12-1" />
            </g>
          </svg>
        </span>
      </span>
      <span className="checks" />
    </button>
  );
}

function Menu({ products, pick }) {
  const [category, setCategory] = useState("");
  const list = useRef(null);
  const categories = [...new Set(products.map((x) => x.category))];
  return (
    <>
      <div className="menu-intro">
        <h1>What are you craving?</h1>
        <nav aria-label="Menu categories">
          {["", ...categories].map((c) => (
            <button
              key={c}
              aria-pressed={category === c}
              onClick={() => {
                setCategory(c);
                list.current.scrollTop = 0;
              }}
            >
              <Icon name={c || "All"} />
              {c || "All"}
            </button>
          ))}
        </nav>
      </div>
      <div className="scroll" ref={list}>
        {categories
          .filter((c) => !category || c === category)
          .map((c) => (
            <section className="group" key={c}>
              <h2>{c}</h2>
              <div className="grid">
                {products
                  .filter((x) => x.category === c)
                  .map((item) => (
                    <button
                      className="dish"
                      key={item.id}
                      disabled={item.status === "sold"}
                      onClick={() => pick(item)}
                    >
                      <span className="picture">
                        <img src={photoUrl(item.photoId)} alt="" />
                        {item.status === "sold" && <b>Sold out</b>}
                      </span>
                      <span className="dish-body">
                        <strong>{item.name}</strong>
                        <span className="description">{item.description}</span>
                        <span className="between">
                          <b>{dollars(item.price)}</b>
                          <span className="circle">
                            <Icon name="plus" size={28} />
                          </span>
                        </span>
                      </span>
                    </button>
                  ))}
              </div>
            </section>
          ))}
      </div>
    </>
  );
}

function Review({ rows, products, pick, update, back, message }) {
  const has = (id) => rows.some((r) => r.item.id === id);
  const drinks = rows.some((r) => r.item.category === "Drinks");
  const sides = rows.some((r) => r.item.category === "Sides");
  const burgers = rows.some((r) => r.item.category === "Burgers");
  const suggestions = products.filter(
    (p) =>
      p.status === "available" &&
      ((burgers && !sides && p.id === "side-small") ||
        (burgers && !drinks && p.id === "side-drink") ||
        (has("side-small") && !has("side-large") && p.id === "side-large")),
  );
  return (
    <div className="scroll review">
      <div className="review-inner">
        <button className="link" onClick={back}>
          <Icon name="back" />
          Back to menu
        </button>
        <h1>Your order</h1>
        {message && <p role="alert">{message}</p>}
        {rows.map(({ line, item, amount }, i) => (
          <article key={i} className="row">
            <img src={photoUrl(item.photoId)} alt="" />
            <div>
              <div className="item-info">
                <div className="between">
                  <h3>{item.name}</h3>
                  <b>{dollars(amount)}</b>
                </div>
                {lineDetails(item, line).map((s, index) => (
                  <small key={index}>{s}</small>
                ))}
                {line.note && <small>{line.note}</small>}
              </div>
              <div className="edit-line">
                <Counter
                  label={item.name}
                  value={line.quantity}
                  onChange={(quantity) => update(i, { ...line, quantity })}
                />
                <button className="link" onClick={() => pick(item, i)}>
                  Edit
                </button>
                <button
                  className="remove"
                  aria-label={"Remove " + item.name}
                  onClick={() => update(i, null)}
                >
                  <Icon name="bin" />
                </button>
              </div>
            </div>
          </article>
        ))}
        {!rows.length && <p>Your bag is empty.</p>}
        <button className="link" onClick={back}>
          <Icon name="plus" />
          Add more items
        </button>
        {!!suggestions.length && (
          <section>
            <h2>Fancy anything else?</h2>
            {suggestions.map((p) => {
              const upgrade =
                p.id === "side-large"
                  ? rows.findIndex((r) => r.item.id === "side-small")
                  : -1;
              return (
                <button
                  className="suggestion"
                  key={p.id}
                  onClick={() => pick(p, upgrade)}
                >
                  <img src={photoUrl(p.photoId)} alt="" />
                  <span>
                    {upgrade < 0 ? p.name : "Upgrade to large fries"}
                    <small>{dollars(p.price)} each</small>
                  </span>
                  <span className="circle">
                    <Icon name={upgrade < 0 ? "plus" : "next"} />
                  </span>
                </button>
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
}

// Generate a request ID on local HTTP kiosks as well as secure origins.
function reference() {
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

export default function Kiosk() {
  const [menu, setMenu] = useState(null);
  const [loadFailed, fail] = useState(false);
  const [stage, setStage] = useState("welcome");
  const [session, setSession] = useState(0);
  const [lines, setLines] = useState([]);
  const [editing, edit] = useState(null);
  const [prompt, ask] = useState("");
  const [message, tell] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [seconds, countdown] = useState(15);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const requestId = useRef("");
  const products = menu?.products ?? [];
  const available = products.filter((x) => x.status === "available");
  const rows = lines.map((line) => {
    const item = products.find((p) => p.id === line.id);
    return { item, line, amount: lineTotal(item, line) };
  });
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  function reset() {
    setSession((n) => n + 1);
    setStage("welcome");
    edit(null);
    ask("");
    setLines([]);
    tell("");
    setReceipt(null);
    requestId.current = "";
  }
  useEffect(() => {
    if (stage !== "welcome") return;
    let active = true,
      timer;
    const refresh = async () => {
      try {
        const fresh = await request("menu");
        if (!active) return;
        setMenu(fresh);
        fail(false);
        timer = setTimeout(refresh, 30000);
      } catch {
        if (active) {
          fail(true);
          timer = setTimeout(refresh, 5000);
        }
      }
    };
    refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [stage, session]);

  useEffect(() => {
    if (stage === "welcome" || busy) return;
    if (stage === "complete" || prompt === "idle") {
      const end = Date.now() + 15000;
      countdown(15);
      const timer = setInterval(() => {
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        countdown(left);
        if (!left) reset();
      }, 500);
      return () => clearInterval(timer);
    }
    let timer;
    const activity = () => {
      clearTimeout(timer);
      timer = setTimeout(() => ask("idle"), 90000);
    };
    activity();
    const events = ["pointerdown", "keydown", "scroll", "input"];
    events.forEach((e) => document.addEventListener(e, activity, true));
    return () => {
      clearTimeout(timer);
      events.forEach((e) => document.removeEventListener(e, activity, true));
    };
  }, [stage, busy, prompt]);

  function update(index, line) {
    requestId.current = "";
    tell("");
    setLines((old) =>
      index < 0
        ? [...old, line]
        : line
          ? old.map((v, i) => (i === index ? line : v))
          : old.filter((_, i) => i !== index),
    );
    edit(null);
  }
  function pick(item, index = -1) {
    const old = lines[index];
    const current =
      old && old.id !== item.id
        ? {
            id: item.id,
            note: item.notes ? old.note : "",
            quantity: old.quantity,
            selections: item.options.map(() => 0),
          }
        : old;
    edit({ item, index, current });
  }
  async function approve() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    tell("");
    requestId.current ||= reference();
    try {
      const result = await request("orders", {
        requestId: requestId.current,
        lines,
        total,
        version: menu.version,
      });
      setReceipt(result);
      setStage("complete");
    } catch (error) {
      if (error.status === 409) {
        try {
          const fresh = await request("menu");
          const valid = lines.filter((line) =>
            fresh.products.some(
              (p) =>
                p.id === line.id &&
                p.status === "available" &&
                JSON.stringify(p.options) ===
                  JSON.stringify(products.find((x) => x.id === p.id).options) &&
                (!line.note || p.notes),
            ),
          );
          setLines(valid);
          setMenu(fresh);
          setStage("review");
          requestId.current = "";
          tell(
            "The menu changed. Please check your total." +
              (valid.length !== lines.length
                ? " Unavailable or changed items were removed."
                : ""),
          );
        } catch {
          tell("Menu unavailable. Please try again.");
        }
      } else tell("We couldn’t confirm this test order. Please try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  if (stage === "welcome") {
    if (loadFailed || !available.length)
      return (
        <div className="centre">
          <Brand />
          <h2>
            {loadFailed
              ? "We’re having trouble connecting"
              : menu
                ? "Ordering is currently unavailable"
                : "Opening the menu…"}
          </h2>
          {(loadFailed || menu) && (
            <button className="secondary" onClick={reset}>
              Try again
            </button>
          )}
        </div>
      );
    return <Welcome products={available} start={() => setStage("menu")} />;
  }
  const browsing = stage === "menu";
  const back = () => {
    tell("");
    setStage("menu");
  };
  return (
    <main className="kiosk">
      <header>
        <Brand />
        {stage !== "complete" && (
          <button
            className="secondary"
            disabled={busy}
            onClick={() => ask("reset")}
          >
            <Icon name="reset" />
            Start over
          </button>
        )}
      </header>
      {browsing && <Menu products={products} pick={pick} />}
      {stage === "review" && (
        <Review
          rows={rows}
          products={products}
          pick={pick}
          update={update}
          back={back}
          message={message}
        />
      )}
      {(browsing || stage === "review") && !!count && (
        <div className="basket">
          <div aria-live="polite">
            <Icon name="bag" size={32} />
            <span>
              {browsing ? count + (count === 1 ? " item" : " items") : "Total"}
              <b>{dollars(total)}</b>
            </span>
          </div>
          <button
            className="primary"
            onClick={() => {
              tell("");
              setStage(browsing ? "review" : "payment");
            }}
          >
            {browsing ? "View order" : "Pay now"}
            <Icon name="next" />
          </button>
        </div>
      )}
      {stage === "payment" && (
        <div className="centre">
          <div className="payment">
            <div className="big-icon">
              <Icon name="card" size={58} />
            </div>
            <h1>Test payment</h1>
            <strong className="amount">{dollars(total)}</strong>
            <p>
              Simulated checkout only. No card is needed and no money will be
              taken.
            </p>
            {message && <p role="alert">{message}</p>}
            <button className="primary" disabled={busy} onClick={approve}>
              {busy
                ? "Processing…"
                : message
                  ? "Retry approval"
                  : "Simulate approval"}{" "}
              <Icon name="next" />
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                tell("Test payment declined. Your order is saved in your bag.")
              }
            >
              Simulate decline
            </button>
            <button
              className="link"
              disabled={busy}
              onClick={() => {
                tell("");
                setStage("review");
              }}
            >
              Cancel payment
            </button>
          </div>
        </div>
      )}
      {stage === "complete" && (
        <div className="centre">
          <div className="payment">
            <div className="big-icon success">
              <Icon name="check" size={56} />
            </div>
            <h1>Thanks for your order!</h1>
            <p>Your collection number</p>
            <strong className="number">{receipt.number}</strong>
            <p>
              Test order · {dollars(receipt.total)}
              <br />
              No payment taken or food sent to the kitchen.
            </p>
            <button className="primary" onClick={reset}>
              Finish ({seconds})
            </button>
          </div>
        </div>
      )}
      {editing && (
        <Customise
          {...editing}
          close={() => edit(null)}
          save={(line) => update(editing.index, line)}
        />
      )}
      {prompt && (
        <Modal small label="Confirm reset" close={() => ask("")}>
          <h2>{prompt === "idle" ? "Still ordering?" : "Start over?"}</h2>
          <p>
            {prompt === "idle"
              ? "Your order will clear in " + seconds + " seconds."
              : "This will clear your bag and return to the start screen."}
          </p>
          <button className="primary" onClick={() => ask("")}>
            Keep ordering
          </button>
          <button className="secondary" onClick={reset}>
            Clear order
          </button>
        </Modal>
      )}
    </main>
  );
}

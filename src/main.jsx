import React from "react";
import { createRoot } from "react-dom/client";

const path = window.location.pathname.replace(/\/+$/, "");
const route = !path || path === "/customer/order" ? "/customer/order" : "/business";
if (path !== route) {
  window.history.replaceState(null, "", route + location.search + location.hash);
}
if (route === "/customer/order") {
  document.title = "Burger Bench — Order takeaway";
  document.querySelector('meta[name="description"]').content =
    "Order takeaway from Burger Bench.";
  import("./kiosk/Kiosk.jsx").then(mount);
} else {
  import("./App.jsx").then(mount);
}

function mount({ default: Page }) {
  createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <Page />
    </React.StrictMode>,
  );
}

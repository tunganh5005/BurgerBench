import pg from "pg";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { defaults } from "../src/model.js";
import { upgrade } from "../src/catalog.js";
import { maxPhotoBytes } from "../src/productPhotos.js";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { blankLine } from "../src/kiosk/menu.js";

test(
  "scenario migration, source cloning, revisions, restore and persistence",
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    const pool = new pg.Pool({
      connectionString: process.env.TEST_DATABASE_URL,
    });
    const schema = "bench_test_" + process.pid;
    await pool.query("CREATE SCHEMA " + schema);
    t.after(async () => {
      await pool.query("DROP SCHEMA " + schema + " CASCADE");
      await pool.end();
    });
    const env = {
      ...process.env,
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      PGOPTIONS: "-c search_path=" + schema,
    };

    const dataDir = await mkdtemp(join(tmpdir(), "burger-scenarios-test-"));
    let child;
    async function stop() {
      if (child && child.exitCode === null && child.signalCode === null) {
        const exited = once(child, "exit");
        child.kill();
        await exited;
      }
    }
    t.after(async () => {
      await stop();
      await rm(dataDir, { recursive: true, force: true });
    });

    // Seed the old schema to exercise migration with an existing customer snapshot.
    const db = new DatabaseSync(join(dataDir, "burger-bench.sqlite"));
    db.exec(`CREATE TABLE scenarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
    state_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
    db.prepare("INSERT INTO scenarios (name, state_json) VALUES (?, ?)").run(
      "Existing baseline",
      JSON.stringify(defaults),
    );
    db.close();
    await promisify(execFile)(
      process.execPath,
      ["server/import.js", join(dataDir, "burger-bench.sqlite")],
      { env },
    );

    async function start(production = false, previewPassword = "") {
      child = spawn(process.execPath, ["server/index.js"], {
        cwd: new URL("..", import.meta.url),
        env: {
          ...env,
          PORT: "0",
          HOST: "",
          PREVIEW_PASSWORD: previewPassword,
          RAILWAY_PROJECT_ID: previewPassword ? "test" : "",
          NODE_ENV: production ? "production" : "development",
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      return new Promise((resolve, reject) => {
        let output = "";
        const timeout = setTimeout(
          () => reject(new Error(`API startup timed out: ${output}`)),
          10000,
        );
        child.on("error", (error) => {
          clearTimeout(timeout);
          reject(error);
        });
        child.on("exit", () => {
          clearTimeout(timeout);
          reject(new Error(`API exited: ${output}`));
        });
        child.stderr.on("data", (chunk) => {
          output += chunk;
        });
        child.stdout.on("data", (chunk) => {
          output += chunk;
          const url = output.match(
            /http:\/\/(?:127\.0\.0\.1|0\.0\.0\.0):\d+/,
          )?.[0];
          if (url) {
            clearTimeout(timeout);
            resolve(url.replace("0.0.0.0", "127.0.0.1"));
          }
        });
      });
    }
    let base = await start();
    async function request(path, method = "GET", body, expected = 200) {
      const response = await fetch(`${base}/api${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = response.status === 204 ? null : await response.json();
      assert.equal(response.status, expected, JSON.stringify(data));
      return data;
    }

    const legacy = await request("/scenarios/1");
    assert.deepEqual(legacy.state, defaults);
    await t.test(
      "kiosk only accepts published prices and records simulated orders once",
      async () => {
        const original = await request("/customer/menu");
        assert.equal(original.products.length, 8);
        const burger = original.products.find((p) => p.id === "double");
        assert.ok(burger.photoId);
        for (const key of ["lines", "rate", "cost", "margin", "state"])
          assert.ok(!(key in burger));
        const draft = upgrade(defaults);
        draft.catalog.find((p) => p.id === "double").price = 100;
        await request("/model", "PUT", { state: draft });
        assert.deepEqual(await request("/customer/menu"), original);
        const line = blankLine(burger);
        line.quantity = 2;
        line.selections[0] = 1;
        line.selections[3] = 1;
        const payload = {
          version: original.version,
          requestId: randomUUID(),
          total: 1800,
          lines: [line],
        };
        await request(
          "/customer/orders",
          "POST",
          { ...payload, total: 1 },
          400,
        );
        await request(
          "/customer/orders",
          "POST",
          { ...payload, lines: [{ ...line, quantity: -1 }] },
          400,
        );
        await request(
          "/customer/orders",
          "POST",
          { ...payload, lines: [{ ...line, selections: [1, 0, 0, 3, 0] }] },
          400,
        );
        const order = () => request("/customer/orders", "POST", payload, 201);
        const [first, retry] = await Promise.all([order(), order()]);
        assert.deepEqual(first, retry);
        assert.equal(first.payment, "simulated");
        assert.equal(first.total, 1800);
        const stored = await pool.query(
          "SELECT * FROM " + schema + ".kiosk_orders",
        );
        assert.equal(stored.rowCount, 1);
        assert.equal(stored.rows[0].payment_status, "simulated");
        assert.deepEqual(stored.rows[0].items[0].details, [
          "No pickles",
          "Extra patty",
        ]);
        burger.status = "sold";
        original.products[0].status = "hidden";
        original.products[1].cost = 12;
        const publish = await request("/business/menu", "PUT", original);
        await request("/business/menu", "PUT", original, 409);
        const fresh = await request("/customer/menu");
        assert.equal(fresh.products.length, 7);
        assert.equal(fresh.version, publish.version);
        assert.equal(fresh.products[0].cost, undefined);
        assert.equal(fresh.products[0].status, "sold");
        await request(
          "/customer/orders",
          "POST",
          { ...payload, requestId: randomUUID() },
          409,
        );
        await request(
          "/customer/orders",
          "POST",
          { ...payload, version: fresh.version, requestId: randomUUID() },
          400,
        );
        assert.deepEqual(await order(), first);
      },
    );
    let replacement;
    await t.test(
      "binary product photos, validation and revision isolation",
      async () => {
        const state = upgrade(legacy.state);
        const products = state.catalog.filter((x) => x.type === "Product");
        assert.equal(products.length, 8);
        for (const product of products) {
          const response = await fetch(base + "/api/photos/" + product.photoId);
          assert.equal(response.headers.get("content-type"), "image/webp");
          assert.deepEqual(
            Buffer.from(await response.arrayBuffer()),
            await readFile("src/assets/products/" + product.id + ".webp"),
          );
        }
        await request("/photos/unknown", "GET", undefined, 404);
        const upload = (body, type) =>
          fetch(base + "/api/photos", {
            method: "POST",
            headers: { "Content-Type": type },
            body,
          });
        const png = await sharp({
          create: { width: 8, height: 8, channels: 3, background: "red" },
        })
          .png()
          .toBuffer();
        assert.equal((await upload("bad", "image/png")).status, 400);
        assert.equal((await upload(png, "image/jpeg")).status, 415);
        assert.equal((await upload("<svg/>", "image/svg+xml")).status, 415);
        assert.equal(
          (await upload(Buffer.alloc(maxPhotoBytes + 1), "image/png")).status,
          413,
        );

        const saved = await request(
          "/scenarios",
          "POST",
          {
            name: "Photo history",
            sourceType: "current",
            state,
          },
          201,
        );
        const variant = { ...products[0], id: "extra", photoId: undefined };
        state.catalog.push(variant);
        await request("/model", "PUT", { state }, 400);
        await request(
          "/scenarios",
          "POST",
          {
            name: "Missing photo",
            sourceType: "current",
            state,
          },
          400,
        );
        variant.photoId = "unknown";
        await request("/scenarios/" + saved.id, "PUT", { state }, 400);
        await request("/model", "PUT", { state }, 400);

        const first = await upload(png, "image/png");
        assert.equal(first.status, 201);
        variant.photoId = (await first.json()).id;
        assert.equal(
          (await (await upload(png, "image/png")).json()).id,
          variant.photoId,
        );
        const jpeg = await sharp(png).jpeg().toBuffer();
        const next = await upload(jpeg, "image/jpeg");
        assert.equal(next.status, 201);
        replacement = (await next.json()).id;
        products[0].photoId = replacement;
        await request("/model", "PUT", { state });
        const binary = await pool.query(
          "SELECT data FROM " + schema + ".product_photos WHERE id=$1",
          [replacement],
        );
        assert.deepEqual(binary.rows[0].data, jpeg);
        await request("/scenarios/" + saved.id, "PUT", { state });
        const old = await request(
          "/scenarios/" + saved.id + "/revisions/1/restore",
          "POST",
        );
        assert.deepEqual(old.state, saved.state);
        assert.deepEqual(
          (await request("/model")).state,
          JSON.parse(JSON.stringify(state)),
        );
        await request("/scenarios/" + saved.id, "DELETE", undefined, 204);
      },
    );
    assert.equal(legacy.sourceName, "Legacy snapshot");
    assert.equal((await request("/scenarios/1/revisions")).revisions.length, 1);
    await t.test(
      "activation, branching and merging keep the working model separate",
      async () => {
        const workspace = await request("/model");
        const before = await request("/customer/menu");
        const create = (name, base) =>
          request(
            "/scenarios",
            "POST",
            base
              ? { name, sourceType: "scenario", sourceScenarioId: base.id }
              : { name, sourceType: "current", state: upgrade(defaults) },
            201,
          );
        const parent = await create("Standard");
        const branch = await create("Experiment", parent);
        const path = (id) => "/scenarios/" + id;
        branch.state.customersPerDay = 201;
        branch.state.catalog.find((p) => p.id === "double").price = 11;
        await request(path(branch.id), "PUT", { state: branch.state });
        assert.deepEqual(await request("/customer/menu"), before);
        parent.state.customersPerDay = 220;
        parent.state.targetProfit = 9000;
        await request(path(parent.id), "PUT", { state: parent.state });
        await request(
          path(parent.id) + "/activate",
          "POST",
          { revision: 1 },
          409,
        );
        await request(path(parent.id) + "/activate", "POST", { revision: 2 });
        assert.equal((await request("/scenarios")).activeScenarioId, parent.id);
        await request(path(parent.id), "DELETE", undefined, 409);
        await request(
          "/business/menu",
          "PUT",
          await request("/business/menu"),
          409,
        );
        const merge = (body) =>
          request(path(parent.id) + "/merge", "POST", {
            sourceId: branch.id,
            ...body,
          });
        const plan = await merge({ preview: true });
        assert.equal(plan.base.revision, 1);
        assert.equal(plan.changes.length, 2);
        const conflict = plan.changes.find((c) => c.conflict);
        assert.equal(conflict.from, 201);
        const commit = {
          sourceId: branch.id,
          sourceRevision: 2,
          targetRevision: 2,
        };
        await request(path(parent.id) + "/merge", "POST", commit, 400);
        const merged = await merge({
          ...commit,
          choices: { [conflict.index]: "target" },
        });
        assert.equal(merged.revision, 3);
        assert.equal(merged.state.customersPerDay, 220);
        assert.equal(merged.state.targetProfit, 9000);
        const price = async () =>
          (await request("/customer/menu")).products.find(
            (x) => x.id === "double",
          ).price;
        assert.equal(await price(), 1100);
        assert.deepEqual(await request("/model"), workspace);
        assert.equal((await merge({ preview: true })).changes.length, 0);
        await request(path(parent.id) + "/merge", "POST", commit, 409);
        assert.equal((await request(path(branch.id))).revision, 2);
        await request(path(parent.id) + "/revisions/1/restore", "POST");
        assert.equal(await price(), 700);
        await request(path(branch.id) + "/activate", "POST", { revision: 2 });
        await request(path(parent.id), "DELETE", undefined, 204);
      },
    );
    await request(
      "/scenarios",
      "POST",
      { name: "Missing source", state: defaults },
      400,
    );
    await request(
      "/scenarios",
      "POST",
      {
        name: "Invalid source",
        sourceType: "scenario",
        sourceScenarioId: 9999,
      },
      400,
    );

    const parent = await request(
      "/scenarios",
      "POST",
      {
        name: "Base case",
        description: "Steady demand",
        sourceType: "current",
        state: defaults,
      },
      201,
    );
    const updatedState = { ...defaults, customersPerDay: 210 };
    const updated = await request(`/scenarios/${parent.id}`, "PUT", {
      state: updatedState,
    });
    assert.equal(updated.revision, 2);

    const clone = await request(
      "/scenarios",
      "POST",
      {
        name: "Growth case",
        description: "Copied from base",
        sourceType: "scenario",
        sourceScenarioId: parent.id,
        state: { ...defaults, customersPerDay: 999 },
      },
      201,
    );
    assert.deepEqual(
      clone.state,
      updatedState,
      "The source saved state wins over unrelated working data",
    );
    assert.equal(clone.sourceScenarioId, parent.id);
    assert.equal(clone.sourceRevision, 2);
    assert.equal(clone.sourceName, "Base case");
    await request(`/scenarios/${clone.id}`, "PUT", {
      state: { ...defaults, customersPerDay: 300 },
    });
    assert.deepEqual(
      (await request(`/scenarios/${parent.id}`)).state,
      updatedState,
      "Child changes must not alter the parent",
    );

    const restored = await request(
      `/scenarios/${clone.id}/revisions/1/restore`,
      "POST",
    );
    assert.equal(restored.revision, 3);
    assert.deepEqual(restored.state, updatedState);
    assert.deepEqual(
      (await request(`/scenarios/${clone.id}/revisions`)).revisions.map(
        (x) => x.revision,
      ),
      [3, 2, 1],
    );
    await request(
      `/scenarios/${clone.id}/revisions/99/restore`,
      "POST",
      undefined,
      404,
    );
    await request(`/scenarios/${clone.id}`, "PUT", { name: "" }, 400);
    await request(
      `/scenarios/${clone.id}`,
      "PUT",
      { description: "x".repeat(501) },
      400,
    );
    assert.equal((await request(`/scenarios/${clone.id}`)).revision, 3);

    await request(`/scenarios/${parent.id}`, "DELETE", undefined, 204);
    assert.equal(
      (await request(`/scenarios/${clone.id}`)).sourceName,
      "Base case",
    );
    await stop();
    // Production must bind publicly and reopen the database from PostgreSQL.
    base = await start(true);
    const savedList = await request("/scenarios");
    assert.equal(
      savedList.scenarios.find((s) => s.id === savedList.activeScenarioId).name,
      "Experiment",
    );
    for (const query of ["", "?kiosk=1"]) {
      const response = await fetch(base + "/" + query, { redirect: "manual" });
      assert.equal(response.status, 302);
      assert.equal(response.headers.get("location"), "/customer/order" + query);
    }
    for (const route of ["/business", "/customer/order", "/customer/order/"]) {
      const response = await fetch(base + route);
      assert.equal(response.status, 200);
      assert.match(await response.text(), /id="root"/);
    }
    assert.equal((await request("/customer/menu")).products.length, 7);
    assert.ok(
      (await request("/model")).state.catalog.some(
        (x) => x.photoId === replacement,
      ),
    );
    assert.equal(
      (await fetch(base + "/api/photos/" + replacement)).status,
      200,
    );
    assert.equal((await request("/health")).ok, true);
    assert.deepEqual(
      (await request(`/scenarios/${clone.id}`)).state,
      updatedState,
    );
    assert.equal(
      (await request(`/scenarios/${clone.id}/revisions`)).revisions.length,
      3,
    );
    await request(`/scenarios/${clone.id}`, "DELETE", undefined, 204);
    await request(`/scenarios/${clone.id}`, "GET", undefined, 404);
    await request(`/scenarios/${clone.id}/revisions`, "GET", undefined, 404);
    const inspection = await pool.query(
      "SELECT * FROM " + schema + ".scenario_revisions WHERE scenario_id=$1",
      [clone.id],
    );
    assert.equal(inspection.rowCount, 0);
    await t.test(
      "private Railway preview protects the site and API",
      async () => {
        await stop();
        const password = randomUUID();
        base = await start(true, password);
        assert.equal((await request("/health")).database, "postgresql");
        for (const path of [
          "/",
          "/business",
          "/customer/order",
          "/api/model",
          "/api/scenarios",
          "/api/photos/" + replacement,
          "/api/customer/menu",
        ]) {
          const res = await fetch(base + path, { redirect: "manual" });
          assert.equal(res.status, 401);
          assert.match(res.headers.get("www-authenticate"), /^Basic /);
        }
        const auth = (secret) =>
          "Basic " + Buffer.from("admin:" + secret).toString("base64");
        const model = (secret) =>
          fetch(base + "/api/model", {
            headers: { Authorization: auth(secret) },
          });
        assert.equal((await model(randomUUID())).status, 401);
        assert.equal((await model(password)).status, 200);
        const denied = await fetch(base + "/api/model", {
          method: "PUT",
          headers: {
            Authorization: auth(password),
            Origin: "https://example.org",
          },
        });
        assert.equal(denied.status, 403);
      },
    );
  },
);

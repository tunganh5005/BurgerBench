# Burger Bench

Interactive financial modelling for a low-cost takeaway burger business in Melbourne. The client is a React/Vite single-page app; the API is Node.js/Express; durable model state and saved scenarios use PostgreSQL.

## Run locally

Use Node.js 22.13 or newer within the Node 22 release line with PostgreSQL.

```bash
npm install
# With your local PostgreSQL server running
createdb burger_bench
export DATABASE_URL=postgresql://localhost/burger_bench
npm run dev
```

The [home page](http://localhost:5173/) redirects to the [takeaway kiosk](http://localhost:5173/customer/order). Open [Business](http://localhost:5173/business) directly for the dashboard. Vite proxies `/api` to the Node server on `http://127.0.0.1:8787`.

### Takeaway kiosk

The API creates the first menu from the working model or the defaults. The existing published menu stays in place until you publish manually or set a scenario active. Once selected, the active scenario supplies the kiosk's products, photos and prices. Saving a revision, restoring history or merging into that scenario updates the kiosk. The welcome screen refreshes every 30 seconds. Checkout checks for menu changes and asks customers to review updated totals.

To edit kiosk settings, view the active scenario with all edits saved, or the working model if no scenario is active. Open **Product designer → Products → Kiosk menu**. Expand each product to edit availability, public descriptions, verified allergen information, kitchen notes, extras, removals and required choices. Select **Publish menu** to apply the settings.

The initial descriptions and extras are examples. Verify them before use. Prices are in Australian dollars, stored as cents in the published menu. Payment is a simulation. A decline keeps the basket. Approval saves a simulated takeaway order in PostgreSQL and shows a collection number. No card details are collected, no money is taken and no kitchen ticket is issued. Inactivity prompts after 90 seconds and clears the session after another 15 seconds.

Use this build for private testing. Railway requires a shared preview login for the kiosk, business workspace and APIs. Only the health check is public. Use HTTPS and keep the password outside Git. A public kiosk will need separate staff access controls and real payment processing.

For a production build:

```bash
npm run build
npm start
```

Open `http://127.0.0.1:8787`.

## Deploy to Railway from GitHub

Deploy this repository as a **Node service and a PostgreSQL service**. In production, Express serves both the compiled React frontend and the API on the same port.

1. In Railway, create a project with **Deploy from GitHub repo** and select `tunganh5005/BurgerBench`, branch `main`.
2. Keep the root directory at the repository root. Use **Railpack** as the builder, `npm run build` as the build command, and `npm start` as the start command. Dependencies are installed by Railpack. `package.json` selects Node 22 and `railpack.json` explicitly starts the full-stack Node server.
3. Add these service variables:

   | Variable | Value |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `HOST` | `0.0.0.0` |
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
   | `PREVIEW_PASSWORD` | A unique random password for the preview username `admin` |
   | `RAILPACK_NO_SPA` | `1` |

4. Add PostgreSQL to the same Railway project. Select its DATABASE_URL using Add Reference in the web service. Adjust Postgres to match the service name. Railway supplies PORT.
5. Set the deployment healthcheck path to `/api/health`. Apply changes and deploy. The API creates the PostgreSQL tables at startup.
6. Once healthy, use **Settings → Networking → Public Networking → Generate Domain**, then open the generated HTTPS URL.
7. Verify the health endpoint returns postgresql and check scenario persistence after redeployment.

## Import an existing database

Stop writes and back up the SQLite file with its WAL. With DATABASE_URL pointing to an empty PostgreSQL database run `node server/import.js data/burger-bench.sqlite` before opening the new app. Supply the mounted file path for a hosted installation. The importer reads the source in read-only mode and copies the working model, scenarios and revision history together. Verify counts and restored scenarios before retiring the old volume. Keep the original backup.

The service has a shared workspace. Anyone with the preview login can view, edit or delete scenarios. Keep the database connection URL server-side and out of Git.

## Menu workflow

Use Product designer to create ingredients, then recipes and products. Enter weights in grams or kilograms. After editing, weights of 1,000 g or more display in kg. Pack, batch and portion sizes each use their own display unit. The model stores weights in grams so the same quantities work in existing recipes and scenarios. Volume and count inputs use millilitres or individual units. A percentage mix uses matching units and totals 100%. Quantity batches use the specified output size before applying yield. Enter each component quantity directly per variant. Copying a variant creates independent quantities and keeps shared recipe references. Each product’s percentage applies to all customers. At 150 customers per day, 20% means 30 units per day. Rates are independent and can total more than 100%. Production rounds to full batches. Purchasing uses expected consumption and rounds monthly pack counts separately.

### Product photos

Open a product in **Product designer → Products** to replace its photo. New products and copied variants require a photo. Choose a still JPEG, PNG or WebP up to 5 MB and 25 megapixels. The preview stays local until you select **Save changes**.

The API imports the eight original WebP files from `src/assets/products` into PostgreSQL on startup if missing. Keep those files in the deployment. The `product_photos` table stores the image bytes in a `BYTEA` column. Products reference immutable photo IDs so older scenario revisions retain their photos. JSON exports contain IDs only. Include the photo table in database backups. Replaced photos are retained, so storage can grow over time.

## Architecture

- `src/model.js` is the pure calculation engine and default single source of truth.
- `src/App.jsx` contains the reactive React dashboard and PostgreSQL-backed scenario workflow.
- `server/index.js` exposes model and scenario REST endpoints and serves the production bundle.
- `test/model.test.js` covers the default benchmarks, target calculations, package pricing, and edge cases.
- `test/scenarios.test.js` verifies migration, cloning, revision restoration, deletion, and persistence using an isolated PostgreSQL schema.

## Scenario workflow

- Use **View scenario** on any business page to switch views. This leaves the active scenario and kiosk unchanged. Unsaved scenario edits stay in the current browser tab as you switch views. Save before closing or reloading.
- **Save scenario** in the top bar creates a revision of the scenario you're viewing without leaving the page. It becomes available when you edit the scenario. The working model autosaves separately. Using **Save scenario** there asks for a name and saves an independent copy.
- In **Scenario management**, **New scenario** asks you to choose the working model or a saved scenario as the source. Use **… → Branch** on a saved scenario to start from its latest saved revision.
- Select **… → Set active** to choose the default for new business sessions and publish that scenario to the takeaway kiosk. To delete the active scenario, first activate another one.
- Use **… → Merge into…** on the source, choose a destination and review changes against their shared revision. Resolve conflicting values before saving. The destination gets a new revision and the source stays unchanged.
- **… → History** lets you review and restore previous revisions. Restoring creates a new revision and keeps the earlier history.
- Legacy models are converted on load. Saving a revision stores the new catalog.

## Commands

- `npm run dev` — React and API development servers
- `npm run build` — production client build
- `npm start` — production Node server
- `npm test` — calculation and scenario API regression tests (set TEST_DATABASE_URL to a development PostgreSQL connection URL for the API tests)

# Burger Bench

Interactive financial modelling for a low-cost takeaway burger business in Melbourne. The client is a React/Vite single-page app; the API is Node.js/Express; durable model state and saved scenarios use SQLite.

## Run locally

Use Node.js 22.13 or newer within the Node 22 release line (required for the built-in SQLite API).

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` to the Node server on `http://127.0.0.1:8787`.

For a production build:

```bash
npm run build
npm start
```

Open `http://127.0.0.1:8787`.

## Deploy to Railway from GitHub

Deploy this repository as **one Node service**. In production, Express serves both the compiled React frontend and the API on the same port.

1. In Railway, create a project with **Deploy from GitHub repo** and select `tunganh5005/BurgerBench`, branch `main`.
2. Keep the root directory at the repository root. Use **Railpack** as the builder, `npm run build` as the build command, and `npm start` as the start command. Dependencies are installed by Railpack. `package.json` selects Node 22 and `railpack.json` explicitly starts the full-stack Node server.
3. Add these service variables:

   | Variable | Value |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `HOST` | `0.0.0.0` |
   | `BURGER_DATA_DIR` | `/data` |
   | `RAILPACK_NO_SPA` | `1` |

   `RAILPACK_NO_SPA` prevents Vite detection from producing a static-only deployment. Leave `PORT` to Railway; the server reads it automatically.
4. Create a **Volume**, attach it to this service, and mount it at `/data`. Select 0.5 GB for the Free plan. SQLite is created at `/data/burger-bench.sqlite` on startup. Use a single service replica with this volume.
5. Set the deployment healthcheck path to `/api/health`. Apply changes and deploy. Database migrations run at server startup, when the volume is available.
6. Once healthy, use **Settings → Networking → Public Networking → Generate Domain**, then open the generated HTTPS URL.
7. Save a test scenario, reload, redeploy, and confirm the scenario still exists. Without the volume, local database changes are not durable.

The app currently has no authentication: anyone who can reach the hosted URL can read and edit the shared working model and scenarios. Use test data for a public demo until access protection is added. A private GitHub repository does not make the deployed website private.

Local data, environment files, dependencies, and build output are excluded from Git. The deployed database starts fresh; existing local scenarios require a separate data migration. Back up the hosted SQLite database independently of Git.

For subsequent releases, commit your source changes and push to the linked branch, then check the Railway deployment. Keep the existing volume attached.

Configuration defaults: development listens on `127.0.0.1`; production listens on `0.0.0.0`. `HOST` overrides either. Database storage uses `BURGER_DATA_DIR`, then `RAILWAY_VOLUME_MOUNT_PATH`, then the local `data/` directory.

References: [Railway Express deployment](https://railway.com/guides/express), [persistent volumes](https://docs.railway.com/volumes), [Railpack Node configuration](https://railpack.com/languages/node/).

## Architecture

- `src/model.js` is the pure calculation engine and default single source of truth.
- `src/App.jsx` contains the reactive React dashboard and SQLite-backed scenario workflow.
- `server/index.js` exposes model and scenario REST endpoints and serves the production bundle.
- `data/burger-bench.sqlite` is created automatically on first API start.
- `test/model.test.js` covers the default benchmarks, target calculations, package pricing, and edge cases.
- `test/scenarios.test.js` verifies migration, cloning, revision restoration, deletion, and persistence using an isolated temporary SQLite database.

## Scenario workflow

- Every new scenario requires a source: the current working model or an existing saved scenario.
- Source name and revision, decision notes, timestamps, and the current revision number are stored with each scenario.
- Updating a scenario creates an immutable revision snapshot. Earlier revisions can be reviewed and restored without deleting newer history.
- Scenarios can be loaded, updated from the working model, duplicated from a chosen source, compared, or deleted from the scenario library.
- The working model autosaves separately. Use **Save revision** to save your changes into a scenario; **New scenario** creates and loads an independent copy of the selected source.
- Existing databases are migrated automatically when the backend starts. Restart any running backend after upgrading.

## Commands

- `npm run dev` — React and API development servers
- `npm run build` — production client build
- `npm start` — production Node server
- `npm test` — calculation and scenario API regression tests (requires localhost listener access)

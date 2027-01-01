# epicurus

A personal site for small toy apps: a break from the long-running projects.

## The rules

- **A toy ships within a weekend or gets cut.** That's the whole point.
- **One repo for every toy.** Each toy lives in `toys/<slug>/` and doesn't
  touch other toys' folders.
- **Frontend first.** Most toys are static pages. A toy may have a small
  Python API in `toys/<slug>/api/` when it really needs one.
- **SQLite only.** A toy that needs Postgres, user accounts, or keeps
  needing work after its weekend has outgrown this repo and graduates
  to its own.
- **No secrets in the repo.** It's public. Keys go in the host's
  environment variables.
- **These rules are revisable.** When a toy ships, check whether any rule
  got in its way. If one did, change the rule here rather than working
  around it.

## Stack

| Part      | Choice                                             |
| --------- | -------------------------------------------------- |
| Frontend  | React 19, TypeScript (strict), Vite                |
| Lint/fmt  | Biome                                              |
| Tests     | Vitest (`*.test.ts` next to the code)              |
| Packages  | pnpm                                               |
| API       | Python, FastAPI, uv, Ruff, pyright (strict), pytest |
| Database  | SQLite (stdlib `sqlite3`)                          |
| Hosting   | Cloudflare Workers static assets (frontend), Fly.io or similar (APIs) |

## Layout

```
index.html, src/home.tsx   home page; lists every toy automatically
src/ToyPage.tsx            shared page chrome (mountToy)
src/site.css               shared look
public/                    copied as-is (_headers, 404.html)
toys/_template/            copy this to start a toy
toys/<slug>/
  index.html, main.tsx     entry; picked up by vite.config.ts
  meta.ts                  title, blurb, ship date for the home list
  App.tsx                  the toy
  api/                     optional Python API (delete if unused)
```

## Starting a toy

```sh
cp -r toys/_template toys/my-toy
rm -r toys/my-toy/api   # unless it needs a backend
```

Edit `meta.ts` and `App.tsx`. The home page and the build pick the toy
up on their own. Folders starting with `_` are skipped.

A toy that wants the whole window (a game, a canvas) mounts with
`mountToy(meta, <App />, { layout: "full" })` and gets a slim header
instead of the reading column.

## Running locally

```sh
pnpm install
pnpm dev          # http://localhost:5173
pnpm check        # Biome + tsc
pnpm test         # Vitest, for toys with logic worth pinning down
pnpm build        # outputs dist/
```

For a toy with an API, in another terminal:

```sh
cd toys/my-toy/api
uv sync
uv run uvicorn app.main:app --reload --port 8000
uv run ruff check . && uv run pyright && uv run pytest
```

During `pnpm dev`, requests to `/api/<slug>/...` are forwarded to
`localhost:8000/...`. In production, call the API's own URL:

```ts
const API = import.meta.env.DEV ? "/api/my-toy" : "https://epicurus-my-toy.fly.dev";
```

Set `ALLOWED_ORIGINS` on the API host to the site's URL so CORS allows it.

## Hosting

The site runs on Cloudflare Workers as static assets (Cloudflare's
dashboard now creates Workers, not Pages, for Git projects).
`wrangler.jsonc` serves `dist/` and answers unknown paths with
`404.html`. `public/_headers` still applies. The Worker is connected to
this repo in the dashboard (Workers & Pages > Create application >
Import a repository) with:

- Project name: `epicurus` (must match `name` in `wrangler.jsonc`)
- Build command: `pnpm build`
- Deploy command: `npx wrangler deploy`
- Preview command: `npx wrangler preview`
- Production branch: `main`

The build installs dependencies with pnpm because of `pnpm-lock.yaml`.
Node comes from `.node-version` and pnpm from `packageManager` in
`package.json`, so bump those rather than setting version variables in
the dashboard.

Every push to `main` deploys to `epicurus.<account>.workers.dev`; other
branches get preview URLs. To try the production setup locally:
`pnpm build && pnpm exec wrangler dev`.

An API deploys separately from its folder using its `Dockerfile`, to a
host that sleeps when idle (Fly.io, Railway). Give it a volume at `/data`
so the SQLite file survives restarts.

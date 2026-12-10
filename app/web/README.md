# Provider Portal web app

React + TypeScript + Vite single-page app for receptionists. Served by nginx on Machine 3 in deployment.

## Run locally

```bash
cd app/web
cp .env.example .env      # set VITE_GATEWAY_URL if the gateway is not on localhost:8080
npm install
npm run dev               # http://localhost:5173, /api is forwarded to the gateway
```

Checks before a PR: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`.

## Structure (matches the frontend container and component diagrams)

```
src/
  app/          App shell: layout and menu, sign-in guard, route config, providers
  pages/        One page per URL; places a module's screen
  modules/      One folder per feature: auth, profile, catalogue, discounts, bookings, ratings, subscription
    <module>/
      ui/       How it looks (components)
      hooks/    Logic and state; the only place a UI calls
      services/ The only place that calls the backend, through the HTTP client
      index.ts  What other folders may import
  headless/     Reusable behaviour with a default look; never calls the backend
                ConfirmDialog, MultiSelect, PagedTable, ImageUploader (each = hook + default component)
  shared/
    config/     URL config: every API path
    http/       HTTP client: adds the token, refreshes it once on 401, turns errors into HttpError
    stores/     Session (Zustand, in memory) and cached server data (TanStack Query)
    styles/     tokens.css (every colour, font, size, timing) and base.css (fonts, reset)
    ui/         Common UI: Button, TextField, Card, Alert, StatusPill, InlineNote, Seal
  dev/          Token sheet at /dev/tokens (development builds only)
```

Rules:
- A UI file never calls `httpClient` or `fetch`; it uses its module's hook.
- Modules import each other only through `index.ts`.
- Lists use `PagedTable` with a `loadPage(cursor)` from the module's hook; the backend returns
  `{ items, nextCursor }`.
- Confirmations use `ConfirmDialog`; error messages tell the receptionist what to do next.

Styling:
- Every component keeps its styles in its own `Name.module.css` next to `Name.tsx` (CSS Modules).
- Components use the variables in `shared/styles/tokens.css`, never raw colours or sizes.
- Persimmon (`variant="accent"`) is for one action in view: approving a booking or paying. Saving uses the ink
  `primary` button; refunds and removals use `danger`.
- `src/index.css` still holds screen styles from before the tokens; each feature moves its styles into modules.
- Fonts are self-hosted with `@fontsource` (Zen Kaku Gothic New, IBM Plex Sans with JP and KR, IBM Plex Mono).
- Open `/dev/tokens` while `npm run dev` runs to see every token, component and contrast ratio.

`modules/bookings` is the worked example of the pattern (diagram 4.3).

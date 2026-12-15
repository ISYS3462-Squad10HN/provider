# Provider Portal web app

React + TypeScript single-page app for the receptionist of an accommodation provider (one account per provider).
Built with Vite, served by nginx on Machine 3 in deployment. This file is the map of the frontend: where things
live, how a request travels, and the rules every screen follows.

## Run and check

```bash
cd app/web
cp .env.example .env      # set VITE_GATEWAY_URL if the gateway is not on localhost:8080
npm install
npm run dev               # http://localhost:5173, /api goes to the gateway
npm run dev:mock          # http://localhost:5173, a sample backend in the browser answers /api (no gateway)
```

Sample backend (`dev:mock`): sign in with `reception@sakurastay.jp` / `sakura-demo`. Data resets on reload, except
the Partner network subscription, which is kept for the session because paying leaves the page. Useful switches in
the browser console, then reload:

- `sessionStorage.setItem('mock-api-empty', '1')`: a new provider with no branches, rooms or packages.
- Open `/register` for the sample registration and follow the activation link on the confirmation screen.
  Use `reception@sakurastay.jp` to see duplicate-email feedback or `/activate?token=expired-sample` to see
  expired-link feedback. Generated links work in the current tab until reload. Sign in with the demo
  account above.
- `sessionStorage.setItem('mock-partner-start', 'none' | 'active' | 'ending' | 'expired')` and
  `sessionStorage.removeItem('mock-partner-network')`: Partner network states.

Checks (CI runs the same on every push to `main`, `develop`, `feat/**` and on pull requests, see
`.github/workflows/web.yml`):

```bash
npm run typecheck && npm run lint && npm run format:check && npm test && npm run build
```

Design reference: `/dev/tokens` (development builds only) shows every colour with its contrast, type, control
sizes, buttons by job, status marks, icons, fields, notices, full-page messages, empty states and shared parts.

## How a request travels

```
page (pages/)  →  screen (modules/<m>/ui)  →  hook (modules/<m>/hooks)  →  service (modules/<m>/services)
               →  httpClient (shared/http)  →  /api on the gateway  →  backend service
```

- A UI file never calls `httpClient` or `fetch`; it uses its module's hook.
- Hooks hold the logic and cache server data with TanStack Query (keys start with the module name, so one
  invalidation refreshes a whole module).
- Services are the only files that know API paths (from `shared/config/urls.ts`) and JSON shapes.
- The HTTP client adds the access token, refreshes it once on a 401 (shared by all waiting requests) and turns
  errors into `HttpError` with the status, so hooks can say what happened in plain words.

## Folders

```
src/
  main.tsx        Starts the app (and the sample backend in mock mode)
  app/            Shell: top bar, menu, account menu, renewal notice, sign-in guard, routes, providers
  pages/          One file per route; places a module's screen
  modules/        One folder per feature, each with ui/ hooks/ services/ and an index.ts (its public parts)
  headless/       Reusable behaviour (a hook) with a default look; never calls the backend
  shared/
    config/       urls.ts: every API path in one place
    http/         httpClient.ts
    stores/       session (Zustand, token in memory) and the TanStack Query client
    styles/       tokens.css (every colour, size, radius, shadow, timing) and base.css (fonts, reset)
    ui/           Shared look: buttons, fields, messages, logo, pictures, icons, panels (list below)
    format.ts     Dates, money and counts in en-GB through Intl
  dev/            Token sheet, sample backend, sample payment and receipt pages (development builds only)
```

## Routes and screens

| Route | Screen (module) | Status |
|---|---|---|
| `/sign-in` | F-01 Sign in, email or phone + password, Continue with Google (auth) | built |
| `/register` | F-02 Register (auth) | Development fixtures while #97 and #100 are pending |
| `/activate` | F-03 Activate account (auth) | Development fixtures while #100 is pending |
| `/bookings`, `/bookings/:id` | W-01 Bookings tabs and search, W-02 booking panel: approve, cancel, archive (bookings) | built |
| `/branches` | W-03 Branches, D-07 add branch (catalogue) | built |
| `/branches/:id` | W-04 Branch rooms, D-07 edit branch, D-04 archive room (catalogue) | built |
| `/branches/:id/rooms/new`, `/branches/:id/rooms/:roomId/edit` | W-05 Room form (catalogue) | built |
| `/branches/archived` | W-06 Archived rooms (catalogue) | built |
| `/discounts`, `/discounts/:id`, `/discounts/new` | W-07 Premium discounts, package panel, D-06 end package (discounts) | built |
| `/subscription` | W-10 Partner network (subscription) | built |
| `/subscription/return` | W-11 Payment result (subscription) | built |
| `/profile` | W-09 Profile (profile) | placeholder |
| `/ratings` | W-08 Ratings (ratings) | placeholder |
| `/room-search` | W-12 Room search (catalogue) | placeholder |
| `/dev/tokens`, `/dev/checkout`, `/dev/receipt` | Token sheet, sample payment page, sample receipt | development only |

## Modules

| Module | Services call | Notes |
|---|---|---|
| `auth` | `/auth/login`, `/auth/refresh`, `/auth/logout`, Google sign-in address | Sign-in messages: 401 wrong details, 403 not activated, 423 locked, 5xx unavailable |
| `bookings` | `/bookings` (paged, by tab, search, branch), counts, approve, cancel, archive | Payment states: held, paid to you, refund pending / failed / refunded |
| `catalogue` | `/branches`, `/cities`, rooms (paged), archive, archived rooms, photos | Room rules (name, numbers) in `ui/rules.ts` with tests |
| `discounts` | `/discount-packages` (paged; active list), one, create, update, end, room choices | One package per room; the room form takes active packages from here |
| `subscription` | `/subscriptions/partner-network`, payments, checkout, checkout result | Renewal reminder from 30 days before the end; renewing adds a year after the current end |
| `profile`, `ratings` | not yet | |

API paths are guesses until the backend agrees them; the sample backend (`dev/mockApi.ts`) answers all of them.

## Headless components

Each is a hook with the behaviour plus a default component with our look; screens use the default component.

| Component | Behaviour |
|---|---|
| `PagedTable` | Loads pages by cursor (`{ items, nextCursor }`), loads more at the end of the list; table on wide screens, cards on phones |
| `ConfirmDialog` | Open, wait while the action runs, keep the error if it fails; native `<dialog>` |
| `MultiSelect` | Filter, toggle, select all / clear; the caller keeps the chosen values |
| `ImageUploader` | Pick, drag to order, cover, descriptions, size and type limits |

## Shared UI (`shared/ui`)

- **Buttons**: `Button` (variants accent, primary, secondary, danger, ghost, quiet; sizes medium and small),
  `buttonClassName` for links that look like buttons, `ArchiveButton`, `IconButton`, `CopyButton`.
- **Fields**: `TextField` (counter, prefix / suffix such as ¥ or %), `TextAreaField`, `SelectField`, `SearchField`
  (with its own clear button).
- **Page parts**: `PageHeader`, `Breadcrumbs`, `Tabs`, `FactList`, `RoomThumb`, `EmptyState`, `PageMessage`
  (full-page message), `SidePanel` (+ `SidePanelActions`), `LoadingText`, `Alert`, `NoticeCard`, `InlineNote`,
  `Card`.
- **Status**: `StatusMark` (tick, clock, cross, bar, ring, "!"), always next to a word.
- **Brand and pictures**: `BrandLockup`, `NorenMark`, `pictures.tsx` (20 small pictures for notices, messages and
  empty states), `icons.tsx` (line icons for buttons and facts).

## Rules every screen follows

- Colours, sizes and radii come from `tokens.css`; no raw colour values in components (one exception: the Google
  logo colours on the sign-in button).
- One indigo (`accent`) button in view at most: the main action. Saving uses ink (`primary`); actions that can't be
  undone use `danger` and ask first, naming the thing ("Archive Deluxe twin?").
- Cancel in a form is the underlined `ghost` button; leaving with unsaved typing asks "Discard your changes?".
- Every status is a mark and a word; every notice, full-page message and empty state has a picture.
- Every screen has its loading, empty and error states; errors say what to do next, and keep what was typed.
- Text links in a sentence keep the text's weight; links that are the action are semi-bold.
- Small targets grow to 44px on touch screens; fields use 16px text so phones don't zoom.
- Styles live next to their component in `Name.module.css` (CSS Modules).

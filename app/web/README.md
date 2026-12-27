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
npm run dev:live          # sign-in and profile from the account service on localhost:8081, sample backend for the rest
npm run dev:live-catalogue # the same, plus branches, rooms and discounts from the catalogue service on localhost:8082
```

Sample backend (`dev:mock`): sign in with `reception@sakurastay.jp` / `sakura-demo`. Data resets on reload, except
the Partner network subscription, which is kept for the session because paying leaves the page. Useful switches in
the browser console, then reload:

- `sessionStorage.setItem('mock-api-empty', '1')`: a new provider with no category, branches, rooms, packages or bookings.
- `sessionStorage.setItem('mock-partner-start', 'none' | 'active' | 'ending' | 'expired')` and
  `sessionStorage.removeItem('mock-partner-network')`: Partner network states.
- `sessionStorage.setItem('mock-google', '1')`: the profile of a Google account (no password).
- `sessionStorage.setItem('mock-latency', '4000')`: every answer takes 4 s, to look at loading states.
- `sessionStorage.setItem('mock-fail', '/providers/me')`: the profile fails to load, to look at the error state.
- `sessionStorage.setItem('mock-down', '/bookings')`: every address starting with this answers 503, to look at the
  "Back in a moment" state (`/search` for room search, `/auth/login` for sign-in).
- `sessionStorage.setItem('mock-search-partial', '1')`: room search says some results are missing.
- `sessionStorage.removeItem('mock-api-signed-in')` while signed in, then open another page: the session has run out.
- On Profile, the phone number `+81 90 0000 0000` gets the "already used" answer; a second
  country change is refused for two months.
- Continue with Google opens `/dev/google`, which stands in for Google: pick a known account, or a new one to finish
  signing up. The phone number `+81 90 0000 0000` gets the "already used" answer.

Checks (CI runs the same on every push to `main`, `develop`, `feat/**` and on pull requests, see
`.github/workflows/web.yml`):

```bash
npm run typecheck && npm run lint && npm run format:check && npm test && npm run build
```

On Windows, if Git checks files out with CRLF line ends, `format:check` lists every file. Use
`npx prettier --check --end-of-line auto src` instead.

Design reference: `/dev/tokens` (development builds only) shows every colour with its contrast, type, control
sizes, buttons by job, status marks, icons, fields, notices, full-page messages, empty states and shared parts.

## Container

The image builds the app and serves it with nginx, which also forwards `/api` and the Google sign-in addresses to the
gateway. The gateway's address is read when the container starts, so one image fits every machine.

```bash
docker build -t provider-web app/web        # from the repository root
docker run -p 8088:8080 -e GATEWAY_URL=http://192.168.1.14:8080 provider-web      # http://localhost:8088
```

- `GATEWAY_URL` has no slash at the end. Use an IP address or a DNS name: nginx doesn't read `/etc/hosts`, so Docker's
  `extra_hosts` names don't work.
- The HTTPS ingress in front must set `X-Forwarded-Proto` itself and keep the `Host` header. The account service builds
  Google's return address from them, and its refresh cookie needs HTTPS (browsers also accept it on `localhost`).
- `ACCOUNT_FRONTEND_ORIGIN` and `ACCOUNT_FRONTEND_CALLBACK` in the account service must use the address people open.
- Files in `/assets` have a hash in their name and are cached for a year; every other address is checked on each visit.

`node docker/check-image.mjs` (in `app/web`) runs the image next to a stand-in gateway and checks all of this. CI does
the same on every change.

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
  errors into `HttpError` with the status, so hooks can say what happened in plain words. The message comes from
  `message` or, for Spring's ProblemDetail, `detail`; `fieldErrors()` reads `errors: [{ field, message }]` so forms
  show a server error under the right field.

## Folders

```
src/
  main.tsx        Starts the app (and the sample backend in mock mode)
  app/            Shell: top bar, menu, account menu, renewal notice, sign-in guard (keeps the full address), routes, providers
  pages/          One file per route; places a module's screen
  modules/        One folder per feature, each with ui/ hooks/ services/ and an index.ts (its public parts)
  headless/       Reusable behaviour (a hook) with a default look; never calls the backend
  shared/
    config/       urls.ts: every API path in one place
    http/         httpClient.ts, and temporary.ts: which errors may pass if tried again (network, 5xx, 408, 425, 429)
    stores/       session (Zustand, token in memory) and the TanStack Query client
    styles/       tokens.css (every colour, size, radius, shadow, timing) and base.css (fonts, reset)
    ui/           Shared look: buttons, fields, messages, logo, pictures, icons, panels (list below)
    format.ts     Dates, money and counts in en-GB through Intl
  dev/            Token sheet, sample backend, sample payment, receipt and Google pages (development builds only)
```

## Routes and screens

| Route                                                         | Screen (module)                                                                                                                              | Status           |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `/sign-in`                                                    | F-01 Sign in, email or phone + password, Continue with Google (auth)                                                                         | built            |
| `/register`                                                   | F-02 Register (auth)                                                                                                                         | placeholder      |
| `/bookings`, `/bookings/:id`                                  | W-01 Bookings tabs and search, W-02 booking panel: approve, cancel, archive (bookings); getting-started list for a new provider (onboarding) | built            |
| `/branches`                                                   | W-03 Branches, D-07 add branch (catalogue)                                                                                                   | built            |
| `/branches/:id`                                               | W-04 Branch rooms, D-07 edit branch, D-04 archive room (catalogue)                                                                           | built            |
| `/branches/:id/rooms/new`, `/branches/:id/rooms/:roomId/edit` | W-05 Room form (catalogue)                                                                                                                   | built            |
| `/branches/archived`                                          | W-06 Archived rooms (catalogue)                                                                                                              | built            |
| `/discounts`, `/discounts/:id`, `/discounts/new`              | W-07 Premium discounts, package panel, D-06 end package (discounts)                                                                          | built            |
| `/subscription`                                               | W-10 Partner network (subscription)                                                                                                          | built            |
| `/subscription/return`                                        | W-11 Payment result (subscription)                                                                                                           | built            |
| `/profile`                                                    | W-09 Profile (profile); a country change is confirmed at Save                                                                                | built            |
| `/ratings`                                                    | W-08 Ratings (ratings)                                                                                                                       | placeholder      |
| `/room-search`                                                | W-12 Room search across all providers; the search is kept in the address (catalogue)                                                         | built            |
| `/room-search/providers/:providerId`                          | W-13 One provider's rooms, ratings and comments (catalogue)                                                                                  | built            |
| `/auth/callback`, `/register/complete`                        | Return from Google, F-05 Complete Google sign-up (auth)                                                                                      | built            |
| any other address                                             | S-01 Page not found                                                                                                                          | built            |
| `/dev/tokens`, `/dev/checkout`, `/dev/receipt`, `/dev/google` | Token sheet, sample payment page, sample receipt, sample Google page                                                                         | development only |

## Modules

| Module         | Services call                                                                                                                                     | Notes                                                                                                                                                                                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth`         | `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/countries`, Google sign-in address, `/auth/sso/exchange`, `/auth/sso/register`             | Sign-in messages: 401 wrong details, 403 not activated, 423 locked, 429 too many requests, 5xx unavailable. Email, phone and password rules (PP-REG-M01 to M03) in `ui/rules.ts` with tests; `PasswordRules` checklist                                                                              |
| `bookings`     | `/bookings` (paged, by tab, search, branch), counts, approve, cancel, archive                                                                     | Payment states: held, paid to you, refund pending / failed / refunded                                                                                                                                                                                                                               |
| `catalogue`    | `/catalogue/{JP,KR}/…`: branches, cities (`markets`), rooms, archived rooms; photos (sample only, #131); `/search/rooms`, `/search/providers/:id` | The service keeps the countries apart: lists ask both and are joined, a branch's country is looked up from them. A branch's room numbers and cover come from its room list. Room rules (name, numbers) in `ui/rules.ts` and search rules (dates, 30-night limit) in `ui/searchRules.ts`, with tests |
| `discounts`    | `/catalogue/{JP,KR}/policies` (list, create, update; ending is `active` false), `/policies/{id}/rooms`, and the branch and room lists             | A package is for rooms in one country, one package per room. `PUT /policies/{id}/rooms` sets all its rooms at once. A name in use and a change to an ended package are refused (409). The room form takes the country's packages from here                                                          |
| `subscription` | `/subscriptions/partner-network`, payments, checkout, checkout result                                                                             | Renewal reminder from 30 days before the end; renewing adds a year after the current end                                                                                                                                                                                                            |
| `onboarding`   | none of its own: `bookings`, `profile` and `catalogue`                                                                                            | The getting-started list above Bookings for a new provider: category, first branch, rooms. Gone once they are done or a booking has come                                                                                                                                                            |
| `profile`      | `/providers/me` (get, save), logo (upload, remove), country (moves the account's shard)                                                           | One Save for fields, logo and country (a country change asks first, then moves the account); The email can't be changed; Google accounts have no password. Shows the Partner network summary from `subscription`                                                                                    |
| `ratings`      | not yet                                                                                                                                           |                                                                                                                                                                                                                                                                                                     |

API paths are guesses until the backend agrees them; the sample backend (`dev/mockApi.ts`) answers all of them.

## Headless components

Each is a hook with the behaviour plus a default component with our look; screens use the default component.

| Component       | Behaviour                                                                                                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PagedTable`    | Loads pages by cursor (`{ items, nextCursor }`), loads more at the end of the list; after a failed next page it stops loading on scroll and offers Try again under the rows; table on wide screens, cards on phones |
| `ConfirmDialog` | Open, wait while the action runs, keep the error if it fails; native `<dialog>`                                                                                                                                     |
| `MultiSelect`   | Filter, toggle, select all / clear; the caller keeps the chosen values                                                                                                                                              |
| `Combobox`      | A search box for one choice from a very long list (cities): best matches first, 50 at a time, keyboard; typing lets go of the earlier choice                                                                        |
| `ImageUploader` | Pick, drag to order, cover, descriptions, size and type limits; `replace` for one-image use (the profile logo draws its own tile with the hook)                                                                     |

## Shared UI (`shared/ui`)

- **Buttons**: `Button` (variants accent, primary, secondary, danger, ghost, quiet; sizes medium and small),
  `buttonClassName` for links that look like buttons, `ArchiveButton`, `IconButton`, `CopyButton`. Picking a file is its own type: small outline with `UploadIcon`.
- **Fields**: `TextField` (counter, prefix / suffix such as ¥ or %), `TextAreaField`, `SelectField`, `SearchField`
  (with its own clear button).
- **Page parts**: `PageHeader`, `Breadcrumbs`, `Tabs`, `FactList`, `RoomThumb`, `EmptyState`, `PageMessage`
  (full-page message), `MessagePage` (the same outside the signed-in layout), `SidePanel` (+ `SidePanelActions`), `LoadingText`, `Alert`, `NoticeCard`, `InlineNote`,
  `Card`.
- **Value box**: `ValueBox`, a value shown in the shape of a field but not typed into (an email
  that can't be changed).
- **Links**: `PageLink` (goes to another page in the app: semi-bold words + chevron).
- **Form dialogs**: `useModalDialog` (open and close a native `<dialog>`) and `useAskBeforeClose` (Esc asks before
  typing is lost; Chrome's second Esc handled) for dialogs with fields.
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
- A page that crashes, or whose code can't be downloaded, shows `app/RouteError`. After a new release an open app
  reloads itself once, because the files of the old release are gone (`app/latePage.ts`).
- Every screen has its loading, empty and error states; errors say what to do next, and keep what was typed.
- Text links in a sentence keep the text's weight; links that are the action are semi-bold; links to another page
  in the app are `PageLink` (chevron), links that leave the app show the new-tab icon.
- One kind of action, one kind of control: a new kind gets a named type (in `shared/ui` and on the token sheet)
  before it is used.
- Where you are: indigo (word plus stripe) in the top bar, menus and status tabs; hover shows a grey stripe there.
  Borderless buttons hover with one grey fill (`--hover-fill`).
- Small targets grow to 44px on touch screens; fields use 16px text so phones don't zoom.
- Styles live next to their component in `Name.module.css` (CSS Modules).

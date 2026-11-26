# Provider Portal frontend: container diagram

The Provider Portal (PP) frontend is a group of three containers: a React single-page app (SPA) that runs in the receptionist's browser, and two nginx containers on Machine 3 that deliver the app and forward API calls to the backend. The diagram opens the SPA to show its components. It uses Ultimo headless components: feature modules provide the business screens, and headless components provide reusable behaviour that each module renders its own way. The backend appears as a single container group.

![Provider Portal frontend container diagram](frontend-container.drawio.svg)

Diagram file: [frontend-container.drawio.svg](frontend-container.drawio.svg)

## Containers

| Container | Responsibility | Technology |
|---|---|---|
| Provider Portal SPA | All receptionist screens. Runs in the browser | React, TypeScript, Vite |
| HTTPS ingress | Public entry point on Machine 3. Handles TLS and security headers, and balances the two web servers | nginx |
| Static web server (2 instances) | Serves the app files and forwards `/api` calls to the backend | nginx |

## Inside the app

| Group | Components | Role |
|---|---|---|
| App shell | App shell, Route config, Pages | Starts the app, lays out navigation, guards signed-in routes, and renders one page per route |
| Feature modules | profile, catalogue, discounts, bookings, ratings, subscription, auth | One module per feature. Each keeps its UI, hook and service in separate files |
| Headless components | ImageUploader, MultiSelect, ConfirmDialog, PagedTable | Reusable behaviour with a default UI. They receive data and actions as props and never call the backend |
| Shared | URL config, HTTP client, State stores, Common UI | API paths, one HTTP client for all requests, global state, and reusable display elements |

Only module services call the backend, through the shared HTTP client. Logos and room photos are also loaded through the API. UI files get data and actions from hooks, and hooks reach global state through the state stores.

## Feature modules

| Module | Screens | Backend path | Backend service |
|---|---|---|---|
| profile | Company profile, country and logo | `/api/providers` | Identity & Profile |
| catalogue | Branches, rooms, images, amenities and room archive | `/api/branches`, `/api/rooms` | Catalogue & Search |
| discounts | Discount packages and the rooms they apply to | `/api/discount-packages` | Catalogue & Search |
| bookings | Booking lists with newest pending first, approve, cancel and archive | `/api/bookings` | Booking |
| ratings | Rating statistics and comments from CP | `/api/ratings` | Ratings |
| subscription | PMS subscription status and payment | `/api/subscriptions` | Subscription |
| auth | Register, activate, sign in with email, phone or Google, sign out | `/api/auth` | Identity & Profile |

## Headless components

Each headless component is reused by at least two modules. The diagram shows two uses of each.

| Component | Type | Used by | Props it receives |
|---|---|---|---|
| ConfirmDialog | Common element | bookings, catalogue, discounts | Message, confirm label, action |
| MultiSelect | Common element | catalogue, discounts | Options, selected values, change handler |
| PagedTable | Business component | bookings, catalogue, ratings | Page loader, columns or row template, row actions |
| ImageUploader | Business component | profile, catalogue | Images, file limit, upload and reorder handlers |

## Outside the frontend

| System | Used for |
|---|---|
| PP backend | Container group: services on Machines 1–2, behind the API gateway on Machine 4. All `/api` calls go to it |
| Google Identity | Google sign-in page for single sign-on |
| Stripe Checkout | Hosted payment page for the PMS subscription |

## Design notes

**Layers.** Each module separates UI, hook and service files (FE-L01–L04). Global state lives in the shared state stores and is reached through hooks (FE-L05). All requests go through one HTTP client that supports GET, POST, PUT, PATCH and DELETE (FE-S03).

**Headless components.** Two common elements (ConfirmDialog, MultiSelect) and two business components (PagedTable, ImageUploader) hold behaviour in a hook. Each module renders them with its own layout (FE-U01, FE-U02).

**Security.** The access token stays in memory and never in local storage. The refresh token is an HttpOnly cookie. Card details are entered only on Stripe's hosted page. The app is served from one origin through the ingress.

**Deployment (Milestone 2).** The HTTPS ingress and the two web servers run on Machine 3, and the SPA runs in the receptionist's browser. The backend services run on Machines 1–2, with the API gateway on Machine 4.

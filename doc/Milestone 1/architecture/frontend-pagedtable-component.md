# Provider Portal frontend — PagedTable component diagram

![PagedTable component diagram](frontend-pagedtable-component.drawio.svg)

## Components

| Component | Responsibility |
|---|---|
| PagedTable UI | Connects the reusable hook to customizable views and caller-supplied templates. |
| Table Renderer | Renders rows, columns and action slots using stable row IDs. |
| Controls & Feedback | Presents pagination, loading, empty and error states and a read-retry action. |
| usePagedTable | Coordinates page loads and row actions via module-supplied callbacks. |
| Table State & Request Guard | Holds local query, page, rows, loading/error state, request generation and busy rows. Rejects stale reads and prevents duplicate in-flight row actions. |

## Communication and boundaries

Feature modules (`bookings`, `catalogue`, `ratings`) supply typed page loaders, templates and permitted action callbacks. UI reads state and dispatches events through the hook; the hook invokes callbacks. Feature hooks delegate API operations to their services, which use the shared HTTP client. Requests follow the existing same-origin HTTPS REST path through the nginx ingress, web server and PP backend gateway. PagedTable has no API service of its own and does not communicate with Kafka or a database. Authentication and authorization remain with the existing shared client and backend. Table state is local; application-wide state remains in the shared stores.

## Representative workflows and edge cases

- **Bookings:** show newest pending bookings first across pages, and support approve, cancel and workflow archive via the consuming module. The backend controls sorting, authorization and state transitions. Archive is not cancellation.
- **Catalogue / ratings:** supply different columns, row templates and actions, without changing reusable table behavior. Ratings are partner-calculated and retrieved through the ratings module.
- **Read timeout / stale response:** expose read retry, reset pagination on query changes, and discard results from obsolete requests; abort obsolete reads where supported.
- **Repeated or uncertain mutation:** disable the busy row while its action is in flight. On timeout, reconcile the authoritative booking state through the feature module before retrying; do not assume success or failure. Backend idempotency is separate from UI protection.
- **Empty page / scope change:** show an empty state; after a successful archive/delete, refresh and fall back to a preceding valid page if needed. Clear rows and invalidate reads when provider/session scope changes.

## Requirement coverage

| Requirement | Evidence |
|---|---|
| ARCH-D03–D06 | Focused internals, explicit boundaries, named receiving elements, technologies and communication paths consistent with the frontend container diagram. A matching business-domain diagram is still required. |
| FE-L01–L05 | Separate rendering, hook behavior and module-owned API access; local state is distinct from global stores. |
| FE-M01–M03, FE-U01–U02 | Reusable behavior and replaceable views shared by multiple modules; full Ultimo coverage also depends on ImageUploader, ConfirmDialog and MultiSelect in the container design. |
| PP-ROOM-M02; PP-BOOK-S01/S02; PP-MONEY-S01 | Supports booking list and action presentation; backend retains domain decisions and authoritative records. |
| PP-ROOM-S01–S06/M01; PP-RATING-S01/M01/U01/U02 | Supports catalogue and rating consumers; backend owns resource rules and partner communication. |

## Quality-attribute trade-offs

| Attribute | Two advantages | Two limitations |
|---|---|---|
| Maintainability | Centralized paging/error behavior; isolated presentation. | Shared hook changes affect multiple modules; generic callbacks require consistent contracts. |
| Extensibility | Configurable columns/templates; optional actions and loaders. | Unusual screens may need custom adapters; over-generalization increases complexity. |
| Resilience | Stale read protection; read retry and busy-row guards. | Network errors still interrupt data access; uncertain mutations need backend reconciliation. |
| Scalability | Bounded page sizes; backend pagination avoids loading all rows. | Concurrent users still load backend services; server-side ordering/indexing is required. |
| Security | Centralized authenticated transport; no direct API access in shared views. | Client-side locks are not authorization; server must enforce provider scope and permissions. |
| Performance | Bounded rendered rows; obsolete reads can be cancelled. | Each page needs a network request; complex custom renderers may increase rendering cost. |

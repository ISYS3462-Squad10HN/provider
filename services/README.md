# Backend Services

| Service | Scope |
| --- | --- |
| [`gateway`](./gateway/README.md) | The web app's one entry point: routes, token check, request limits (`BE-U04`–`BE-U08`). |
| [`discovery`](./discovery/README.md) | Registry where the running services are found (`BE-U06`). |
| [`account`](./account/README.md) | Registration (`PP-REG-U01`–`PP-REG-U03`), login (`PP-LOGIN-U01`–`PP-LOGIN-U04`, `PP-LOGIN-U06`), and profile management (`PP-PROFILE-U01`–`PP-PROFILE-U02`). Keep account identity, shard routing, and lifecycle in one bounded context. |
| `provider-property` | Store provider-uploaded property data. Detailed fields, upload handling, and API contract remain unspecified. |
| `booking` | Provider-owned reservations and receptionist approval. Booking workflows are outside the filtered requirements; confirm cross-service behavior against the shared API contract before implementation. |

Create each service with only `src/main/java` and `src/main/resources`; do not copy demo files from `template`.
Add build files, tests, and runtime configuration when implementation begins.

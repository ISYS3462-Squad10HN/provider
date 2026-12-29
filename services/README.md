# Backend Services

| Service | Scope |
| --- | --- |
| [`gateway`](./gateway/README.md) | The web app's one entry point: routes, token check, request limits (`BE-U04`–`BE-U08`). |
| [`discovery`](./discovery/README.md) | Registry where the running services are found (`BE-U06`). |
| [`account`](./account/README.md) | Registration (`PP-REG-U01`–`PP-REG-U03`), login (`PP-LOGIN-U01`–`PP-LOGIN-U04`, `PP-LOGIN-U06`), and profile management (`PP-PROFILE-U01`–`PP-PROFILE-U02`). Keep account identity, shard routing, and lifecycle in one bounded context. |
| [`provider-property`](./provider-property/README.md) | Branches, rooms, photos, daily availability and Premium discount packages, split by country (Japan, South Korea). Answers the Customer Portal's room searches over Kafka. |
| `booking` | Coming with #106 and #109: quotes, reservations, and the receptionist's confirm or reject. |
| [`subscription`](./subscription/README.md) | The yearly Partner network payment through Stripe's test mode, the paid year and past payments (`PP-PMS-S01`). |

## Add a service

Start with the layout of `account` or `provider-property`: its own folder with `pom.xml`, `Dockerfile`, `README.md`, `src/main` and `src/test`, and its own database. Then:

1. Register it so the gateway finds it, see [discovery](./discovery/README.md#register-a-service).
2. Add its route to the [gateway](./gateway/README.md#routes).
3. Add its tests to [`maven.yml`](../.github/workflows/maven.yml).

# Discovery

The service registry (Eureka, BE-U06). Each running service registers its name and address here, and the gateway looks them up to route requests.

## Run

From the repository root:

```sh
EUREKA_PASSWORD=<password> mvn -f services/discovery/pom.xml spring-boot:run
```

| Setting | Default | Meaning |
| --- | --- | --- |
| `EUREKA_PASSWORD` | none | Required, the registry doesn't start without it. Letters and digits only, because it becomes part of an address |
| `EUREKA_USER` | `roomscanner` | User name for the services |
| `DISCOVERY_PORT` | `8761` | Port |

`http://localhost:8761` shows what is registered, after signing in with the same user and password.

## How it behaves

- **Only our services get in.** Registering and reading both need the password. Only `/actuator/health` is open.
- **A stopped service disappears** within about half a minute of its last sign of life. Until then the gateway tries another copy for reads.
- **Self-preservation is off.** With only a few services, one stopping would look like a network failure to Eureka, and it would keep the dead one listed.
- **When the registry itself is down**, the gateway keeps the last list it read.

## Register a service

Add `spring-cloud-starter-netflix-eureka-client` (Spring Cloud `2026.0.1`) and:

```yaml
eureka:
  client:
    service-url:
      defaultZone: http://${EUREKA_USER:roomscanner}:${EUREKA_PASSWORD}@${EUREKA_HOST:localhost:8761}/eureka/
  instance:
    prefer-ip-address: true
    lease-renewal-interval-in-seconds: 5
    lease-expiration-duration-in-seconds: 15
```

The name is `spring.application.name`. The gateway expects `account` and `provider-property`.

## Test

`mvn -f services/discovery/pom.xml test`

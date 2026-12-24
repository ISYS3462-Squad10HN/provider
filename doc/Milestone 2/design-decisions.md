# Design decisions

The rules the Provider Portal SRS (v1.3) and the Common Requirements (v1.1) leave to the team, with our reasons. Update this file in the same pull request that changes a rule.

| Topic | Requirement | State |
|---|---|---|
| [Account shard key](#account-shard-key) | PP-REG-U03, PP-LOGIN-U03, PP-LOGIN-U04, PP-PROFILE-U02 | Built in the account service |
| [Account lockout](#account-lockout) | PP-LOGIN-M02 | Built in the account service |
| [Premium discount](#premium-discount) | PP-DISCOUNT-S01, PP-DISCOUNT-S02 | Packages built in the catalogue service; pricing agreed, waits for the booking service |
| [Rate limits](#rate-limits) | BE-U04 | One limit built; the gateway limits come with #99 |

## Account shard key

**Decision:** accounts are sharded by the provider's **country of residence**.

| Country | Shard |
|---|---|
| Japan (`JP`) | `shard-0` |
| South Korea (`KR`) | `shard-1` |
| Any other country | `shard-0` |

A separate directory database, which is not sharded, stores each provider's shard and keeps emails, phone numbers and Google identities unique across both shards.

**How login finds the shard:** the service looks up the email or phone in Redis (kept for 30 minutes, stored as a hash). If it isn't there, it asks the directory. Then it reads only that one shard. If a Redis entry is out of date, it is dropped and the directory is asked again. Finding the shard never counts as signing in: the password is still checked.

**Changing country:** the account is copied to the new shard, the directory is switched to it, and the old copy is deleted. If the delete fails, it is tried again at a later lookup. A provider can change country once every two months; an earlier try gets `409` with the date it is allowed.

**Why country:**
- Every account has one from registration, for Google sign-ups too.
- It rarely changes. An email or phone can change, and an account has both, so neither works as the only key.
- It matches how rooms are split: the catalogue is sharded by the country of the branch.

**Limits we accept:**
- The shards can be uneven, because every country other than South Korea goes to `shard-0`. We only serve Japan and South Korea in this milestone.
- Almost every account request needs the directory (only a login that Redis can answer doesn't), so it has to stay available. When it isn't, a circuit breaker answers `503` quickly instead of waiting.
- Adding a shard means changing the country list and moving the accounts.

Code: `ShardResolver`, `AccountDirectoryServiceImpl`, `JdbcAccountRepository.changeCountry` in `services/account`.

## Account lockout

**Decision:** five wrong passwords within 60 seconds lock the account for **five minutes**.

| Rule | Value |
|---|---|
| What is counted | Wrong passwords per account. Email and phone attempts add up to one count |
| Window | Any 60 seconds: each wrong password is checked against the four before it |
| Lock | 5 minutes. Attempts during the lock don't make it longer |
| Recovery | Automatic when the five minutes are over. The count then starts again from zero |
| Correct password | Clears the count (during a lock it is refused too) |
| Answer | `401` "Invalid credentials", the same as for a wrong password |

**What isn't affected:** Google sign-in, and sessions that are already open.

**Why:**
- Five minutes makes guessing slow (about 60 tries an hour) but a receptionist who mistyped can work again soon without calling anyone.
- The same answer for both cases doesn't tell an attacker that the account exists. The sign-in page explains that a refused sign-in can also be a pause after several wrong tries.
- The count and the lock are in Redis, so they hold for every instance of the service.

**Limits we accept:**
- Someone who knows a provider's email can lock that account on purpose. The short lock limits the harm.
- There is no manual unlock.

Code: `AuthServiceImpl.login`, `RedisLoginSecurityRepository` in `services/account`.

## Premium discount

### Calculation

The discount is a percentage off the whole stay, for Premium customers, on rooms that have a package:

```
subtotal = nightly price × nights × rooms
discount = subtotal × percentage ÷ 100, rounded once, half up, to the currency's smallest unit
total    = subtotal − discount
```

Example: ¥14,995 × 3 nights × 2 rooms = ¥89,970. With 15% off, the discount is ¥13,495.5, rounded to ¥13,496. The customer pays ¥76,474.

- Yen and won have no smaller unit, so they round to whole yen and won. US dollars round to cents.
- A room has at most one package, so discounts never add up.
- The web app shows a Premium price per night as a guide. The quote for the whole stay is the price that counts.

### When a customer qualifies

It is decided when the Booking service issues the **quote**, before the customer pays. Both must be true at that moment:

1. The Customer Portal says the customer is Premium and the membership hasn't ended.
2. The room's package is running: active, and today is between its start and end dates, in the time zone of the room's country. The date of the stay doesn't matter.

The quote expires at its normal time or when the membership ends, whichever is earlier. The customer has to pay before it expires; at the exact expiry time it is too late and a new quote is needed. Asking again with the same request returns the same quote.

Bookings that come from the other squad through the shared PMS never get this discount.

### Changing or ending a package

| | What happens |
|---|---|
| Quotes that haven't expired | Keep their price and discount until they expire |
| Bookings already made | Keep their price. The booking stores the package, percentage and amounts it was made with |
| New quotes | Use the package as it is now |
| Rooms, after a package ends | Go back to the normal price. They still show the ended package until another one is chosen |

An ended package can't be started again; the provider creates a new one.

**Why:** a customer never pays a price other than the one they accepted, and a provider can change a package without checking existing bookings. Rounding once on the total, not per night, keeps the amount the same however many nights or rooms are booked.

Agreed with the Customer team in the `api-contract` repository: issue #24, pull request #41, and `API contracts/m2-contract-decisions.md`.

## Rate limits

Built now, in the account service:

| Scope | Limit | Window | Over the limit |
|---|---|---|---|
| Sending the activation email again, per email address | 3 emails | 1 hour, starting at the first | No email is sent. The answer is the same as always, so it doesn't show whether the account exists |

Wrong passwords have their own rule, see [Account lockout](#account-lockout).

**Not built yet:** limits on requests entering the system (BE-U04). They belong in the API gateway (#99), the one place every request passes through. The scope, limit, window and answer will be recorded here when the gateway is added. The web app already treats `429` as "try again soon": it keeps the user signed in and keeps what they typed.

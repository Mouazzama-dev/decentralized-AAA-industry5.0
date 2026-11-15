# SMART-E — Decentralized AAA integration handoff

Paste this into a new session to give context. It describes my component, the
layers I integrate with, the decisions taken, and what is still open.

## Who / what

- I'm a Masters student on the SMART-E project (Prof. Distefano, UniMe). My
  component is the **Decentralized AAA layer** for an industrial IoT platform.
- Stack: **Veramo** (DIDs + Verifiable Credentials), **Sepolia** (Ethereum
  testnet, anchoring), **MongoDB**, Node/Express backend.
- AAA = **Authentication** (DID resolution), **Authorization** (VC verify:
  operator may do action X on device D, not expired), **Accounting**
  (hash + batch + anchor audit records on-chain, tamper-evident).
- Multi-factory: `FactoryRegistry.sol` deployed on Sepolia is the trust root;
  each factory's admin DID chains to a Platform Root DID.

## The platform I plug into (Stack4Things / S4T)

S4T is an OpenStack-based IoT platform. Key components (from the team's diagram):
- **Keystone** — OpenStack central identity, issues JWT tokens, holds the
  service catalog. Tightly coupled: `iotronic-conductor` (board registration),
  `ca_service` (issues agent TLS certs tied to Keystone identity), Horizon, and
  `rabbitmq-setup` all depend on it. "Keystone and the CA work together."
- **iotronic-conductor** — REST API, owns board registration.
- **lightning-rod** — agent on each physical board; publishes telemetry,
  applies commands.
- **Eclipse Ditto** — digital twin layer (MongoDB event journal). Has its **own**
  access control: `policies` = who may read/write which JSON path; `gateway`/
  `nginx:8090` authenticate callers. This is a SECOND authz surface, separate
  from Keystone and from my device-action authz.
- **RabbitMQ** — AMQP broker; also carries the `s4t.audit` event stream.

## Teammates' layers

- **Mohsen** — automation / rule engine on **Horizon** (Django dashboard), plus
  the **Audit Log API** (port 8890: `/audit/events`, SSE `/audit/stream`,
  WS `/audit/ws`, `s4t.audit` queue). Rule engine reads twin values every 5s,
  fires actions; sensitive actions have an "awaiting approver" state. He is
  also extending the executor's automated actions.
- **Hédi** — executor (runs `board.action`, `plugin.inject`, etc. on boards),
  plus a Federator / super-broker for cross-site (Milano/Messina) discovery.

## Integration model (decided direction)

1. **Authorization (device actions):** Mohsen's rule engine, when a sensitive
   action needs approval, calls my `POST /authorization/check` instead of (or in
   addition to) a human click. `authorized:true` → Hédi's executor runs it.
2. **Accounting:** Mohsen's audit log is designed FOR my layer — his API doc
   literally says "you hash these records." I consume `s4t.audit` (or
   `/audit/events/{id}` for exact bytes), hash, batch, and anchor on Sepolia.
3. **Identity vs Keystone — the open architectural question (see below).**

## My current API surface (backend/routes)

- `POST /authorization/check` → `{credential, operatorDid, machineDid, action}`
  returns `{authorized, reason}`. Core decision endpoint. Offline VC verification
  fallback via MongoDB-cached DID docs; checks issuer trust, operator/machine
  match, allowedActions, (expiry).
- `POST /permit/issue`, `POST /permit/verify` — VC lifecycle.
- `POST /audit/event`, `GET /audit/pending`, `GET /audit/all` — my audit side.
- `identity`, `factoryRegistry`, `action`, `batch`, `test` routes.
- I have a working admin dashboard (register/approve operators, register devices
  multi-factory, issue VCs binding operator↔device↔actions↔expiry, view audit).

## OPEN DECISION 1 — Keystone: replace vs layer vs federate

Mohsen wants to **replace** Keystone with decentralized identity ("that's the
project objective", "easy swap"). I argued **layer after** Keystone. The "easy
swap" is wrong — Keystone is wired into conductor, the CA, and the catalog.

Three options, I'm recommending **Option C (federate)**:
- **A. Layer after** — Keystone authN, my AAA authZ. Low risk; doesn't satisfy
  "decentralized identity" objective.
- **B. Replace Keystone** — maximal decentralization; breaks CA + catalog;
  undeliverable in the timeline.
- **C. Federate (recommended)** — DID/VC is the **source of truth**; my layer
  verifies, then maps the identity into Keystone via its federated/external-IdP
  mechanism so Keystone still mints the JWT that conductor/CA expect. Genuinely
  decentralized root of trust, nothing downstream breaks. (Mohsen found an
  article on "blockchain + OpenStack Keystone identity" — likely describes this.)
- Also clarify: does "permissions through blockchain" mean **device actions**
  (my current design) or **twin-data policies** (Ditto's `policies`)? Different
  surfaces.

## OPEN DECISION 2 — Horizon / dashboard move

Professor requires everything inside **Horizon** as one centralized dashboard.
Agreed direction:
- Backend + APIs stay as-is.
- **MongoDB stays mine, as its own Docker container** alongside the stack
  (Mohsen confirmed "add your DB as a service"). Do NOT migrate into iotronic-db
  (MariaDB).
- The **UI** becomes a Horizon (Django) panel that calls my Node APIs. Rebuild
  the view layer only; backend/data model survive.

## API gap to close (for Horizon's approval panel)

`/authorization/check` currently requires the caller to pass the VC + DIDs.
Horizon only knows `operator_name` (Keystone username), `machine_name`/UUID,
and `action`. Needed: a `POST /authorization/check-by-name` wrapper that
resolves name→DID, fetches the stored VC, runs existing `checkAuthorization`.
Plus a `keystone_username ↔ operatorDid` and `board_uuid ↔ machineDid` lookup
table, and a `GET /permit?operator=<did>` list endpoint for the UI.

## Logistics / blockers

- Need repo access: `github.com/SmartE-Unime-proj/s4t` (`new_functionalities`
  branch) — ask Prof. Giuseppe to add my GitHub username.
- Everything must run via **Docker Compose** (Giuseppe's requirement) —
  containerize Node backend + Mongo into the team compose stack.
- I'm graduating and leaving UniMe ~25 Nov, then ~3 months away (job in NL).
  Handover risk is real — favour the lower-effort, deliverable integration path.

## What I want help with

(Fill in per session — e.g. "draft the check-by-name endpoint", "design the
Keystone federation mapping", "build a diagram of Option C", "write the Horizon
panel", "plan the Docker Compose integration".)

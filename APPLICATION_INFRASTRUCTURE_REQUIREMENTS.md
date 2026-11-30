# Application Infrastructure Requirements: CIABOC RVM & VMM

**Application:** CIABOC Reception, Visitor Management & Vehicle Movement Management (RVM & VMM)
**Prepared for:** Consolidated Lanka Government Cloud (LGC) tenant request
**Assessment date:** 2026-11-27
**Basis:** Source code, Dockerfiles, `docker-compose.yml`, `application.yml`, `pom.xml`, `package.json`, Flyway SQL migrations, nginx configuration and the NFC bridge. Branch `main` (PostgreSQL) is the production target. Branch `demo/mongodb-atlas` (commit `c51f166`) was also reviewed, because it is the branch currently checked out.

> **Legend.** **[C] Confirmed**: read directly from the code or configuration. **[E] Estimated**: an engineering estimate, with the reasoning given. **[Q] To confirm**: information that is missing and must come from the developers or stakeholders.
> No passwords, connection strings, keys or tokens appear in this report.

---

## 1. Application Overview

### 1.1 Name and purpose
**[C]** A secure front-desk and gate system for the Commission to Investigate Allegations of Bribery or Corruption (CIABOC). It covers:
- registering visitors and verifying their identity, including camera scans of ID cards and barcode decoding in the browser
- a signed, versioned acknowledgement for every visit (English, Sinhala and Tamil)
- routing each visitor to a host officer, who accepts, delays, redirects or declines, plus a daily queue-token system and a public token display
- device custody (visitors' devices held at reception)
- temporary visitor NFC cards, with server-signed (HMAC) data
- gate control: vehicle entry, exit and denial, plus flagging and blocking vehicles
- management dashboards (aggregate figures only)
- a tamper-evident audit log (a SHA-256 hash chain; the database enforces it as append-only)

### 1.2 Development team
**[Q]** Not recorded in the codebase. The git history shows a single committer. Confirm the owning team or vendor, the technical contact, and who supports the system after go-live.

### 1.3 Technology stack [C]

| Layer | Technology | Version (from code) |
|---|---|---|
| Frontend | React single-page app, built with Vite; React Router; `@zxing` barcode decoding | React 18.3.1, Vite 5.4.11, React Router 6.28.0 |
| Frontend web server | nginx serves the static SPA and reverse-proxies `/api/` | `nginx:1.27-alpine` |
| Frontend build | Node.js | `node:20-alpine` (build stage only) |
| Backend | Java with Spring Boot (Web, Security, Data JPA, Validation, Actuator, AOP) | Java 21 (Eclipse Temurin), Spring Boot 3.5.0 |
| Backend build | Maven | `maven:3.9-eclipse-temurin-21` |
| Database (production target, `main`) | PostgreSQL; schema managed by Flyway | PostgreSQL 16; `btree_gist` extension required |
| Database (demo branch only) | MongoDB Atlas (an external SaaS) | MongoDB 8.0. **Not intended for production** (see §10) |
| Packaging | Docker images for the backend and frontend; `docker-compose.yml` | Compose file labelled "Local / test stack" |
| Client-side helper | NFC bridge: a single Java file run on each reception PC | JDK 17 or later |

### 1.4 Architecture [C]
A **monolith with three tiers**: one stateless SPA, one Spring Boot API (a single deployable JAR) and one relational database. It is not a microservice system. The SPA and API **must be served from the same origin**, because the session cookie and the CSRF cookie and header pattern depend on it.

```
 Staff browsers (reception, host, gate, management, admin PCs/phones)
 Public queue display screen (browser, token numbers only)
              │ HTTPS 443
              ▼
 [Shared reverse proxy / LB  - TLS termination]           (LGC shared service)
              │ HTTP (internal)
              ▼
 ┌──────────── Application VM (Docker) ─────────────┐
 │ frontend: nginx :80  ── /api/ ──► backend :8080  │
 │ (static React SPA)                Spring Boot    │
 └──────────────────────────────────────┬───────────┘
                                        │ TCP 5432 (TLS recommended)
                                        ▼
                               PostgreSQL 16 (ciaboc_rvm)

 Reception PC only: browser ──► http://127.0.0.1:47800 NFC bridge ──► USB PC/SC NFC reader
```

### 1.5 Components and responsibilities [C]

| Component | Responsibility | Runs where |
|---|---|---|
| **Frontend (nginx + SPA)** | Serves the 15+ screens; proxies `/api/` to the backend; adds security headers (CSP, `nosniff`, referrer policy); limits request bodies to 6 MB | LGC: container on the application VM |
| **Backend API (Spring Boot)** | All business rules, role checks (`@PreAuthorize`, six roles), session authentication, CSRF, NFC card signing (HMAC), audit hash chain, dashboards. Runs Flyway migrations at start-up. Creates the first admin account when the database is empty | LGC: container on the application VM |
| **PostgreSQL 16** | All data, including ID scan images (`BYTEA`) and signatures (base64 PNG in `TEXT`). Enforces integrity rules: one active acknowledgement, no overlapping appointments (exclusion constraint via `btree_gist`), unique daily tokens, an append-only audit table (triggers) | LGC: database server |
| **NFC bridge** | Lets the browser write, read and erase visitor NFC cards through a USB reader. Listens on `127.0.0.1:47800` only, with an origin allow-list | **Not in LGC.** Runs on each reception PC |
| `scripts/smoke-test.mjs` | End-to-end API test (111 checks). Needs an **empty** database. **Must never be run against production** | CI or test environment only |
| `scripts/mongo-import` | Copies data from PostgreSQL to Atlas (demo branch only) | Developer machine only; not deployed |

---

## 2. Infrastructure Requirements

### 2.1 Sizing rationale
- **Backend JVM [C/E]:** The container starts with `-XX:MaxRAMPercentage=75`, so the heap scales with the container's memory limit. A Spring Boot 3 application of this size (about 60 classes, no caching layer) normally runs in **0.5–1 GB of heap [E]**. CPU use is low apart from start-up. Requests are short, synchronous database transactions.
- **Load pattern [C]:** Live screens (queue board, host inbox, gate dashboard, device custody, public display) poll the API every `QUEUE_REFRESH_SECONDS`, which defaults to **10 s** and pauses while the browser tab is hidden. Load is therefore roughly *(number of open live screens) ÷ 10* requests per second, plus interactive actions. The actual number of screens and users is **[Q]**.
- **Uploads [C]:** ID scans of up to 5 MB (JPEG, PNG or PDF). Camera captures are 1080p JPEG at quality 0.9, which is about 0.2–0.8 MB each **[E]**.
- **Frontend [C]:** Static files only, served by nginx. Its CPU and memory needs are negligible.
- **Background work [C]:** None. There are no scheduled jobs, queues or workers.

### 2.2 Per-component requirements (per instance)

#### Application VM: frontend (nginx) and backend (Spring Boot) as Docker containers

| Environment | VMs | vCPU min / rec | RAM GB min / rec | Storage | OS | Reason |
|---|---|---|---|---|---|---|
| Development (optional, shared integration) | 1 | 2 / 2 | 4 / 4 | 40 GB SSD | Ubuntu 22.04/24.04 LTS or RHEL 9 compatible, with Docker Engine and the Compose plugin | Developers run the stack locally (README §5). A cloud dev VM is only needed for shared integration and SSO testing. It may also host a dev PostgreSQL container |
| Testing / staging | 1 | 2 / 2 | 4 / 8 | 60 GB SSD | As above | All-in-one: nginx, backend and a PostgreSQL 16 container, used for UAT, SSO integration and smoke tests on a disposable database. 8 GB recommended so PostgreSQL and the JVM do not compete for memory |
| Production | 1 | 2 / 2 | 4 / 8 | 40 / 60 GB SSD | As above | 4 GB: about 1.5 GB JVM container + nginx + OS + monitoring and log agents. 8 GB recommended for heap headroom, short blue/green container overlap during deployments, and log buffering. Only one instance, because sessions are in memory (see §8) |

Storage on the application VM holds the OS (about 20 GB), Docker images (about 1–1.5 GB **[E]**), container logs (rotation must be configured) and room for upgrades. **No application data is stored on this VM.**

#### Database: PostgreSQL 16

| Environment | VMs | vCPU min / rec | RAM GB min / rec | Storage | OS | Reason |
|---|---|---|---|---|---|---|
| Development | 0 | n/a | n/a | n/a | n/a | Local Docker `postgres:16`, or a container on the dev VM |
| Testing / staging | 0 | n/a | n/a | (inside staging VM) | n/a | Container on the staging VM, or a database on a **non-production** shared PostgreSQL cluster |
| Production | 1 (or a shared cluster, see §7) | 2 / 2 | 4 / 8 | 50 / 100 GB SSD (data) + WAL | Ubuntu LTS or RHEL 9 compatible; PostgreSQL 16 with the `btree_gist` contrib extension | The working set is small, but ID scan images are stored in the database. 8 GB allows a larger buffer cache (about 2 GB `shared_buffers`). Storage sizing is in §3.2 |

#### Client-side (not LGC resources; listed so the request is complete) [C]
- Reception PCs: Chrome or Edge; a webcam (for ID scans; **HTTPS required**); a USB PC/SC NFC reader (ACR122U, ACR1252U or similar); **JDK 17 or later** for the NFC bridge; and, optionally, keyboard-mode barcode scanners.
- A public queue display: any browser on a screen, opening `/display/queue`.
- Host officers: the host inbox is designed mobile-first (for phones). **[Q]** Will phones reach the system over the internal Wi-Fi or a VPN?

---

## 3. Database and Storage

### 3.1 Engine [C]
- **PostgreSQL 16**, with schema migrations V1–V5 applied automatically by Flyway at backend start-up.
- Features required: **the `btree_gist` extension** (`CREATE EXTENSION`), **PL/pgSQL triggers** (to make the audit log append-only), a **GiST exclusion constraint**, **partial unique indexes**, and **`pg_advisory_xact_lock`** (which serialises the audit hash chain and queue-token allocation).
- One database (`ciaboc_rvm`) and one schema. There are 14 tables: staff, roles, settings, categories, acknowledgements, visitors, visits, items, appointments, device custody, visitor cards, vehicles, vehicle movements and audit events.
- MongoDB Atlas is used **only** on the demo branch. Do not provision MongoDB for this application in LGC unless the stakeholders formally choose it (see §10).

### 3.2 Storage estimate [E]
The codebase gives no visitor volumes. Data held after the demo import was very small (about 150 records). Size the database with the unit rates below once daily volumes are known **[Q]**.

| Data | Unit size [E] | Growth driver |
|---|---|---|
| ID scan image (`visitor.id_scan`, one per visitor, replaced when re-scanned) | ~0.2–0.8 MB typical, 5 MB maximum | Unique visitors. A scan is reused for 180 days by default (`ID_SCAN_REUSE_DAYS`) |
| Signature (base64 PNG per visit) | ~20–100 KB | Visits |
| Visit, items, device custody, card rows | ~2–5 KB | Visits |
| Audit events (several per visit, plus sign-ins and every view of a scan) | ~0.5–1 KB each; ~10–20 per visit | Visits and staff activity |
| Vehicle movements | <1 KB | Gate movements |

**Rule of thumb [E]:** about **0.5 MB per new visitor** plus about **0.1 MB per visit**. A 50 GB initial allocation therefore holds about 50,000–80,000 unique visitor scans together with their visits. Nothing is purged automatically: there is **no retention or purge job** yet (README "Next steps" #5), and audit data is append-only by design. Expect growth to be linear and indefinite until a retention policy exists **[Q]**.

### 3.3 File and object storage [C]
- **No object storage or shared file system is needed.** ID scans and signatures are stored inside PostgreSQL (`BYTEA` and `TEXT`). Uploads are limited to 5 MB per file and 6 MB per request, both in Spring and in nginx.
- The application VM keeps nothing on local disk, apart from logs.
- Possible future improvement (it would require a code change): move ID scans to encrypted object storage to keep database backups smaller.

### 3.4 Caching [C]
- **No cache is required.** There is no Redis or Memcached.
- HTTP sessions are held **in the backend's memory** (the Spring default). There is no external session store.

### 3.5 Backup and restoration [E, based on the data's sensitivity]
- **Daily full backup** (`pg_dump -Fc` or physical base backup) plus **continuous WAL archiving** for point-in-time recovery. Suggested starting point: **RPO ≤ 15 min, RTO ≤ 4 h [Q]**.
- Backups must be **encrypted** at rest and in transit, kept **off the database VM** (in the shared LGC backup service), and copied to a **second site or zone** for disaster recovery.
- Backup storage: about 2–3 times the database size, depending on how long backups are kept. Start with **100 GB (minimum) / 200 GB (recommended)**.
- Retention **[Q]**: the audit log is evidence-grade (hash-chained and append-only). Legal and CIABOC policy must set how long backups and audit data are kept, and how long identity scans and signatures are kept.
- **Test restores at least once a quarter.** After a restore, run the audit **integrity check** (screen 15) to confirm the hash chain is intact.
- Restore access must be limited to named DBAs. Backups contain identity documents.
- Docker images and configuration are rebuilt from git, so the application VM needs only a VM snapshot or configuration backup, not data backup.

---

## 4. Deployment Requirements

### 4.1 Deployment method [C/E]
- **[C]** Two Docker images: `backend/Dockerfile` (multi-stage: Maven build, then `eclipse-temurin:21-jre`, running as non-root uid 10001) and `frontend/Dockerfile` (Node build, then `nginx:1.27-alpine`). The backend's build context is the **repository root**, because it packages `database/migrations`.
- **[E] Recommended:** Docker Engine with Docker Compose on one application VM. Kubernetes is **not required**. The application can run on a shared container platform (Kubernetes or OpenShift) in its own namespace if the tenant already provides one (see §7).
- **[C]** The existing `docker-compose.yml` is labelled *Local / test stack*. A **production compose file or manifest is needed** (a deployment task, not an application code change). It should:
  - leave out the `db` service when an external PostgreSQL server is used, and **never publish port 5432**
  - add `restart: unless-stopped` and a health check for the backend and frontend
  - configure Docker log rotation (`max-size` / `max-file`)
  - set container memory limits, so that `MaxRAMPercentage` sizes the heap correctly
  - keep the frontend's upstream name `backend:8080`, which is **hard-coded** in `frontend/nginx.conf`. The backend container or service must be reachable under the name `backend`.

### 4.2 Runtime environments and dependencies [C]
- Application VM: **Docker Engine and Compose** only. Java and Node run inside the images.
- Base images, all pulled from Docker Hub: `eclipse-temurin:21-jre`, `nginx:1.27-alpine`, `maven:3.9-eclipse-temurin-21` (build), `node:20-alpine` (build), `postgres:16` (non-production).
- **Node 20 reached end-of-life in April 2026.** Move the build image to a supported LTS release. Spring Boot is pinned at 3.5.0; upgrade to the latest 3.5.x patch and confirm its support window. Pin all image tags (preferably to digests) for reproducible builds.

### 4.3 Environment variables [C] (names only; values are secrets or set per environment)

| Variable | Purpose | Secret? |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` | PostgreSQL connection | No |
| `DB_PASSWORD` | PostgreSQL password | **Yes** |
| `APP_AUTH_MODE` | `dev` (e-mail-only sign-in) or `sso`. **Must be `sso` in production** | No |
| `APP_SSO_LOGIN_URL` | SSO start URL | No |
| `APP_BOOTSTRAP_ADMIN_EMAIL`, `APP_BOOTSTRAP_ADMIN_NAME` | First administrator, created only when there are no staff accounts | No (personal data) |
| `APP_TIME_ZONE` | Business-day boundary (`Asia/Colombo`) | No |
| `APP_CARD_SECRET` | HMAC key for NFC card signing (32+ characters, **must stay stable**). Required in `sso` mode | **Yes** |
| `SESSION_COOKIE_SECURE` | `true` behind HTTPS | No |
| `SESSION_TIMEOUT`, `SERVER_PORT` | Optional (defaults: 30 min, 8080) | No |
| `MONGODB_URI`, `MONGODB_DATABASE` | Demo branch only. Not used in production | **Yes** (URI holds credentials) |
| `VITE_NFC_BRIDGE_URL` | Frontend **build-time** override of the bridge address | No |
| `NFC_BRIDGE_ALLOWED_ORIGINS`, `NFC_BRIDGE_PORT` | Set on each reception PC, not in LGC | No |

Note: the backend also optionally reads a `.env` file from its working directory (`spring.config.import`). In LGC, inject the values as environment variables or secrets instead of placing a `.env` file on disk.

### 4.4 Web server and reverse proxy [C/E]
- **[C]** The app's own nginx container must stay in place. It serves the SPA (with history fallback to `index.html`), proxies `/api/` and sets the security headers.
- **[E]** An LGC **shared reverse proxy or load balancer** in front of it handles TLS. Requirements for that proxy:
  - **Its own hostname, at the root path.** The SPA uses absolute paths (`/api`, `/reception`, …), so it cannot be served under a sub-path.
  - Request bodies of up to **6 MB** must be allowed (ID scan uploads).
  - Pass `Host`, `X-Forwarded-For` and `X-Forwarded-Proto` through; do not rewrite cookies.
  - Do not cache `/api/*` responses. ID scans are sent with `Cache-Control: no-store`.
  - HTTP/1.1 keep-alive is enough. There are no WebSockets: the app uses polling.

### 4.5 CI/CD [C]
- **No CI/CD pipeline exists** in the repository. README "Next steps" #6 lists one as a to-do.
- Required: a pipeline (for example GitLab CI, Jenkins or GitHub Actions on a runner that can reach LGC) that:
  1. runs `mvn test`
  2. builds the frontend
  3. builds both images
  4. scans the images for vulnerabilities
  5. pushes them to a **private container registry**
  6. runs `scripts/smoke-test.mjs` against a **disposable** PostgreSQL database
  7. deploys to staging, then to production after approval.
- Build-time internet access is needed for Maven Central, the npm registry and Docker Hub, unless LGC provides mirrors or proxies.

### 4.6 Background services and scheduled jobs [C]
- **None at present.** Start-up tasks are Flyway migrations and creation of the bootstrap admin (only when the database is empty).
- Future job **[Q]**: a retention and purge job for ID scans and signatures, once a retention policy is set. It would run inside the backend and needs no extra infrastructure.
- Infrastructure-level jobs: database backups, WAL archiving, OS patching, certificate renewal and log shipping.

---

## 5. Networking

### 5.1 Ports and protocols

| # | Source | Destination | Port / protocol | Purpose | Status |
|---|---|---|---|---|---|
| 1 | CIABOC staff devices and queue display | Shared reverse proxy / LB | **443/TCP HTTPS** | All application use | Required |
| 2 | Shared reverse proxy / LB | App VM: frontend nginx | 80/TCP (or the published port, default 8081) HTTP, internal only | Upstream | Required |
| 3 | Frontend nginx container | Backend container | 8080/TCP HTTP, **Docker internal network only** | `/api/` proxy | Required (not published on the host) |
| 4 | LB health probe | App VM | 80/8081 (`/`); backend `/actuator/health` on 8080 if probed directly | Health checks. Note: nginx proxies only `/api/`, so `/actuator/health` is **not** reachable through nginx | Required |
| 5 | App VM (backend) | PostgreSQL | **5432/TCP**, TLS recommended | Database | Required |
| 6 | Admin bastion / VPN | App VM, DB VM | 22/TCP SSH | Administration | Required, restricted |
| 7 | App and DB VMs | Shared monitoring and log platform | As the platform defines (for example 9100, 514/6514, 443) | Metrics and logs | Recommended |
| 8 | DB VM | Shared backup service | As the platform defines | Backups and WAL archive | Required |
| 9 | App and DB VMs | DNS, NTP, OS package mirror, container registry | 53, 123, 443 | Platform services. **NTP is important**: audit timestamps and business-day boundaries depend on correct time | Required |
| 10 | Backend | SSO identity provider (Keycloak, Entra ID or LGC IdP) | 443/TCP HTTPS | OIDC/SAML back-channel (token and JWKS endpoints) | **Future**, once SSO is integrated |
| 11 | Backend | SMTP / SMS gateway | 587/443 | Host notifications ("Next steps" #4) | **Future** [Q] |
| 12 | Reception PC browser | `127.0.0.1:47800` on the same PC | HTTP (loopback) | NFC bridge | Client-side only; no LGC rule |
| 13 | Staff browsers | `fonts.googleapis.com`, `fonts.gstatic.com` | 443 | Web fonts (Inter, Oswald) | Optional: the client falls back to system fonts. Consider self-hosting the fonts |

### 5.2 Public-facing and private components
- **No component needs to be on the public internet [E].** All users are CIABOC staff on CIABOC premises, plus a queue display in the reception area.
- The application should be reachable **only from CIABOC networks**, through the Lanka Government Network (LGN), a site-to-site VPN or a private link to LGC **[Q]**.
- Unauthenticated endpoints [C]: `/api/auth/config`, `/api/auth/csrf`, `/api/auth/dev-login` (disabled in `sso` mode), `/api/public/**` (queue tokens only) and `/actuator/health`. These are a further reason to keep the application off the internet.
- Private components: the backend (8080) and PostgreSQL (5432). Neither should ever be exposed outside the tenant's private network.

### 5.3 Domain and subdomain
- One hostname, for example `rvm.ciaboc.gov.lk` (the example used in the README) **[Q]**: confirm the name and who owns DNS.
- Optional separate hostnames for staging and dev (for example `rvm-uat…`).
- Each hostname must also be added to `NFC_BRIDGE_ALLOWED_ORIGINS` on the reception PCs, and to the IdP redirect URIs once SSO is added.

### 5.4 IP addresses
- **No static public IP is needed** if access is restricted to private networks. If the stakeholders require internet access (for example for host officers' phones), the shared LB uses one public IP.
- Static **private** IPs, or stable DNS names, are needed for the app VM and DB VM (for firewall rules and the database `pg_hba.conf`).
- CIABOC's egress or site IP ranges are needed for the allow-list **[Q]**.

### 5.5 Firewall requirements
- Inbound 443 to the LB from CIABOC source ranges only.
- App VM: accept traffic only from the LB (80/8081) and SSH from the bastion.
- DB: accept 5432 only from the app VM (and the staging VM only if staging uses the same cluster, which is not recommended).
- Outbound from the app VM: deny by default. Allow DNS, NTP, the registry, the package mirror, the monitoring and backup endpoints, and (later) the IdP and the SMTP/SMS gateway.
- East-west: no access from other tenant applications to this application's VMs or database.

### 5.6 Internet access
- **Runtime: none required** [C]. The backend makes no outbound HTTP calls.
- Build and patching: Maven Central, npm, Docker Hub and OS repositories, either directly or through LGC mirrors or proxies.
- Client browsers: Google Fonts is optional (see row 13).

### 5.7 Load balancing
- Use an L7 load balancer or reverse proxy for TLS termination and host-based routing. **A single backend instance is enough [E].**
- If more than one instance is ever run, **sticky sessions (session affinity) are mandatory**, because sessions are held in each instance's memory [C]. Otherwise an external session store (Spring Session with JDBC or Redis) would have to be added, which is a code change.

### 5.8 Integration with other applications and services
- **Current [C]:** none. The system is self-contained.
- **Planned [C, README]:** SSO (OIDC or SAML) for staff sign-in, with SSO groups mapped to roles through the `role_mapping` table.
- **Possible [Q]:** host notifications by e-mail or SMS, and HR or directory sync for the staff list.

---

## 6. Security and Authentication

### 6.1 Authentication and authorisation [C]
- **No passwords are stored.** Staff are identified by e-mail address, which must match an active staff record.
- `APP_AUTH_MODE=dev` (the current default) lets anyone sign in by typing a registered staff e-mail address, **without a password or SSO**. **This is acceptable only in development and test environments.**
- Sessions are server-side and stored in memory, using an HttpOnly, `SameSite=Lax` cookie. The session id is rotated at sign-in, and the default timeout is 30 minutes.
- CSRF protection uses the `XSRF-TOKEN` cookie with the `X-XSRF-TOKEN` header.
- Role-based access control covers six roles (Receptionist, Host officer, Gate officer, Security supervisor, Management, System administrator), checked on every endpoint with `@PreAuthorize`.
- Every sign-in, every change and every view of an identity scan is recorded in the hash-chained audit log.

### 6.2 SSO integration (Keycloak / Entra ID / LGC IdP)
- **[C] Not implemented.** The design is ready for it: screen 01 is the SSO landing page, `APP_SSO_LOGIN_URL` is in place, and the `role_mapping` table maps SSO groups to roles. The README suggests `spring-boot-starter-oauth2-client` (OIDC) or SAML.
- Required from the platform **[Q]**:
  - which IdP to use (an LGC shared Keycloak, CIABOC Entra ID, or another)
  - a client registration with the redirect URI `https://<host>/…`
  - the claims provided: **an e-mail claim is mandatory**, because accounts are matched by e-mail; a groups or roles claim is optional
  - MFA policy.
- **This is a go-live blocker.** Production must run with `APP_AUTH_MODE=sso` and `APP_CARD_SECRET` set.

### 6.3 SSL/TLS certificates
- **Mandatory.** Browsers allow camera access (needed for ID scanning) only over HTTPS. Session cookies must be marked `Secure` (`SESSION_COOKIE_SECURE=true`).
- One certificate per hostname (production, plus staging and dev if exposed), terminated at the shared LB. A certificate from a government or public CA must be trusted by the reception PCs and phones.
- TLS between the backend and PostgreSQL is recommended (it requires a `sslmode` parameter in the JDBC URL through configuration).
- Not needed: the NFC bridge uses plain HTTP on loopback, which browsers treat as a trustworthy origin. The bridge already answers Chrome's Private Network Access preflight.

### 6.4 Secrets management
- Secrets: `DB_PASSWORD`, `APP_CARD_SECRET`, the future SSO client secret, and the future SMTP/SMS credentials.
- Store them in the LGC secrets service or a vault if one is available. Otherwise use a root-only (`0600`) environment file outside the repository, injected into the containers. **Never put secrets in images or in git.** `.env` is git-ignored [C].
- `APP_CARD_SECRET` **must stay stable and be backed up securely.** Changing it invalidates every NFC card already issued. Plan any rotation for a time when no cards are out.
- Separate database credentials for each environment. The production DB password must not be shared with staging or dev.

### 6.5 Developer and administrator access
- **Production:** developers have no standing access. Deployments go through the pipeline, and break-glass access is provided through a bastion or VPN with MFA and session logging.
- **Database:**
  - Use a least-privilege **runtime role** (DML on the application tables; **no** `UPDATE`, `DELETE` or `TRUNCATE` on `audit_event`).
  - Use a separate **migration/owner role** for Flyway. This can be supplied through Spring's standard `SPRING_FLYWAY_USER` / `SPRING_FLYWAY_PASSWORD` environment variables without any code change.
  - `CREATE EXTENSION btree_gist` needs a privileged role. Either the DBA creates the extension in advance, or the extension is allow-listed.
- **Application administration:** done in the app (screen 14, System administrator role) and audited.
- **Staging and dev:** developer SSH and database access are acceptable, but **no production personal data** may be used there.

### 6.6 Data sensitivity and isolation [C/E]
- **Highly sensitive personal data:**
  - national ID, passport and driving-licence numbers
  - full names, dates of birth, addresses, mobile numbers and e-mail addresses
  - **images of identity documents**
  - **handwritten signatures**
  - who visited which officer at an anti-corruption commission, and why (this could identify complainants or witnesses)
  - vehicle plates and movements
  - staff e-mail addresses and roles
- Applicable law: Sri Lanka Personal Data Protection Act No. 9 of 2022, plus CIABOC's own classification policy **[Q]**.
- Required controls:
  - encryption at rest (VM disks and database volumes)
  - TLS in transit
  - network isolation from other tenant applications
  - restricted DBA access
  - encrypted backups
  - audit-log retention
  - a penetration test before go-live (README §8)
- Physical NFC cards hold readable personal data. This is an operational control (cards collected and cleared at check-out), not an infrastructure one.

---

## 7. Shared Infrastructure Opportunities

| Resource | Share? | Conditions / notes |
|---|---|---|
| **Reverse proxy / L7 load balancer / WAF** | **Yes, shared** | Host-based routing to this app's hostname; 6 MB body limit; TLS certificates managed centrally; CIABOC source allow-list on this hostname |
| **Authentication (Keycloak / IdP)** | **Yes, shared** | A dedicated client or realm for this app; must provide an e-mail claim; group claims optional |
| **Monitoring (metrics, uptime)** | **Yes, shared** | Probe `/actuator/health`; collect VM and container metrics. Only `health` is exposed on Actuator [C]. Exposing Prometheus metrics would need a configuration change |
| **Central logging** | **Yes, shared** | Ship container stdout and nginx logs. Restrict access to these logs, because application logs may include staff e-mail addresses |
| **Backup service** | **Yes, shared** | Encrypted, with tenant- or app-scoped access control, offsite copy, and restore testing |
| **Container registry** | **Yes, shared** | Private project or repository for the two images; image scanning |
| **CI/CD runners** | **Yes, shared** | Build jobs need no special privileges |
| **Container platform** (Kubernetes or OpenShift, if LGC offers one) | **Optional** | Acceptable in a dedicated namespace with network policies, a secrets store and resource quotas. Otherwise use a small dedicated Docker VM (the baseline below) |
| **Bastion / VPN, DNS, NTP, patch mirrors** | **Yes, shared** | Standard platform services |
| **PostgreSQL server** | **Conditional** | See below |

### Components that need dedicated resources or isolation

1. **Production database: a dedicated PostgreSQL instance is recommended** (one small VM). Reasons:
   - **Data sensitivity.** Identity-document images and the visitor records of an anti-corruption body should not share a database process, superuser accounts or backup sets with unrelated applications.
   - **Audit integrity.** The append-only audit table relies on triggers. Any superuser, or the table owner, can disable them. On a shared cluster, every cluster superuser can do this.
   - **Privileged features.** The application needs `btree_gist`, triggers and advisory locks, and Flyway runs DDL at start-up.
   - **Acceptable alternative:** a shared, managed PostgreSQL 16 cluster, only if it provides a dedicated database with dedicated roles, `btree_gist` allowed, encryption at rest, per-database backup and restore, and a restricted, audited DBA group. This needs agreement from the CIABOC data owner **[Q]**.
2. **Production application runtime:** a small dedicated VM (or a dedicated namespace). It handles secrets (`APP_CARD_SECRET`) and keeps in-memory sessions with personal data in transit, so it must not share a host with unrelated workloads unless platform-level isolation is in place.
3. **Non-production must be separated from production.** The smoke test creates test staff and data and must never reach the production database. Staging and dev may share infrastructure with other applications' non-production environments.

---

## 8. Scalability and Availability

### 8.1 Users and workload
- **Concurrent users, visitors per day, vehicles per day: not specified in the codebase [Q].**
- Facts from the code [C]:
  - six roles
  - live screens poll every 10 s
  - a default limit of 25 visits per host per day (a configurable business limit, not a workload figure)
  - uploads of up to 5 MB
  - no batch processing
- **[E]** The workload is clearly an internal office workload (one organisation's reception and gate). One backend instance of the size above should handle it comfortably. Confirm by load testing in staging once user numbers are known.

### 8.2 Scaling
- **Vertical scaling is the preferred route.** Increase the app VM's RAM (the heap scales automatically through `MaxRAMPercentage`) and the database's RAM and storage.
- **Horizontal scaling:** not needed now. If it is ever needed, either use LB session affinity or add a shared session store (code change). The database work (advisory locks, unique constraints) is already safe with multiple instances [C].

### 8.3 High availability [E]
- The codebase has **no HA requirement** [Q].
- The system supports physical security (reception and the vehicle gate), so a manual paper fallback procedure is recommended for outages.
- Baseline: a single instance of each tier, with automatic container restart, VM auto-recovery on the hypervisor, and quick redeployment from the registry.
- If HA is required:
  - two app instances behind the LB with sticky sessions (users of a failed node must sign in again)
  - a PostgreSQL primary with a streaming replica and failover (for example Patroni, or managed HA)
  - in total, about one extra app VM and one extra DB VM.

### 8.4 Disaster recovery [E]
- Encrypted database backups and WAL archives replicated to a second LGC site or zone.
- Container images in the registry, and configuration in git or a secrets vault.
- Suggested targets: **RPO 15 min / RTO 4 h [Q]**.
- A DR runbook must cover:
  - restoring the database
  - restoring `APP_CARD_SECRET` (without it, the NFC cards already issued fail verification)
  - redeploying the containers
  - updating DNS.

### 8.5 Monitoring and logging
- **Health:** HTTP check on `/actuator/health` (backend) and `/` (nginx).
- **Metrics:** VM CPU, RAM and disk; container restarts; PostgreSQL connections, size, replication or backup status, and long-running queries; **database disk growth** (the main capacity risk, because of the stored ID scans).
- **Logs:** Spring Boot logs to stdout, and nginx access and error logs. Docker log rotation is required. Ship the logs to central logging with restricted access.
- **Alerts:** health check failure, disk above 80 %, backup or WAL archive failure, certificate expiry, a database connection spike.
- **Business audit** stays in the application (screen 15), with a hash-chain integrity check. This is separate from infrastructure logging.

---

## 9. Consolidated Resource Table

**All vCPU, RAM and storage values are per instance.** Totals are summed for each environment. Storage is SSD or block storage.

| Component | Environment | VM Count | Min vCPU | Recommended vCPU | Min RAM (GB) | Recommended RAM (GB) | Storage (GB) | Shared/Dedicated | Justification |
|---|---|---|---|---|---|---|---|---|---|
| App VM (nginx + Spring Boot, Docker) | Development (optional) | 1 | 2 | 2 | 4 | 4 | 40 | Dedicated VM; may share a non-production container platform | Shared integration and SSO testing; can also run a PostgreSQL 16 container. Developers mainly work locally |
| App VM (all-in-one: nginx + backend + PostgreSQL 16 container) | Testing / staging | 1 | 2 | 2 | 4 | 8 | 60 | Dedicated VM; may use a non-production shared PostgreSQL instead of a container | UAT, SSO integration, smoke tests on a disposable database; mirrors the production topology |
| App VM (nginx + Spring Boot, Docker) | Production | 1 | 2 | 2 | 4 | 8 | 40 (min) / 60 (rec) | Dedicated (small) | JVM heap of about 1–1.5 GB with headroom; in-memory sessions mean one instance; no data on disk |
| PostgreSQL 16 | Production | 1 | 2 | 2 | 4 | 8 | 50 (min) / 100 (rec) | **Dedicated recommended**; shared cluster acceptable under §7 conditions | Sensitive data and ID images stored in the database; append-only audit triggers; `btree_gist`; linear growth with no purge job |
| Backup storage (PostgreSQL dumps + WAL) | Production | 0 (service) | n/a | n/a | n/a | n/a | 100 (min) / 200 (rec) | Shared LGC backup service | Encrypted, offsite copy; about 2–3 times database size depending on retention |
| Shared reverse proxy / LB, IdP, monitoring, logging, registry, CI runners | All | 0 (shared) | n/a | n/a | n/a | n/a | n/a | Shared | Consumed as tenant services; no dedicated VMs needed |

### Totals per environment

| Environment | VMs | Min vCPU | Rec vCPU | Min RAM (GB) | Rec RAM (GB) | Min Storage (GB) | Rec Storage (GB) |
|---|---|---|---|---|---|---|---|
| Development (optional) | 1 | 2 | 2 | 4 | 4 | 40 | 40 |
| Testing / staging | 1 | 2 | 2 | 4 | 8 | 60 | 60 |
| Production: dedicated DB (recommended) | 2 | 4 | 4 | 8 | 16 | 90 + 100 backup | 160 + 200 backup |
| Production: shared DB cluster (alternative) | 1 (+ DB quota) | 2 (+ about 1 vCPU share) | 2 (+ about 1 vCPU share) | 4 (+ about 2 GB share) | 8 (+ about 4 GB share) | 40 + 50 DB quota + 100 backup | 60 + 100 DB quota + 200 backup |
| **Grand total (dev + staging + production with dedicated DB)** | **4** | **8** | **8** | **16** | **28** | **190 + 100 backup** | **260 + 200 backup** |
| Optional HA add-on (production) | +2 | +4 | +4 | +8 | +16 | +90 | +160 |

All figures are **[E]** estimates for a single-site internal workload. Review them once the user and visitor volumes in §10 are confirmed.

---

## 10. Assumptions and Outstanding Requirements

### 10.1 Confirmed from the codebase [C]
- Three-tier monolith: a React SPA on nginx, a Spring Boot 3.5 / Java 21 API, and PostgreSQL 16 managed by Flyway.
- Docker images exist for the backend and frontend. The backend runs as non-root. There is no Kubernetes manifest and no CI pipeline.
- The backend makes no outbound integrations, has no scheduled jobs, and uses no cache or object storage.
- Sessions are in memory. The SPA and API must share an origin. Upload limits are 5 MB per file and 6 MB per request.
- ID scans and signatures are stored in the database.
- The PostgreSQL features `btree_gist`, triggers and advisory locks are required.
- HTTPS is required for camera ID scanning.
- SSO is not yet implemented. The `dev` auth mode is e-mail-only.
- The NFC bridge runs on reception PCs on `127.0.0.1:47800`.

### 10.2 Estimated (not confirmed) [E]
- All vCPU, RAM and storage figures in §2 and §9.
- Per-record storage sizes (ID scan about 0.2–0.8 MB; signature about 20–100 KB).
- RPO and RTO targets, backup storage size.
- The judgement that a single instance meets the load.

### 10.3 Information needed from developers or stakeholders [Q]
1. Development team or vendor, and the support model after go-live.
2. Number of staff users per role, concurrent users, visitors per day, vehicle movements per day, opening hours, and number of sites, receptions and gates.
3. Whether access is internal only (LGN or VPN), or whether host officers' phones need access from outside CIABOC networks.
4. Hostname, DNS ownership and the certificate authority.
5. Which IdP to use (LGC Keycloak, Entra ID, other), the claims it provides, and the MFA policy.
6. Whether a shared PostgreSQL cluster is acceptable to the CIABOC data owner, or whether a dedicated instance is required.
7. Retention periods for ID scans, signatures, visit records and the audit log; backup retention; data classification.
8. HA, RPO and RTO requirements, and whether a manual fallback is acceptable during an outage.
9. Whether e-mail or SMS host notifications are in scope (this would need outbound SMTP or SMS connectivity).
10. CIABOC office egress IP ranges, for the allow-list.
11. Whether the reception PCs and the queue display can reach Google Fonts, or whether the fonts should be self-hosted.

### 10.4 Deployment blockers and dependencies
| # | Blocker / dependency | Impact | Owner |
|---|---|---|---|
| B1 | **SSO not implemented.** Production cannot run in `dev` mode, which allows sign-in with an e-mail address only | Go-live blocker | Developers + identity team |
| B2 | **TLS certificate and HTTPS hostname** | Camera ID scanning and `Secure` cookies fail without HTTPS | Infrastructure |
| B3 | **The frontend nginx CSP blocks the NFC bridge.** `default-src 'self'` with no `connect-src` stops the browser from calling `http://127.0.0.1:47800` when the app is served from the nginx image (it works only in the Vite dev server). The CSP must allow the bridge origin. This is a configuration change for the developers; it was not made as part of this assessment | NFC card issue, check and erase are broken in the Docker/production deployment | Developers |
| B4 | **Database choice.** The current branch runs on MongoDB Atlas, an external SaaS, for a demo. Production must use PostgreSQL 16 (`main`) inside LGC. The demo copy of personal data in Atlas, and any local `database/backups/` dumps, should be deleted when the demo ends | Data residency and data protection | Developers + data owner |
| B5 | **Production compose or manifest.** The existing compose is for local/test use and publishes PostgreSQL port 5432 | Security and operability | Developers / DevOps |
| B6 | **CI/CD pipeline and private registry** | Repeatable, auditable deployments | DevOps |
| B7 | **Supported build images.** Node 20 is end-of-life; pin and refresh the base images; update Spring Boot to the latest 3.5.x patch | Security patching | Developers |
| B8 | **Least-privilege database roles** (runtime role vs migration role), with `btree_gist` pre-created | Audit-log integrity | DBA |
| B9 | **Backups, retention policy, penetration test and official logo** (README §8 pre-production checklist) | Go-live readiness | Infrastructure, security, CIABOC |
| B10 | **Reception PC preparation:** JDK 17+, NFC reader, webcam, `NFC_BRIDGE_ALLOWED_ORIGINS` set to the production URL | NFC card feature | CIABOC IT (client side) |

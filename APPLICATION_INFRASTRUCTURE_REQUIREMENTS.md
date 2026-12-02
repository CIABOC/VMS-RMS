# Application Infrastructure Requirements: CIABOC RVM & VMM

**Application:** CIABOC Reception, Visitor Management & Vehicle Movement Management (RVM & VMM)
**Prepared for:** Consolidated Lanka Government Cloud (LGC) tenant request
**Assessment date:** 2026-12-02 (replaces the version dated 2026-11-27)
**Scope:** branch `main`, the only deployment target. A branch named `demo/mongodb-atlas` once ran the backend on MongoDB Atlas. Its MongoDB code has since been removed, and it is **not** part of this request.
**Basis:** source code (58 backend Java files and the React SPA), `pom.xml`, `package.json`, the Dockerfiles, `docker-compose.yml`, `application.yml`, `frontend/nginx.conf`, the Flyway SQL migrations V1–V5, the NFC bridge, the smoke-test script and the README.

> **Legend.** **[C] Confirmed**: read directly from the code or configuration. **[E] Estimated**: an engineering estimate, with the reasoning given. **[Q] To confirm**: information that is missing and must come from the developers or stakeholders.
> This report contains no passwords, connection strings, keys or tokens. Environment variables are listed by name only.

---

## 1. Application Overview

### 1.1 Name and purpose [C]
A secure front-desk and gate system for the Commission to Investigate Allegations of Bribery or Corruption (CIABOC). It covers:
- **Visitor registration and identity checks.** Reception PCs scan ID cards with the camera, and the browser decodes the barcode.
- **Signed acknowledgements.** Every visit has a signed, versioned acknowledgement in English, Sinhala and Tamil.
- **Routing to host officers.** Each visitor goes to a host officer, who can accept, delay, redirect or decline. A daily queue-token system runs alongside, with a public display that shows token numbers.
- **Appointments.** The database prevents a host's appointments from overlapping.
- **Device custody.** Visitors' devices can be held at reception.
- **Temporary visitor NFC cards.** The server signs the card data with HMAC-SHA256.
- **Gate control.** Vehicle entry, exit and denial, plus flagging and blocking vehicles.
- **Management dashboards.** These show aggregate figures only.
- **A tamper-evident audit log.** Entries form a SHA-256 hash chain, and the database enforces the table as append-only.

There are 16 screens: the 15 SRS screens plus screen 16, "Check visitor card". There are six roles.

### 1.2 Development team
**[Q]** The codebase does not record a team or vendor. The git history has a single committer. Please confirm:
- the owning team or vendor
- the technical contact
- the post-go-live support model.

### 1.3 Technology stack [C]

| Layer | Technology | Version (from code) |
|---|---|---|
| Frontend | React single-page app built with Vite; React Router; `@zxing/browser` and `@zxing/library` for barcode decoding | React 18.3.1, Vite 5.4.11, React Router 6.28.0, `@zxing/library` 0.23.0 |
| Frontend web server | nginx: serves the static SPA, reverse-proxies `/api/`, sets the security headers | Image `nginx:1.27-alpine` |
| Frontend build | Node.js (build stage only) | Image `node:20-alpine` |
| Backend | Java with Spring Boot (Web, Security, Data JPA, Validation, Actuator), Flyway, PostgreSQL JDBC driver, Lombok | Java 21 (Eclipse Temurin), Spring Boot 3.5.0 |
| Backend build | Maven (build stage only) | Image `maven:3.9-eclipse-temurin-21` |
| Database | PostgreSQL; schema owned by Flyway (migrations V1–V5) | PostgreSQL 16, with the `btree_gist` extension |
| Packaging | Two Docker images and a `docker-compose.yml` | The compose file is labelled "Local / test stack" |
| Client-side helper | NFC bridge: one Java source file (`javax.smartcardio` plus the JDK's built-in HTTP server), run on each reception PC | JDK 17 or later (a full JDK, because it is run as `java NfcBridge.java`) |

### 1.4 Architecture [C]
The application is a **three-tier monolith**, not a set of microservices:
- a static SPA
- one Spring Boot API (a single executable JAR)
- one PostgreSQL database.

The SPA and API **must share one origin (hostname)**. Authentication uses a server-side session cookie, and CSRF protection uses the `XSRF-TOKEN` cookie and `X-XSRF-TOKEN` header, both of which depend on a shared origin.

```
 CIABOC staff browsers (reception / host / gate / management / admin PCs and phones)
 Public queue display screen (browser; shows token numbers only)
              │ HTTPS 443
              ▼
 [Shared LGC reverse proxy / L7 load balancer: TLS termination]
              │ HTTP (private network)
              ▼
 ┌─────────── Application VM (Docker) ─────────────┐
 │ frontend: nginx :80 ── /api/ ──► backend :8080  │
 │ (static React SPA)               Spring Boot    │
 └─────────────────────────────────────┬───────────┘
                                       │ TCP 5432 (TLS recommended)
                                       ▼
                              PostgreSQL 16 (ciaboc_rvm)

 Reception PC only: browser ──► http://127.0.0.1:47800 (NFC bridge) ──► USB PC/SC NFC reader
```

### 1.5 Components and responsibilities [C]

| Component | Responsibility | Runs where |
|---|---|---|
| **Frontend (nginx + SPA)** | Serves the 16 screens, with history fallback to `index.html`. Proxies `/api/` to `backend:8080`. Adds the CSP, `X-Content-Type-Options: nosniff` and `Referrer-Policy` headers. Limits request bodies to 6 MB | LGC: container on the application VM |
| **Backend API (Spring Boot)** | All business rules. Role checks with `@PreAuthorize` (six roles). Session authentication and CSRF. HMAC signing of NFC card data. The audit hash chain. Dashboards. At start-up it runs the Flyway migrations and creates the first administrator when the staff table is empty | LGC: container on the application VM |
| **PostgreSQL 16** | All application data, including ID scan images (`BYTEA`) and signatures (base64 PNG in `TEXT`). Enforces the integrity rules; see §3.1 | LGC: database server |
| **NFC bridge** | Lets the browser write, read and erase visitor NFC cards through a USB reader. Listens on `127.0.0.1:47800` only and accepts calls only from an allow-list of web-app origins | **Not in LGC.** Runs on each reception PC (Windows) |
| `scripts/smoke-test.mjs` | End-to-end API test with 111 checks. Needs an **empty** database, `APP_AUTH_MODE=dev`, and the bootstrap admin `admin@test.local`. **Must never be run against production** | CI or a throwaway test environment only |

---

## 2. Infrastructure Requirements

### 2.1 Sizing rationale
- **Backend JVM [C/E]:** the image starts Java with `-XX:MaxRAMPercentage=75`, so the heap scales with the container's memory limit. An application this size (58 classes, no in-process cache, short synchronous database transactions) typically needs **0.5–1 GB of heap [E]**. CPU use is low except at start-up.
- **Database connections [C]:** the pool is Spring Boot's default HikariCP pool, with up to **10 connections per backend instance**.
- **Load pattern [C]:** live screens poll the API every `QUEUE_REFRESH_SECONDS`. These are the reception dashboard, live queue, host inbox, gate dashboard, device custody page and public display. The default interval is **10 seconds**, and polling pauses while the browser tab is hidden. Steady load is therefore about *(number of open live screens) ÷ 10* requests per second, plus interactive actions. The number of screens and users is not specified **[Q]**.
- **Uploads [C]:** an ID scan is one JPEG, PNG or PDF file of up to 5 MB. Camera captures are requested at 1920×1080 and encoded as JPEG at quality 0.9, which typically gives files of about 0.2–0.8 MB **[E]**.
- **Frontend [C]:** static files served by nginx. Its CPU and memory needs are negligible.
- **Background work [C]:** none. There are no `@Scheduled` jobs, queues or workers.

### 2.2 Per-component requirements (all figures per instance)

#### Application VM: frontend (nginx) and backend (Spring Boot) as Docker containers

| Environment | VMs | vCPU min / rec | RAM GB min / rec | Storage | OS | Reason |
|---|---|---|---|---|---|---|
| Development (optional, shared integration) | 1 | 2 / 2 | 4 / 4 | 40 GB SSD | Ubuntu 22.04/24.04 LTS or a RHEL 9-compatible OS, with Docker Engine and the Compose plugin | Developers normally run the stack locally (README §5). A cloud dev VM is only needed for shared integration and SSO work. It can also run a dev PostgreSQL container |
| Testing / staging | 1 | 2 / 2 | 4 / 8 | 60 GB SSD | As above | All-in-one VM: nginx, the backend and a PostgreSQL 16 container. Used for UAT and SSO integration. 8 GB is recommended so that PostgreSQL and the JVM do not compete for memory |
| Production | 1 | 2 / 2 | 4 / 8 | 40 GB min / 60 GB rec SSD | As above | 4 GB covers a ~1.5 GB JVM container, nginx, the OS, and monitoring and log agents. 8 GB adds heap headroom, room for a container overlap during deployments, and log buffering. One instance only, because sessions are held in memory (§8.2) |

Storage on the application VM holds:
- the OS (about 20 GB)
- Docker images (about 1–1.5 GB **[E]**)
- rotated container logs
- headroom for upgrades.

**No application data is stored on this VM.**

#### Database: PostgreSQL 16

| Environment | VMs | vCPU min / rec | RAM GB min / rec | Storage | OS | Reason |
|---|---|---|---|---|---|---|
| Development | 0 | n/a | n/a | n/a | n/a | Local Docker `postgres:16`, or a container on the dev VM |
| Testing / staging | 0 | n/a | n/a | Included in the staging VM | n/a | A container on the staging VM, or a database on a **non-production** shared PostgreSQL cluster |
| Production | 1 (or a quota on a shared cluster, see §7) | 2 / 2 | 4 / 8 | 50 GB min / 100 GB rec SSD (data + WAL) | Ubuntu LTS or a RHEL 9-compatible OS; PostgreSQL 16 with the contrib package (`btree_gist`) | The working set is small, but ID scan images are stored in the database. 8 GB allows `shared_buffers` of about 2 GB. Storage reasoning is in §3.2 |

#### Client side (not LGC resources; listed so the request is complete) [C]
- **Reception PCs (Windows)** need:
  - Chrome or Edge
  - a webcam for ID scans, which **requires HTTPS**
  - a USB PC/SC NFC reader (ACR122U, ACR1252U or similar)
  - **JDK 17 or later** for the NFC bridge
  - `NFC_BRIDGE_ALLOWED_ORIGINS` set to the production URL
  - optionally, keyboard-mode barcode scanners.
- **Visitor NFC cards:** NTAG215/216 or MIFARE Classic 1K. NTAG213 is too small for the full visitor data.
- **Public queue display:** any browser on a screen, opening `/display/queue`.
- **Host officers:** the host inbox is designed for phones. **[Q]** Will phones reach the system over internal Wi-Fi, a VPN or the internet?

---

## 3. Database and Storage

### 3.1 Engine [C]
- **PostgreSQL 16.** Flyway applies migrations V1–V5 automatically when the backend starts, and Hibernate never changes the schema (`ddl-auto: none`).
- **Database features required:**
  - **The `btree_gist` extension** (`CREATE EXTENSION IF NOT EXISTS btree_gist` in V1). It is a *trusted* extension, so a non-superuser with the `CREATE` privilege on the database can install it. Alternatively, a DBA can create it in advance.
  - **PL/pgSQL triggers.** They block `UPDATE`, `DELETE` and `TRUNCATE` on `audit_event`.
  - **A GiST exclusion constraint.** It prevents a host's appointments from overlapping.
  - **Partial and expression unique indexes.** They enforce one active acknowledgement text, one holder per device tag, one issued visitor card per card UID, and unique identity documents.
  - **`pg_advisory_xact_lock`.** It serialises the audit hash chain and the allocation of daily queue tokens.
- **One database (`ciaboc_rvm`) with one schema and 15 tables:** `staff_user`, `staff_role`, `role_mapping`, `system_setting`, `visitor_category`, `acknowledgement_text`, `visitor`, `appointment`, `visit`, `visit_item`, `device_custody`, `vehicle`, `vehicle_movement`, `audit_event` and `visitor_card`.
- The JDBC session time zone is UTC. The business-day boundary is set by `APP_TIME_ZONE` (`Asia/Colombo`).

### 3.2 Storage estimate [E]
The codebase gives no visitor volumes. Once daily volumes are known **[Q]**, size the database from the unit sizes below.

| Data | Unit size [E] | Growth driver |
|---|---|---|
| ID scan image (`visitor.id_scan`; one per visitor, replaced on re-scan) | Typically 0.2–0.8 MB; 5 MB maximum | Unique visitors. By default a scan can be reused for 180 days (`ID_SCAN_REUSE_DAYS`) |
| Signature (base64 PNG, one per visit) | About 20–100 KB | Visits |
| Visit, items, device custody and card rows | About 2–5 KB | Visits |
| Audit events (several per visit, plus sign-ins and every view of an ID scan) | About 0.5–1 KB each; about 10–20 per visit | Visits and staff activity |
| Vehicle movements | Under 1 KB | Gate movements |

**Rule of thumb [E]:** about **0.5 MB per new visitor** plus about **0.1 MB per visit**. A 50 GB allocation therefore holds roughly 50,000–80,000 unique visitor scans and their visits.

Nothing is deleted automatically:
- there is **no retention or purge job yet** (README "Next steps" #5)
- the audit log is append-only by design.

Growth is therefore linear and continues until a retention policy is implemented **[Q]**.

### 3.3 File and object storage [C]
- **No object storage or shared file system is needed.** ID scans and signatures are stored in PostgreSQL. Uploads are limited to 5 MB per file and 6 MB per request, both in Spring and in nginx.
- The application VM stores nothing on local disk except logs.
- A possible future improvement, which would need a code change: move ID scans to encrypted object storage, to keep database backups smaller.

### 3.4 Caching [C]
- **No cache service is needed.** There is no Redis or Memcached.
- HTTP sessions are held **in the backend's memory** (the Spring default), with no external session store.

### 3.5 Backup and restoration [E, based on how sensitive the data is]
- **Backup method:**
  - a **daily full backup**, either `pg_dump -Fc` or a physical base backup
  - **continuous WAL archiving** for point-in-time recovery.
- **Suggested starting targets:** a recovery point objective (RPO) of 15 minutes or less and a recovery time objective (RTO) of 4 hours or less **[Q]**.
- **Protection:**
  - **encrypt** backups at rest and in transit
  - store them **off the database VM**, in the shared LGC backup service
  - copy them to a **second site or zone** for disaster recovery.
- **Backup storage:** about 2–3 times the database size, depending on retention. Start with **100 GB minimum / 200 GB recommended**.
- **Retention [Q]:** the audit log is evidence-grade (hash-chained and append-only). CIABOC policy and the law must set how long backups, audit data, ID scans and signatures are kept.
- **Restore testing:** restore **at least once a quarter**. After each restore, run the audit **integrity check** (screen 15) to confirm the hash chain is unbroken.
- **Access:** limit restore access to named DBAs, because backups contain identity documents.
- **Application VM:** the images are rebuilt from git, so a VM snapshot or a configuration backup is enough. It holds no data that needs backing up.

---

## 4. Deployment Requirements

### 4.1 Deployment method [C/E]
- **[C]** There are two Docker images:
  - **`backend/Dockerfile`:** a multi-stage build (Maven build, then an `eclipse-temurin:21-jre` runtime) that runs as non-root user uid 10001. Its build context is the **repository root**, because the build packages `database/migrations` into the JAR.
  - **`frontend/Dockerfile`:** a Node build, then `nginx:1.27-alpine`.
- **[E] Recommended method:** Docker Engine with Docker Compose on a single application VM. Kubernetes is **not required**. If the tenant already offers a shared Kubernetes or OpenShift platform, the application can run there in its own namespace (see §7).
- **[C]** The existing `docker-compose.yml` is a local/test stack. A **production compose file or manifest is needed**. This is deployment configuration, not an application code change. It should:
  - leave out the `db` service when an external PostgreSQL server is used, and **never publish port 5432** (the current file publishes it)
  - add `restart: unless-stopped` and health checks for the backend and frontend. Check that the runtime image contains a probe tool such as `curl` or `wget`, or probe from outside the container
  - configure Docker log rotation (`max-size` and `max-file`)
  - set container memory limits, so that `MaxRAMPercentage` sizes the heap correctly
  - keep the upstream name `backend:8080`, which is **hard-coded** in `frontend/nginx.conf`. The backend container or service must be reachable as `backend`.

### 4.2 Runtime environments and dependencies [C]
- **Application VM:** only **Docker Engine and Compose**. Java and Node run inside the images.
- **Base images (Docker Hub):** `eclipse-temurin:21-jre`, `nginx:1.27-alpine`, `postgres:16` (non-production only), and, for builds only, `maven:3.9-eclipse-temurin-21` and `node:20-alpine`.
- **Maintenance items:**
  - **Node 20 reached end-of-life in April 2026.** Move the build stage to a supported Node LTS.
  - **Spring Boot 3.5.0** is the first 3.5 release. Upgrade to the latest 3.5.x patch, and confirm that the 3.x line is still within its support window.
  - **Pin image tags,** preferably to digests, so that builds are reproducible.
  - **Remove the `npm install` fallback** in the frontend Dockerfile (`npm ci || npm install`), so that builds always use the lock file.

### 4.3 Environment variables [C] (names only; values are secrets or set per environment)

| Variable | Purpose | Secret? |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` | PostgreSQL connection | No |
| `DB_PASSWORD` | PostgreSQL password | **Yes** |
| `APP_AUTH_MODE` | `dev` (sign-in with e-mail only) or `sso`. **Must be `sso` in production** | No |
| `APP_SSO_LOGIN_URL` | SSO start URL | No |
| `APP_BOOTSTRAP_ADMIN_EMAIL`, `APP_BOOTSTRAP_ADMIN_NAME` | First administrator, created only when there are no staff accounts | No (but it is personal data) |
| `APP_TIME_ZONE` | Business-day boundary (`Asia/Colombo`) | No |
| `APP_CARD_SECRET` | HMAC key for signing NFC card data. At least 32 characters and **must stay stable**. **The backend refuses to start in `sso` mode without it** | **Yes** |
| `SESSION_COOKIE_SECURE` | `true` behind HTTPS | No |
| `SESSION_TIMEOUT`, `SERVER_PORT` | Optional (defaults: 30 minutes, 8080) | No |
| `SPRING_FLYWAY_USER`, `SPRING_FLYWAY_PASSWORD` | Optional: a separate migration role (see §6.5). These are standard Spring Boot properties, so no code change is needed | Password: **Yes** |
| `VITE_NFC_BRIDGE_URL` | Frontend **build-time** override of the NFC bridge address | No |
| `NFC_BRIDGE_ALLOWED_ORIGINS`, `NFC_BRIDGE_PORT`, `NFC_BRIDGE_READER` | Set on each reception PC, not in LGC | No |

The backend also reads an optional `.env` file from its working directory (`spring.config.import`). In LGC, inject the values as environment variables or secrets instead of placing a `.env` file on the server.

### 4.4 Web server and reverse proxy [C/E]
- **[C]** Keep the application's own nginx container. It serves the SPA, proxies `/api/` and sets the security headers.
- **[E]** A **shared LGC reverse proxy or load balancer** sits in front and terminates TLS. Requirements:
  - **A dedicated hostname, served at the root path.** The SPA uses absolute paths (`/api`, `/reception` and so on), so it cannot be served under a sub-path.
  - Allow request bodies of up to **6 MB** (ID scan uploads).
  - Pass `Host` and `X-Forwarded-For` through, and do not rewrite cookies.
  - Do not cache `/api/*` responses. ID scans are sent with `Cache-Control: no-store`.
  - HTTP/1.1 is enough. The application uses polling, not WebSockets or server-sent events.
- **[C] Forwarded protocol:** `frontend/nginx.conf` sets `X-Forwarded-Proto $scheme`. Behind a TLS-terminating proxy, `$scheme` is `http`, so the backend is never told that the user connected over HTTPS. This does not matter today. It must be fixed in nginx configuration **before SSO is added**, because an OIDC or SAML redirect URI built from this header would start with `http://`.

### 4.5 CI/CD [C]
- **The repository has no CI/CD pipeline.** README "Next steps" #6 lists one as a to-do.
- **Required pipeline:** for example GitLab CI, Jenkins, or GitHub Actions on a runner that can reach LGC. It should:
  1. run `mvn test`
  2. build the frontend
  3. build both images
  4. scan the images for vulnerabilities
  5. push them to a **private container registry**
  6. run `scripts/smoke-test.mjs` against a **throwaway** PostgreSQL database with `APP_AUTH_MODE=dev`, for example in CI containers
  7. deploy to staging, and then to production after approval.
- **Staging and the smoke test:** the smoke test signs in through the development endpoint. Once staging runs in `sso` mode, the smoke test must run in a separate throwaway environment, not on staging.
- **Build-time internet access:** builds need Maven Central, the npm registry and Docker Hub, unless LGC provides mirrors or proxies.

### 4.6 Background services and scheduled jobs [C]
- **None at present.** The only start-up tasks are the Flyway migrations and creation of the bootstrap administrator, which happens only when the staff table is empty.
- **Future [Q]:** a retention and purge job for ID scans and signatures, once a retention policy exists. It would run inside the backend and needs no extra infrastructure.
- **Infrastructure-level jobs:** database backups, WAL archiving, OS patching, certificate renewal and log shipping.

---

## 5. Networking

### 5.1 Ports and protocols

| # | Source | Destination | Port / protocol | Purpose | Status |
|---|---|---|---|---|---|
| 1 | CIABOC staff devices and the queue display | Shared reverse proxy / LB | **443/TCP HTTPS** | All application use | Required |
| 2 | Shared reverse proxy / LB | App VM: frontend nginx | 80/TCP HTTP (or the published port, default 8081); internal only | Upstream | Required |
| 3 | Frontend nginx container | Backend container | 8080/TCP HTTP, **on the Docker internal network only** | `/api/` proxy | Required; not published on the host |
| 4 | LB health probe | App VM | 80 or 8081 (`/`). The backend's `/actuator/health` is on port 8080 and must be probed directly. **nginx proxies only `/api/`, so `/actuator/health` is not reachable through nginx** | Health checks | Required |
| 5 | App VM (backend) | PostgreSQL | **5432/TCP**, TLS recommended | Database; up to 10 pooled connections per instance | Required |
| 6 | Admin bastion / VPN | App VM and DB VM | 22/TCP SSH | Administration | Required; restricted access |
| 7 | App and DB VMs | Shared monitoring and logging platform | As the platform defines (for example 9100, 514/6514 or 443) | Metrics and logs | Recommended |
| 8 | DB VM | Shared backup service | As the platform defines | Backups and WAL archive | Required |
| 9 | App and DB VMs | DNS, NTP, OS package mirror, container registry | 53, 123, 443 | Platform services. **NTP matters:** audit timestamps and business-day boundaries depend on the correct time | Required |
| 10 | Backend | SSO identity provider (Keycloak, Entra ID or an LGC IdP) | 443/TCP HTTPS | OIDC or SAML back-channel calls (token and JWKS endpoints) | **Future**, once SSO is integrated |
| 11 | Backend | SMTP or SMS gateway | 587 or 443 | Host notifications (README "Next steps" #4) | **Future [Q]** |
| 12 | Reception PC browser | `127.0.0.1:47800` on the same PC | HTTP over loopback | NFC bridge | Client side only; no LGC rule needed |
| 13 | Staff browsers | `fonts.googleapis.com`, `fonts.gstatic.com` | 443 | Web fonts (Inter and Oswald), loaded by `index.html` | Optional: without them the browser falls back to system fonts. Self-hosting the fonts is recommended |

### 5.2 Public-facing and private components
- **No component needs to be on the public internet [E].** The users are CIABOC staff on CIABOC premises, plus a queue display in the reception area.
- The application should be reachable **only from CIABOC networks**, through the Lanka Government Network (LGN), a site-to-site VPN or a private link to LGC **[Q]**.
- **Unauthenticated endpoints [C]:**
  - `/api/auth/config`
  - `/api/auth/csrf`
  - `/api/auth/dev-login` (returns 403 in `sso` mode)
  - `/api/public/**` (queue tokens and a coarse status only)
  - `/actuator/health`

  These are a further reason to keep the application off the internet.
- **Private components:** the backend (port 8080) and PostgreSQL (port 5432). Neither may ever be exposed outside the tenant's private network.

### 5.3 Domain and subdomain
- **Production:** one hostname, for example `rvm.ciaboc.gov.lk` (the example in the README) **[Q]**. Confirm the name and who owns the DNS.
- **Optional:** separate hostnames for staging and dev (for example `rvm-uat…`).
- **Where each hostname must also be registered:**
  - in `NFC_BRIDGE_ALLOWED_ORIGINS` on the reception PCs
  - as a redirect URI in the IdP, once SSO is added.

### 5.4 IP addresses
- **No static public IP is needed** if access is limited to private networks. If stakeholders want access from the internet (for example from host officers' phones), the shared LB would use one public IP, and that changes the security assessment.
- Static **private** IPs, or stable DNS names, are needed for the app VM and the DB VM. Firewall rules and PostgreSQL's `pg_hba.conf` depend on them.
- CIABOC's site or egress IP ranges are needed for the allow-list **[Q]**.

### 5.5 Firewall requirements
- Inbound 443 to the LB: only from CIABOC source ranges.
- App VM: accept traffic only from the LB (port 80 or 8081), plus SSH from the bastion.
- Database: accept 5432 only from the production app VM.
- Outbound from the app VM: deny by default. Allow DNS, NTP, the registry, the package mirror and the monitoring and backup endpoints. Later, also allow the IdP and the SMTP or SMS gateway.
- East-west: other tenant applications must have no access to this application's VMs or database.

### 5.6 Internet access
- **At runtime: none [C].** The backend makes no outbound HTTP calls.
- **For builds and patching:** Maven Central, npm, Docker Hub and the OS repositories, directly or through LGC mirrors or proxies.
- **For client browsers:** Google Fonts only, and that is optional (row 13).

### 5.7 Load balancing
- An L7 reverse proxy or load balancer is needed for TLS termination and host-based routing. **A single backend instance is enough [E].**
- If more than one instance is ever run, **sticky sessions are mandatory**, because each instance holds its sessions in its own memory [C]. The alternative is an external session store (Spring Session with JDBC or Redis), which needs a code change.

### 5.8 Integration with other applications and services
- **Current [C]:** none. The system is self-contained.
- **Planned [C, README]:** SSO (OIDC or SAML) for staff sign-in. SSO groups would map to application roles through the `role_mapping` table.
- **Possible [Q]:** host notifications by e-mail or SMS, and synchronising the staff list from HR or a directory.

---

## 6. Security and Authentication

### 6.1 Authentication and authorisation [C]
- **No passwords are stored.** Staff are identified by e-mail address, which must match an active staff record that has at least one role.
- **`APP_AUTH_MODE=dev`** (the current default) lets anyone sign in by typing a registered staff e-mail address, **with no password or SSO**. **This is acceptable only in development and test.**
- **Sessions:** server-side and held in memory. The cookie is HttpOnly with `SameSite=Lax`, and is marked `Secure` when `SESSION_COOKIE_SECURE=true`. The session id is rotated at sign-in. The default timeout is 30 minutes.
- **CSRF:** the `XSRF-TOKEN` cookie with the `X-XSRF-TOKEN` header. Form login, HTTP Basic and the default logout endpoint are all disabled.
- **Roles:** six roles (Receptionist, Host officer, Gate officer, Security supervisor, Management, System administrator). Every endpoint checks the role with `@PreAuthorize`.
- **Audit:** every sign-in, every change and every view of an ID scan is written to the hash-chained audit log.

### 6.2 SSO integration (Keycloak / Entra ID / LGC IdP)
- **[C] SSO is not implemented,** but the application is prepared for it:
  - screen 01 is the SSO landing page
  - `APP_SSO_LOGIN_URL` is already wired to it
  - the `role_mapping` table maps SSO groups to roles
  - the README proposes `spring-boot-starter-oauth2-client` (OIDC) or the SAML module.
- **Needed from the platform [Q]:**
  - **Which IdP:** an LGC shared Keycloak, CIABOC's Entra ID, or another.
  - **A client registration** with the redirect URI on the application's hostname.
  - **Claims:** an **e-mail claim is mandatory**, because accounts are matched by e-mail. A groups or roles claim is optional.
  - **The MFA policy.**
- **Related configuration:** the forwarded-protocol fix in §4.4.
- **SSO is a go-live blocker.** Production must run with `APP_AUTH_MODE=sso` and with `APP_CARD_SECRET` set.

### 6.3 SSL/TLS certificates
- **TLS is mandatory:**
  - **Camera:** browsers allow camera access only on secure origins, and the ID scanner checks `window.isSecureContext`.
  - **Cookies:** session cookies must be marked `Secure`.
- **Certificates:** one per hostname (production, plus staging and dev if they are exposed), terminated at the shared LB. The reception PCs and host officers' phones must trust the issuing CA (a government or public CA).
- **Database:** TLS between the backend and PostgreSQL is recommended. It is enabled with `sslmode` parameters in the JDBC URL. Today the URL is built from `DB_HOST`, `DB_PORT` and `DB_NAME`, so the developers need to confirm how to supply these parameters **[Q]**.
- **NFC bridge:** no certificate needed. It uses plain HTTP on the loopback address, which browsers treat as a trustworthy origin, and it already answers Chrome's Private Network Access preflight. The page's CSP, however, must allow it (blocker B3).

### 6.4 Secrets management
- **Secrets:**
  - `DB_PASSWORD`
  - `APP_CARD_SECRET`
  - the migration role password, if a separate role is used
  - the future SSO client secret
  - the future SMTP or SMS credentials.
- **Storage:** use the LGC secrets service or vault if one exists. Otherwise use a root-only (`0600`) environment file outside the repository, injected into the containers. **Never put secrets in images or in git.** `.env` is git-ignored [C].
- **`APP_CARD_SECRET` must stay stable and be backed up securely.** Changing it invalidates every NFC card already issued. Rotate it only at a time when no cards are out.
- **Separation:** each environment gets its own credentials and card secret. Production values must not be reused in staging or dev.

### 6.5 Developer and administrator access
- **Production:** no standing developer access. Deployments go through the pipeline. Break-glass access goes through a bastion or VPN, with MFA and session logging.
- **Database roles:**
  - **Runtime role:** least privilege, meaning DML on the application tables only and `INSERT`/`SELECT` only on `audit_event`. **It must not own the tables.** A table owner can disable the triggers that make the audit log append-only, so the guarantee in migration V2 holds only when the runtime role is not the owner.
  - **Migration role:** a separate owner role for Flyway, supplied through `SPRING_FLYWAY_USER` and `SPRING_FLYWAY_PASSWORD`. No code change is needed.
  - **`btree_gist`:** either created in advance by the DBA, or created at the first migration by the owner role, which needs `CREATE` on the database (the extension is trusted).
- **Application administration:** done in the application (screen 14, System administrator role), and every action is audited.
- **Staging and dev:** developer SSH and database access are acceptable, but **production personal data must never be copied to them**.

### 6.6 Data sensitivity and isolation [C/E]
- **The system holds highly sensitive personal data:**
  - national ID, passport and driving-licence numbers
  - full names, dates of birth, addresses, mobile numbers and e-mail addresses
  - **images of identity documents**
  - **handwritten signatures**
  - records of who visited which officer at an anti-corruption commission, and why. These could identify complainants or witnesses
  - vehicle plates and movements
  - staff e-mail addresses and roles.
- **Applicable rules:** the Personal Data Protection Act No. 9 of 2022, together with CIABOC's own classification policy **[Q]**.
- **Personal data also appears in the application logs [C]:**
  - On a constraint violation, the backend logs the raw PostgreSQL error at WARN level. The error can include key values, such as a visitor's ID number.
  - At first start, the backend logs the bootstrap administrator's e-mail address.

  Central logging must therefore be access-controlled to the same standard as the database.
- **Required controls:**
  - encryption at rest for VM disks, database volumes and backups
  - TLS in transit
  - network isolation from other tenant applications
  - restricted DBA access
  - a defined retention period for audit and log data
  - a penetration test before go-live (README §8).
- **NFC cards:** the cards hold personal data that anyone with an NFC phone can read. Collecting and clearing cards at check-out is an operational control, not an infrastructure one.

---

## 7. Shared Infrastructure Opportunities

| Resource | Share? | Conditions / notes |
|---|---|---|
| **Reverse proxy / L7 load balancer / WAF** | **Yes, shared** | Host-based routing to this app's hostname. 6 MB body limit. Certificates managed centrally. CIABOC source allow-list on this hostname. WAF rules must allow multipart uploads of up to 6 MB and base64 signature payloads in JSON |
| **Authentication (Keycloak / IdP)** | **Yes, shared** | A dedicated client (or realm) for this application. Must provide an e-mail claim; a groups claim is optional |
| **Monitoring (metrics and uptime)** | **Yes, shared** | Probe `/actuator/health` and collect VM and container metrics. Actuator exposes only `health` [C]; Prometheus metrics would need a configuration change |
| **Central logging** | **Yes, shared, with restricted access** | Ship container stdout and the nginx logs. The logs contain personal data (§6.6), so access must be limited to authorised CIABOC and platform staff |
| **Backup service** | **Yes, shared** | Encrypted, with access scoped to this application or tenant, an offsite copy, and restore testing |
| **Container registry** | **Yes, shared** | A private project or repository for the two images, with image scanning |
| **CI/CD runners** | **Yes, shared** | Build jobs need no special privileges. The smoke test needs a throwaway PostgreSQL container |
| **Container platform** (Kubernetes or OpenShift, if LGC provides one) | **Optional** | Acceptable in a dedicated namespace with network policies, a secrets store and resource quotas. Otherwise use the small Docker VM in the baseline |
| **Bastion / VPN, DNS, NTP, patch mirrors** | **Yes, shared** | Standard platform services |
| **Non-production PostgreSQL** | **Yes, shared** | A dedicated database and role on a non-production cluster is fine for staging. The data must be synthetic |
| **Production PostgreSQL server** | **Conditional** | See below |

### Components that need dedicated resources or isolation

1. **Production database: a dedicated PostgreSQL instance is recommended** (one small VM). The reasons:
   - **Data sensitivity.** Identity-document images and the visitor records of an anti-corruption body should not share a database process, superuser accounts or backup sets with unrelated applications.
   - **Audit integrity.** The append-only audit table depends on triggers. A cluster superuser or the table owner can disable them, and on a shared cluster every cluster superuser has that power.
   - **Privileged features.** The application needs `btree_gist`, triggers and advisory locks, and Flyway runs DDL at every start-up.
   - **Acceptable alternative:** a shared, managed PostgreSQL 16 cluster, provided it offers a dedicated database, dedicated roles with separate owner and runtime roles, `btree_gist`, encryption at rest, per-database backup and restore, and a restricted, audited DBA group. The CIABOC data owner must agree **[Q]**. The application needs about 10–15 connection slots.
2. **Production application runtime: a small dedicated VM, or a dedicated namespace.** It holds secrets (`APP_CARD_SECRET`, database credentials) and keeps sessions in memory while personal data passes through it. It must not share a host with unrelated workloads unless the platform isolates them.
3. **Non-production separated from production.** The smoke test creates test staff and data and must never reach the production database. Staging and dev may share infrastructure with other applications' non-production environments.

---

## 8. Scalability and Availability

### 8.1 Users and workload
- **The codebase does not specify concurrent users, visitors per day or vehicles per day [Q].**
- **What the code does show [C]:**
  - six roles
  - live screens poll every 10 seconds
  - by default, a host can have at most 25 visits a day (a configurable business limit, not a measure of traffic)
  - uploads of up to 5 MB
  - no batch processing.
- **[E]** This is an internal office workload: one organisation's reception desk and gate. One backend instance of the size above should be enough. Confirm this with a load test on staging once user numbers are known.

### 8.2 Scaling
- **Scale vertically first.** Add RAM to the app VM (the heap grows automatically through `MaxRAMPercentage`), and add RAM and storage to the database.
- **Horizontal scaling** is not needed now. If it is ever needed, use LB session affinity or add a shared session store (a code change). The database-side concurrency controls (advisory locks and unique constraints) already work with several instances [C].

### 8.3 High availability [E]
- **The codebase states no HA requirement [Q].**
- The system supports physical security at reception and the vehicle gate, so a **manual paper fallback procedure** is recommended for outages.
- **Baseline:** one instance of each tier, with automatic container restart, VM auto-recovery on the hypervisor, and quick redeployment from the registry.
- **If HA is required:**
  - two app instances behind the LB with sticky sessions (users on a failed node must sign in again)
  - a PostgreSQL primary with a streaming replica and failover (for example Patroni, or a managed HA service)
  - in total, about one extra app VM and one extra DB VM (§9).

### 8.4 Disaster recovery [E]
- **What is kept for recovery:**
  - database backups and WAL archives, encrypted and replicated to a second LGC site or zone
  - container images in the registry
  - configuration in git or in a secrets vault.
- **Suggested targets:** an RPO of 15 minutes and an RTO of 4 hours **[Q]**.
- **The DR runbook must cover:**
  - restoring the database and checking the audit chain on screen 15
  - restoring `APP_CARD_SECRET` (without it, cards already issued fail verification)
  - redeploying the containers
  - updating DNS.

### 8.5 Monitoring and logging
- **Health checks:** HTTP checks on `/actuator/health` (backend, port 8080) and `/` (nginx).
- **Metrics:**
  - VM CPU, RAM and disk
  - container restarts
  - PostgreSQL connections, database size, backup and WAL-archive status, and long-running queries
  - **database disk growth**, the main capacity risk because ID scans are stored in the database.
- **Logs:**
  - Spring Boot writes to stdout; nginx writes access and error logs.
  - Configure Docker log rotation.
  - Ship the logs to central logging with restricted access (§6.6).
- **Alerts:**
  - a failed health check
  - disk usage above 80%
  - a failed backup or WAL archive
  - certificate expiry
  - connection-pool exhaustion.
- **Business audit:** the audit log stays inside the application (screen 15), with its hash-chain integrity check. It is separate from infrastructure logging.

---

## 9. Consolidated Resource Table

**All vCPU, RAM and storage values in this table are per instance.** The totals table below sums them for each environment. Storage is SSD or block storage.

| Component | Environment | VM Count | Min vCPU | Recommended vCPU | Min RAM (GB) | Recommended RAM (GB) | Storage (GB) | Shared/Dedicated | Justification |
|---|---|---|---|---|---|---|---|---|---|
| App VM (nginx + Spring Boot on Docker) | Development (optional) | 1 | 2 | 2 | 4 | 4 | 40 | Dedicated VM, or a namespace on a non-production container platform | Shared integration and SSO testing. Can also run a PostgreSQL 16 container. Developers mainly work locally |
| App VM, all-in-one (nginx + backend + PostgreSQL 16 container) | Testing / staging | 1 | 2 | 2 | 4 | 8 | 60 | Dedicated VM; can use a non-production shared PostgreSQL instead of the container | UAT and SSO integration. Same layout as production. Synthetic data only |
| App VM (nginx + Spring Boot on Docker) | Production | 1 | 2 | 2 | 4 | 8 | 40 min / 60 rec | Dedicated (small) | JVM heap of about 1–1.5 GB plus headroom. In-memory sessions mean one instance. No data on disk |
| PostgreSQL 16 | Production | 1 | 2 | 2 | 4 | 8 | 50 min / 100 rec | **Dedicated recommended**; a shared cluster is acceptable under the §7 conditions | Sensitive data and ID images stored in the database. Append-only audit triggers. `btree_gist`. Linear growth with no purge job |
| Backup storage (PostgreSQL dumps + WAL) | Production | 0 (service) | n/a | n/a | n/a | n/a | 100 min / 200 rec | Shared LGC backup service | Encrypted, with an offsite copy. About 2–3 times the database size, depending on retention |
| Shared reverse proxy / LB, IdP, monitoring, logging, registry, CI runners | All | 0 (shared) | n/a | n/a | n/a | n/a | n/a | Shared | Consumed as tenant services. No dedicated VMs needed |

### Totals per environment (sums of the rows above)

| Environment | VMs | Min vCPU | Rec vCPU | Min RAM (GB) | Rec RAM (GB) | Min Storage (GB) | Rec Storage (GB) |
|---|---|---|---|---|---|---|---|
| Development (optional) | 1 | 2 | 2 | 4 | 4 | 40 | 40 |
| Testing / staging | 1 | 2 | 2 | 4 | 8 | 60 | 60 |
| Production, dedicated DB (recommended) | 2 | 4 | 4 | 8 | 16 | 90 + 100 backup | 160 + 200 backup |
| Production, shared DB cluster (alternative) | 1, plus a DB quota | 2, plus about 1 vCPU of cluster capacity | 2, plus about 1 vCPU of cluster capacity | 4, plus about 2 GB of cluster capacity | 8, plus about 4 GB of cluster capacity | 40 + 50 DB quota + 100 backup | 60 + 100 DB quota + 200 backup |
| **Grand total (dev + staging + production with dedicated DB)** | **4** | **8** | **8** | **16** | **28** | **190 + 100 backup** | **260 + 200 backup** |
| Grand total without the optional dev VM | 3 | 6 | 6 | 12 | 24 | 150 + 100 backup | 220 + 200 backup |
| Optional HA add-on (production) | +2 | +4 | +4 | +8 | +16 | +90 | +160 |

All figures are **[E]** estimates for a single-site internal workload. Review them once the user and visitor volumes in §10.3 are confirmed.

---

## 10. Assumptions and Outstanding Requirements

### 10.1 Confirmed from the codebase [C]
- A three-tier monolith: a React 18 SPA on nginx, a Spring Boot 3.5.0 / Java 21 API, and PostgreSQL 16 managed by Flyway (V1–V5, 15 tables).
- Docker images exist for the backend (running as non-root) and the frontend. There is no Kubernetes manifest, no production compose file and no CI pipeline.
- The backend makes no outbound calls, runs no scheduled jobs, and uses no cache or object storage.
- Sessions are held in memory. The SPA and API must share an origin. Uploads are limited to 5 MB per file and 6 MB per request.
- ID scans and signatures are stored in the database.
- The database must support `btree_gist`, PL/pgSQL triggers, GiST exclusion constraints and advisory locks.
- HTTPS is required for camera ID scanning.
- SSO is not implemented, and the `dev` auth mode signs users in by e-mail only. In `sso` mode the backend refuses to start without `APP_CARD_SECRET`.
- The NFC bridge runs on the reception PCs, listening on `127.0.0.1:47800`.
- The application logs can contain personal data (§6.6).

### 10.2 Estimated (not confirmed) [E]
- All vCPU, RAM and storage figures in §2 and §9.
- Per-record storage sizes: about 0.2–0.8 MB per ID scan and about 20–100 KB per signature.
- The RPO and RTO targets, and the backup storage size.
- The judgement that one instance can handle the load.

### 10.3 Information needed from developers or stakeholders [Q]
1. The development team or vendor, and the support model after go-live.
2. Workload figures:
   - number of staff users per role, and concurrent users
   - visitors per day and vehicle movements per day
   - opening hours
   - number of sites, reception desks and gates.
3. Whether access is internal only (LGN or VPN), or whether host officers' phones need access from outside CIABOC networks.
4. The production hostname, who owns the DNS, and which certificate authority to use.
5. The IdP (LGC Keycloak, Entra ID or another), the claims it provides, and the MFA policy.
6. Whether the CIABOC data owner accepts a shared PostgreSQL cluster, or requires a dedicated instance.
7. Retention periods for ID scans, signatures, visit records, the audit log, backups and logs, and the data classification.
8. HA, RPO and RTO requirements, and whether a manual paper fallback is acceptable during an outage.
9. Whether e-mail or SMS host notifications are in scope (they would need outbound SMTP or SMS access).
10. CIABOC's office egress IP ranges, for the allow-list.
11. Whether the reception PCs and the queue display can reach Google Fonts, or whether the fonts should be self-hosted.
12. Whether any real personal data was ever loaded into the MongoDB Atlas demo environment (an external cloud service). If it was, the data owner must decide how it is removed (see B4).

### 10.4 Deployment blockers and dependencies

| # | Blocker / dependency | Impact | Owner |
|---|---|---|---|
| B1 | **SSO is not implemented.** Production cannot run in `dev` mode, which accepts sign-in with an e-mail address alone. The nginx forwarded-protocol fix (§4.4) must be made at the same time | Go-live blocker | Developers and the identity team |
| B2 | **TLS certificate and HTTPS hostname** | Camera ID scanning and `Secure` cookies do not work without HTTPS | Infrastructure |
| B3 | **The frontend nginx CSP blocks the NFC bridge.** The policy is `default-src 'self'` with no `connect-src`, so the browser blocks calls to `http://127.0.0.1:47800` when the app is served by the nginx image. It works only on the Vite dev server, which sets no CSP. The CSP must allow the bridge origin. This is a configuration change for the developers and was not made as part of this assessment | Issuing, checking and erasing NFC cards does not work in the Docker or production deployment | Developers |
| B4 | **Data hygiene before go-live.** A developer workstation holds two git-ignored database dumps in `database/backups/` (dated 2026-11-25, about 0.8 MB in total). Its local `.env` also still holds connection settings for the retired MongoDB Atlas demo. Delete the dumps if they hold real personal data. Revoke the Atlas credentials and decommission the Atlas cluster | Data protection and data residency | Developers and the data owner |
| B5 | **Production compose file or manifest.** The existing compose file is for local/test use and publishes PostgreSQL port 5432 | Security and operability | Developers / DevOps |
| B6 | **CI/CD pipeline and private registry**, including a throwaway environment for the smoke test | Repeatable, auditable deployments | DevOps |
| B7 | **Supported build images.** Node 20 is end-of-life. Pin and refresh the base images, and move Spring Boot to the latest supported patch | Security patching | Developers |
| B8 | **Least-privilege database roles:** a runtime role that does not own the tables, a separate migration role, and `btree_gist` | Integrity of the audit log | DBA |
| B9 | **README §8 pre-production checklist:** backups, a retention policy, a penetration test and the official logo | Go-live readiness | Infrastructure, security and CIABOC |
| B10 | **Reception PC preparation:** JDK 17 or later, an NFC reader, a webcam, and `NFC_BRIDGE_ALLOWED_ORIGINS` set to the production URL | The NFC card feature | CIABOC IT (client side) |

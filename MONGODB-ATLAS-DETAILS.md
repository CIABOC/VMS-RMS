# MongoDB Atlas – database details (demo)

Reference for the temporary MongoDB Atlas setup used on branch `demo/mongodb-atlas`.
For how to switch between MongoDB and PostgreSQL, see [MONGODB-DEMO.md](MONGODB-DEMO.md).

> Snapshot taken 2026-11-25, after importing the PostgreSQL data. Counts change as the demo is used.
> No passwords or personal data are in this file. The connection string lives only in the git-ignored `.env`.

---

## 1. Cluster

| Item | Value |

|---|---|
| Provider | MongoDB Atlas |
| Cluster host (SRV) | `rec.ln6tb3p.mongodb.net` |
| Cluster type | 3-node replica set (supports multi-document transactions) |
| Replica set name | `atlas-am2yu1-shard-0` |
| Nodes | `ac-iiykbga-shard-00-00.ln6tb3p.mongodb.net:27017`<br>`ac-iiykbga-shard-00-01.ln6tb3p.mongodb.net:27017`<br>`ac-iiykbga-shard-00-02.ln6tb3p.mongodb.net:27017` |
| MongoDB version | 8.0 |
| Auth database | `admin` |
| TLS | Required (always on in Atlas) |
| Network latency from the office | about 70 ms per round trip |

## 2. Connection

| Setting (`.env`) | Value |
|---|---|
| `MONGODB_URI` | `mongodb+srv://<user>:<password>@rec.ln6tb3p.mongodb.net/?retryWrites=true&w=majority&appName=ciaboc-rvm` |
| `MONGODB_DATABASE` | `ciaboc_rvm` |

- The database user and password are in the Atlas credentials file and in `.env`. Never commit them.
- The backend reads them through `spring.data.mongodb.uri` / `spring.data.mongodb.database` in `backend/src/main/resources/application.yml`.
- Your machine's IP must be on the Atlas **Network Access** list.
- On this office network, Node.js can't resolve the `mongodb+srv` DNS record using the default DNS. The import script then retries automatically with public DNS (8.8.8.8 / 1.1.1.1). The Java backend connects normally.

## 3. Databases

| Database | Purpose |
|---|---|
| `ciaboc_rvm` | Application data (the only database the app uses) |
| `admin`, `local` | Atlas system databases – do not use |

`ciaboc_rvm` totals at the snapshot: 16 collections, 146 documents, about 270 KB of data (about 0.8 MB on disk), 40 indexes.

## 4. Collections overview

Collection names match the PostgreSQL table names. Ids are numeric (`Long`) and are the same ids as in PostgreSQL.

| Collection | Documents | What it holds | PostgreSQL source |
|---|---:|---|---|
| `staff_user` | 6 | Staff accounts and their roles | `staff_user` + `staff_role` |
| `role_mapping` | 0 | SSO group → application role | `role_mapping` |
| `system_setting` | 6 | Configurable limits (screen 14) | `system_setting` |
| `visitor_category` | 2 | Visitor categories and their rules | `visitor_category` |
| `acknowledgement_text` | 1 | Versioned acknowledgement (EN / SI / TA) | `acknowledgement_text` |
| `visitor` | 5 | Visitor profiles | `visitor` (without scan bytes) |
| `visitor_id_scan` | 1 | Identity scan files (binary) | `visitor.id_scan*` columns |
| `appointment` | 1 | Host appointments | `appointment` |
| `visit` | 5 | Visits and their workflow state | `visit` |
| `visit_item` | 0 | Items declared on arrival | `visit_item` |
| `device_custody` | 0 | Devices held at reception | `device_custody` |
| `visitor_card` | 0 | NFC visitor cards issued | `visitor_card` |
| `vehicle` | 0 | Registered vehicles | `vehicle` |
| `vehicle_movement` | 0 | Gate entries and exits | `vehicle_movement` |
| `audit_event` | 106 | Tamper-evident audit trail (hash chain) | `audit_event` |
| `counters` | 13 | Next-id counters (replaces PostgreSQL sequences) | `*_id_seq` sequences |

Imported from PostgreSQL: 96 audit events. The other 10 audit events are sign-ins and sign-outs recorded while testing on Atlas.

## 5. Collection details

General conventions:
- `_id` is the numeric id, except in `system_setting` (setting key) and `counters` (collection name).
- Field names are camelCase versions of the old column names (`full_name` → `fullName`).
- Empty (null) fields are left out of the document rather than stored as `null`.
- Timestamps are BSON `Date` (UTC, millisecond precision).
- Date-only values (`visitDate`, `dateOfBirth`) are stored as midnight UTC.
- Links between collections are stored as ids (`hostId`, `visitorId`, …). There are no embedded copies.
- `_class` (on some documents) is a Spring Data type hint and can be ignored.

### `staff_user`
| Field | Type | Notes |
|---|---|---|
| `_id` | Long | |
| `email` | String | unique, case-insensitive |
| `fullName`, `designation`, `department`, `mobile` | String | |
| `active` | Boolean | |
| `roles` | Array of String | `SYSTEM_ADMIN`, `RECEPTIONIST`, `HOST_OFFICER`, `GATE_OFFICER`, `SECURITY_SUPERVISOR`, `MANAGEMENT` |
| `createdAt` | Date | |

Snapshot: 1 system admin, 2 receptionists, 1 host officer, 2 gate officers.

### `role_mapping`
`_id` Long, `ssoGroup` String, `role` String. The pair (`ssoGroup`, `role`) is unique.

### `system_setting`
| Field | Type | Notes |
|---|---|---|
| `_id` | String | setting key |
| `value` | String | |
| `valueType` | String | `INTEGER` / `TEXT` / `BOOLEAN` |
| `description`, `updatedBy` | String | |
| `updatedAt` | Date | |

Current values:

| Key | Value |
|---|---|
| `ID_SCAN_REUSE_DAYS` | 180 |
| `HOST_RESPONSE_TIMEOUT_MINUTES` | 15 |
| `VEHICLE_MAX_STAY_HOURS` | 12 |
| `MAX_VISITS_PER_HOST_PER_DAY` | 25 |
| `MAX_ITEMS_PER_VISIT` | 20 |
| `QUEUE_REFRESH_SECONDS` | 10 |

If the collection is empty, the backend creates these defaults on start-up.

### `visitor_category`
`_id` Long, `code` String (unique), `name` String, `requiresAppointment` Boolean, `requiresDeviceCustody` Boolean, `active` Boolean.
Snapshot: 2 categories, both active and both requiring device custody; one of them also requires an appointment.

### `acknowledgement_text`
`_id` Long, `version` Int (unique), `textEn` / `textSi` / `textTa` String, `active` Boolean (at most one active), `createdAt` Date, `createdBy` String.
Snapshot: version 1, active.

### `visitor`
| Field | Type | Notes |
|---|---|---|
| `_id` | Long | |
| `fullName` | String | |
| `idType` | String | `NIC` / `PASSPORT` / `DRIVING_LICENCE` / `OTHER` |
| `idNumber` | String | stored upper case; (`idType`, `idNumber`) unique, case-insensitive |
| `mobile`, `email`, `organization`, `address` | String | |
| `dateOfBirth` | Date | midnight UTC |
| `idScanAt` | Date | set when a scan exists in `visitor_id_scan` |
| `createdAt` | Date | |
| `createdBy` | String | staff e-mail |

### `visitor_id_scan`
`_id` Long (the visitor id), `data` Binary (JPEG/PNG/PDF), `contentType` String, `scannedAt` Date.
The scans are kept apart from `visitor` so that visitor searches never load the files. Viewing a scan writes an audit event.

### `appointment`
`_id` Long, `hostId` Long → `staff_user`, `visitorId` Long → `visitor` (optional), `visitorName` String, `purpose` String, `startsAt` / `endsAt` Date, `status` String (`SCHEDULED` / `CANCELLED` / `COMPLETED`), `createdAt` Date, `createdBy` String.

### `visit`
| Field | Type | Notes |
|---|---|---|
| `_id` | Long | |
| `visitorId` | Long | → `visitor` |
| `categoryId` | Long | → `visitor_category` |
| `hostId` | Long | → `staff_user` |
| `appointmentId` | Long | → `appointment` (optional) |
| `purpose` | String | |
| `visitDate` | Date | midnight UTC |
| `tokenNo` | Int | queue token; unique per `visitDate` |
| `status` | String | `PENDING_VERIFICATION`, `PENDING_SIGNATURE`, `WAITING`, `DELAYED`, `ACCEPTED`, `DECLINED`, `IN_PREMISES`, `COMPLETED`, `CANCELLED` |
| `idVerification` | String | `REUSED_SCAN` / `NEW_SCAN` / `EXCEPTION` |
| `idVerificationNote`, `verifiedBy` | String | |
| `verifiedAt` | Date | |
| `ackTextId` | Long | → `acknowledgement_text` |
| `ackLanguage` | String | |
| `signaturePng` | String | data URL of the visitor's signature |
| `signedAt` | Date | |
| `hostResponseNote` | String | |
| `hostRespondedAt`, `delayUntil` | Date | |
| `badgeNo`, `entryApprovedBy` | String | |
| `entryApprovedAt`, `checkedOutAt` | Date | |
| `createdAt` | Date | |
| `createdBy` | String | |

Snapshot: 5 visits dated 2026-11-17 to 2026-11-20 (2 pending verification, 2 pending signature, 1 completed).

### `visit_item`
`_id` Long, `visitId` Long → `visit`, `description` String, `quantity` Int, `recordedAt` Date, `recordedBy` String.

### `device_custody`
`_id` Long, `visitId` Long → `visit`, `tagNo` String (unique while `status` = `HELD`), `deviceType` String, `description` String, `status` String (`HELD` / `RETURNED`), `receivedAt` / `returnedAt` Date, `receivedBy` / `returnedBy` String.

### `visitor_card`
`_id` Long, `visitId` Long → `visit`, `cardUid` String (unique while `status` = `ISSUED`), `cardType` String, `payloadSha256` String, `payloadBytes` Int, `status` String (`ISSUED` / `RETURNED` / `REPLACED` / `LOST`), `issuedAt` / `returnedAt` Date, `issuedBy` / `returnedBy` String, `erased` Boolean, `note` String.

### `vehicle`
`_id` Long, `plateNo` String (unique; upper case, letters and digits only), `ownerType` String (`STAFF` / `VISITOR` / `OFFICIAL` / `CONTRACTOR`), `ownerName` String, `staffId` Long → `staff_user`, `makeModel` String, `colour` String, `flagged` / `blocked` Boolean, `flagReason` String, `createdAt` Date, `createdBy` String.

### `vehicle_movement`
`_id` Long, `vehicleId` Long → `vehicle`, `direction` String (`ENTRY` / `EXIT`), `decision` String (`ADMITTED` / `DENIED`), `reason` String, `visitId` Long → `visit`, `driverName` String, `gate` String, `occurredAt` Date, `recordedBy` String.

### `audit_event`
| Field | Type | Notes |
|---|---|---|
| `_id` | Long | order of the chain |
| `occurredAt` | Date | for searching (milliseconds) |
| `occurredAtExact` | String | exact ISO time (microseconds), used in the hash |
| `actor` | String | staff e-mail |
| `action` | String | e.g. `VISIT_REGISTERED` |
| `entityType` | String | |
| `entityId` | String | |
| `details` | String | JSON |
| `prevHash` | String | hash of the previous event (unique) |
| `hash` | String | SHA-256 of this event (unique) |

Snapshot by action:

| Action | Events |
|---|---:|
| `AUTH_SIGN_IN` | 44 |
| `AUTH_SIGN_OUT` | 30 |
| `VISITOR_CREATED` | 5 |
| `STAFF_CREATED` | 5 |
| `VISIT_REGISTERED` | 5 |
| `VISIT_ID_VERIFIED` | 3 |
| `STAFF_UPDATED` | 2 |
| `CATEGORY_CREATED` | 2 |
| Other actions (1 each) | 10 |

The chain verifies end to end: screen 15 → Verify, or `GET /api/audit/verify`.

### `counters`
`_id` String (collection name), `seq` Long (last id issued).
The next new document in a collection gets `seq + 1`, for example the next visit is id 6.

## 6. Indexes

These are created by the backend on start-up (`mongo/MongoSchema.java`). They enforce the same rules as the PostgreSQL constraints.

| Collection | Index | Keys | Rule |
|---|---|---|---|
| `staff_user` | `ux_staff_email` | `email` | unique, case-insensitive |
| `role_mapping` | `ux_role_mapping` | `ssoGroup`, `role` | unique |
| `visitor_category` | `ux_category_code` | `code` | unique |
| `acknowledgement_text` | `ux_ack_version` | `version` | unique |
| `acknowledgement_text` | `ux_ack_single_active` | `active` | unique where `active = true` (one active text) |
| `visitor` | `ux_visitor_identity` | `idType`, `idNumber` | unique, case-insensitive |
| `visitor` | `ix_visitor_name` / `ix_visitor_mobile` | `fullName` / `mobile` | search |
| `appointment` | `ix_appointment_host` | `hostId`, `startsAt` | calendar lookups |
| `visit` | `ux_visit_token` | `visitDate`, `tokenNo` | unique where a token exists |
| `visit` | `ix_visit_date_status` / `ix_visit_host` | `visitDate`+`status` / `hostId`+`visitDate` | queues and dashboards |
| `visit_item` | `ix_visit_item_visit` | `visitId` | |
| `device_custody` | `ux_device_tag_held` | `tagNo` | unique while `HELD` |
| `device_custody` | `ix_device_visit` | `visitId` | |
| `vehicle` | `ux_vehicle_plate` | `plateNo` | unique |
| `vehicle_movement` | `ix_movement_vehicle` / `ix_movement_time` | `vehicleId`+`occurredAt` desc / `occurredAt` | gate screens |
| `audit_event` | `ux_audit_hash` | `hash` | unique |
| `audit_event` | `ux_audit_prev_hash` | `prevHash` | unique (the chain cannot fork) |
| `audit_event` | `ix_audit_entity` / `ix_audit_time` | `entityType`+`entityId` / `occurredAt` | audit search |
| `visitor_card` | `ux_visitor_card_active_uid` | `cardUid` | unique while `ISSUED` |
| `visitor_card` | `ix_visitor_card_visit` | `visitId` | |

## 7. How the data got here

1. A PostgreSQL backup was taken first: `database/backups/ciaboc_rvm_20261125.dump` (and `.sql`). These files are git-ignored because they contain personal data.
2. `scripts/mongo-import/import-from-postgres.mjs` copied every table into the collections above. It:
   - only reads PostgreSQL;
   - keeps all ids;
   - moves the scan files into `visitor_id_scan`;
   - sets `counters` from the PostgreSQL sequences;
   - recomputes every audit hash and refuses to import if the chain is broken.
3. To re-copy the current PostgreSQL data, overwriting Atlas:
   ```
   cd scripts/mongo-import
   node import-from-postgres.mjs --replace
   ```

## 8. Browsing the data

- **Atlas web UI:** cloud.mongodb.com → the project → cluster → **Browse Collections** → `ciaboc_rvm`.
- **MongoDB Compass / mongosh:** connect with the `MONGODB_URI` from `.env`, then open the `ciaboc_rvm` database.
- Avoid editing documents by hand while the app is running. In particular, a manually changed audit event breaks the hash chain on purpose.

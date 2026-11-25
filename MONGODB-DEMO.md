# Temporary MongoDB Atlas demo (branch `demo/mongodb-atlas`)

This branch runs the backend on MongoDB Atlas instead of PostgreSQL, for demo purposes only.
`main` is unchanged and still runs on PostgreSQL, and the PostgreSQL database is never modified by this branch.

## Switch to MongoDB (this branch)

1. Add to the project-root `.env` (git-ignored, never commit it):
   ```
   MONGODB_URI=mongodb+srv://<user>:<password>@<cluster-host>/?retryWrites=true&w=majority
   MONGODB_DATABASE=ciaboc_rvm
   ```
2. Copy the current PostgreSQL data into Atlas (reads PostgreSQL only):
   ```
   cd scripts/mongo-import
   npm install
   node import-from-postgres.mjs            # add --replace to overwrite data already in Atlas
   ```
3. `git checkout demo/mongodb-atlas`, then start the backend as usual. On start-up it creates the indexes
   (the unique rules from the SQL migrations) and the default settings if the database is empty.

## Switch back to PostgreSQL

```
git checkout main
```
Restart the backend. It connects to PostgreSQL with the `DB_*` values in `.env`, exactly as before.
Changes made during the demo stay in Atlas only; PostgreSQL still holds the data as it was when imported.

A backup of PostgreSQL taken before the switch is in `database/backups/` (git-ignored, contains personal data).
Restore with `pg_restore -c -d ciaboc_rvm database/backups/<file>.dump` if ever needed.

## What differs on this branch

| PostgreSQL (`main`) | MongoDB (this branch) |
|---|---|
| JPA entities, Flyway migrations | `@Document` classes; `mongo/MongoSchema` creates indexes |
| `BIGSERIAL` ids | numeric ids from the `counters` collection (same ids as imported) |
| JPA dirty checking | `mongo/UnitOfWork` saves changed documents at commit |
| Foreign keys / joins | ids stored, linked documents batch-loaded by `mongo/References` |
| `pg_advisory_xact_lock` for audit chain and queue tokens | unique indexes `ux_audit_prev_hash` and `ux_visit_token` (a clash asks the user to retry) |
| Audit table blocked from UPDATE/DELETE by trigger | not enforced by the database (hash chain still detects tampering) |
| Appointment overlap exclusion constraint | application check only |
| ID scans in `visitor.id_scan` | `visitor_id_scan` collection |

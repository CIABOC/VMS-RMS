// DEMO (branch demo/mongodb-atlas): copies every row of the PostgreSQL database into MongoDB Atlas,
// in the document shape the backend on this branch reads and writes.
//
//   cd scripts/mongo-import && npm install
//   node import-from-postgres.mjs            # refuses if the Mongo collections already hold data
//   node import-from-postgres.mjs --replace  # empties the Mongo collections first
//
// Connection details come from the project-root .env (DB_* for PostgreSQL, MONGODB_URI / MONGODB_DATABASE).
// PostgreSQL is only read, never changed.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { Binary, Long, MongoClient } from 'mongodb';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const env = { ...readEnv(path.join(root, '.env')), ...process.env };
const replace = process.argv.includes('--replace');

// int8 -> string (converted to Long below), date -> 'YYYY-MM-DD' (no local-time shift)
pg.types.setTypeParser(20, v => v);
pg.types.setTypeParser(1082, v => v);
const INT8 = 20, DATE = 1082;

/** Table -> collection, with per-table column handling. Collection names equal the table names. */
const TABLES = [
  { table: 'staff_user' },
  { table: 'role_mapping' },
  { table: 'system_setting', rename: { setting_key: '_id', setting_value: 'value' } },
  { table: 'visitor_category' },
  { table: 'acknowledgement_text' },
  { table: 'visitor', skip: ['id_scan', 'id_scan_content_type'] },
  { table: 'appointment' },
  { table: 'visit' },
  { table: 'visit_item' },
  { table: 'device_custody' },
  { table: 'vehicle' },
  { table: 'vehicle_movement' },
  {
    table: 'audit_event',
    // the hash covers the time to the microsecond; keep it exactly as Java's Instant.toString() prints it
    extra: `to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS occurred_at_exact`,
  },
  { table: 'visitor_card' },
];

const pgClient = new pg.Client({
  host: env.DB_HOST || 'localhost', port: Number(env.DB_PORT || 5432),
  database: env.DB_NAME, user: env.DB_USER, password: env.DB_PASSWORD,
});
await pgClient.connect();
const mongo = await connectMongo(env.MONGODB_URI);
const db = mongo.db(env.MONGODB_DATABASE || 'ciaboc_rvm');
console.log(`PostgreSQL ${env.DB_NAME}  ->  MongoDB ${db.databaseName}`);

try {
  const targets = [...TABLES.map(t => t.table), 'visitor_id_scan', 'counters'];
  const existing = [];
  for (const c of targets) if (await db.collection(c).estimatedDocumentCount() > 0) existing.push(c);
  if (existing.length && !replace) {
    throw new Error(`MongoDB already holds data in: ${existing.join(', ')}. Re-run with --replace to overwrite it.`);
  }
  for (const c of existing) await db.collection(c).deleteMany({});   // keeps the indexes

  const summary = [];
  for (const t of TABLES) {
    const sql = `SELECT *${t.extra ? ', ' + t.extra : ''} FROM ${t.table} ORDER BY ${t.table === 'system_setting' ? 'setting_key' : 'id'}`;
    const res = await pgClient.query(sql);
    const docs = res.rows.map(row => toDoc(row, res.fields, t));

    if (t.table === 'staff_user') {
      const roles = await pgClient.query('SELECT staff_id, role FROM staff_role ORDER BY role');
      for (const d of docs) d.roles = roles.rows.filter(r => r.staff_id === d._id.toString()).map(r => r.role);
    }
    if (t.table === 'audit_event') checkAuditChain(docs);

    if (docs.length) await db.collection(t.table).insertMany(docs, { ordered: true });
    const count = await db.collection(t.table).countDocuments();
    if (count !== docs.length) throw new Error(`${t.table}: wrote ${docs.length} but found ${count}`);
    summary.push({ collection: t.table, rows: docs.length });

    if (t.table !== 'system_setting') {
      const max = (await pgClient.query(`SELECT coalesce(max(id), 0) AS m FROM ${t.table}`)).rows[0].m;
      // Continue numbering after the PostgreSQL sequence (it may be ahead of max(id) after deletes/rollbacks).
      const seq = (await pgClient.query(`SELECT last_value, is_called FROM ${t.table}_id_seq`)).rows[0];
      const next = Math.max(Number(max), seq.is_called ? Number(seq.last_value) : Number(seq.last_value) - 1);
      await db.collection('counters').updateOne({ _id: t.table }, { $set: { seq: Long.fromNumber(next) } }, { upsert: true });
    }
  }

  // Identity scans: kept out of the visitor documents, like the backend does.
  const scans = await pgClient.query(
    'SELECT id, id_scan, id_scan_content_type, id_scan_at FROM visitor WHERE id_scan IS NOT NULL ORDER BY id');
  if (scans.rows.length) {
    await db.collection('visitor_id_scan').insertMany(scans.rows.map(r => ({
      _id: Long.fromString(r.id), data: new Binary(r.id_scan), contentType: r.id_scan_content_type, scannedAt: r.id_scan_at,
    })));
  }
  summary.push({ collection: 'visitor_id_scan', rows: scans.rows.length });

  console.table(summary);
  console.log('Counters:', (await db.collection('counters').find().sort({ _id: 1 }).toArray())
    .map(c => `${c._id}=${c.seq}`).join('  '));
  console.log('Done. Start the backend on this branch; it creates the indexes on start-up.');
} finally {
  await pgClient.end();
  await mongo.close();
}

// ---------------------------------------------------------------------------------------------

function toDoc(row, fields, t) {
  const doc = {};
  for (const f of fields) {
    const col = f.name;
    if (t.skip?.includes(col) || col === 'occurred_at_exact') continue;
    let v = row[col];
    if (v === null || v === undefined) continue;            // the backend omits null fields too
    if (f.dataTypeID === INT8) v = Long.fromString(v);
    else if (f.dataTypeID === DATE) v = new Date(`${v}T00:00:00Z`);  // LocalDate = midnight UTC
    const key = t.rename?.[col] ?? (col === 'id' ? '_id' : camel(col));
    doc[key] = v;
  }
  if (row.occurred_at_exact) doc.occurredAtExact = javaInstant(row.occurred_at_exact);
  return doc;
}

function camel(s) {
  return s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
}

/** '2026-11-16T04:30:00.123000' -> '2026-11-16T04:30:00.123Z' (java.time.Instant#toString format). */
function javaInstant(s) {
  const [base, frac] = s.split('.');
  if (!frac || /^0+$/.test(frac)) return `${base}Z`;
  if (frac.endsWith('000')) return `${base}.${frac.slice(0, 3)}Z`;
  return `${base}.${frac}Z`;
}

/** Recomputes every hash exactly like AuditService.hash, so the imported chain is known to verify. */
function checkAuditChain(docs) {
  let prev = '0'.repeat(64);
  for (const d of docs) {
    const material = [d.prevHash, d.occurredAtExact, d.actor, d.action, d.entityType, d.entityId, d.details]
      .map(x => x ?? '').join('|');
    const h = crypto.createHash('sha256').update(material, 'utf8').digest('hex');
    if (d.prevHash !== prev || d.hash !== h) {
      throw new Error(`Audit chain check failed at event ${d._id} - nothing about the audit log was changed in PostgreSQL`);
    }
    prev = d.hash;
  }
  console.log(`Audit chain verified (${docs.length} events)`);
}

async function connectMongo(uri) {
  if (!uri) throw new Error('MONGODB_URI is not set in .env');
  try {
    return await new MongoClient(uri).connect();
  } catch (e) {
    // Some networks' resolvers refuse SRV lookups from Node; retry with public resolvers.
    if (!/querySrv|ENOTFOUND|ECONNREFUSED|ETIMEOUT/.test(String(e?.message))) throw e;
    console.warn('SRV lookup failed with the system DNS, retrying with 8.8.8.8 / 1.1.1.1');
    dns.setServers(['8.8.8.8', '1.1.1.1']);
    return await new MongoClient(uri).connect();
  }
}

function readEnv(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return out;
}

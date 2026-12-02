import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, qs } from '../api/client.js';
import { useAction, useApi } from '../hooks/useApi.js';
import { Empty, ErrorBanner, Field, PageHeader } from '../components/ui.jsx';
import IdScanner from '../components/IdScanner.jsx';
import Icon from '../components/Icons.jsx';
import { parseNic } from '../utils/idParse.js';
import { PLACEHOLDER_HOST_NAME, isPlaceholderHost } from '../config/placeholderHost.js';
import { ID_TYPES, fmtDate, fmtTime, isoDate } from '../utils/format.js';

/** Appointments (screen 09) are paused for now, so the picker below is hidden. UI only. */
const APPOINTMENTS_PAUSED = true;

/**
 * Host officer selection is paused for now (UI only): the form does not ask for a host and sends
 * the placeholder host instead (see config/placeholderHost.js). Set to false to ask again.
 */
const HOST_SELECTION_PAUSED = true;

const EMPTY_VISITOR ={ fullName: '', idType: 'NIC', idNumber: '', mobile: '', email: '', organization: '', address: '', dateOfBirth: '' };

/** Screen 03 - register a visitor: find or create the profile, then open a visit. */
export default function RegisterVisitor() {
  const navigate = useNavigate();
  const [visitor, setVisitor] = useState(null);
  const current = visitor ? 2 : 1;

  return (
    <div className="rx">
      <PageHeader no="03" title="Register visitor">
        Search for an existing profile first to avoid duplicates. Then choose the visit category.
      </PageHeader>
      <ol className="steps" aria-label="Registration steps">
        {STEPS.map((s, i) => {
          const n = i + 1;
          const state = n < current ? 'done' : n === current ? 'current' : '';
          return (
            <li key={s.title} className={state} aria-current={state === 'current' ? 'step' : undefined}>
              <span className="s-no">{state === 'done' ? <Icon name="check" size={18} strokeWidth={2.2} /> : n}</span>
              <span style={{ minWidth: 0 }}><b>{s.title}</b><small>{s.hint}</small></span>
            </li>
          );
        })}
      </ol>
      <div className="reg-layout">
        <div className="reg-main">
          {!visitor
            ? <FindOrCreate onSelected={setVisitor} />
            : <VisitForm visitor={visitor} onBack={() => setVisitor(null)} onCreated={(v) => navigate(`/visits/${v.id}/verify`)} />}
        </div>
        <RegisterGuide />
      </div>
    </div>
  );
}

const STEPS = [
  { title: 'Find the visitor', hint: 'Search or scan the ID' },
  { title: 'Visit details', hint: HOST_SELECTION_PAUSED ? 'Category and purpose' : 'Category, host, purpose' },
  { title: 'Verify identity', hint: 'Check the document' },
  { title: 'Signature', hint: 'Visitor acknowledgement' },
];

const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('') || '?';

function RegisterGuide() {
  return (
    <aside className="guide" aria-label="How registration works">
      <h3>How it works</h3>
      <span className="gold-rule" />
      <ol>
        <li><span className="g-ico"><Icon name="search" size={17} /></span><span><b>Search first</b>Type a name, NIC, passport number or mobile to reuse an existing profile.</span></li>
        <li><span className="g-ico"><Icon name="camera" size={17} /></span><span><b>Scan the ID</b>The camera reads the document and fills the visitor form for you.</span></li>
        <li><span className="g-ico"><Icon name="users" size={17} /></span><span><b>{HOST_SELECTION_PAUSED ? 'Choose the category' : <>Choose category &amp; host</>}</b>{HOST_SELECTION_PAUSED ? 'Pick the visitor category and, optionally, note the purpose.' : APPOINTMENTS_PAUSED ? 'Pick the visitor category and the officer they are here to see.' : "Link today's appointment when the category requires one."}</span></li>
        <li><span className="g-ico"><Icon name="shield" size={17} /></span><span><b>Verify &amp; sign</b>Confirm the identity, then capture the visitor's signature.</span></li>
      </ol>
      <div className="tip">
        <Icon name="info" size={16} />
        <span>Possible duplicates are flagged automatically. Use the existing profile when it is the same person.</span>
      </div>
    </aside>
  );
}

/** Stores a photo taken by the camera scanner as the visitor's identity scan. Returns the updated visitor. */
async function saveScanPhoto(visitor, photo) {
  if (!photo) return visitor;
  const form = new FormData();
  form.append('file', photo);
  return api.upload(`/visitors/${visitor.id}/id-scan`, form);
}

function FindOrCreate({ onSelected }) {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [creating, setCreating] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scan, setScan] = useState(null);
  const { busy: scanBusy, error: scanError, run } = useAction();

  // After a camera scan: open the existing profile if the document number is known, else start a new one.
  const onScanned = (result) => run(async () => {
    setScannerOpen(false);
    const matches = result.idNumber ? await api.get(`/visitors${qs({ q: result.idNumber })}`) : [];
    const same = matches.filter((v) => v.idNumber.toUpperCase() === result.idNumber);
    const existing = same.find((v) => v.idType === result.idType) || same[0];
    if (existing) {
      onSelected(await saveScanPhoto(existing, result.photo));
    } else {
      setScan(result);
      setCreating(true);
    }
  });
  const { data: results, loading } = useApi(term.length >= 2 ? `/visitors${qs({ q: term })}` : null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  if (creating) {
    return <NewVisitor initialName={q} scan={scan} onCancel={() => { setCreating(false); setScan(null); }} onSelected={onSelected} />;
  }

  return (
    <section className="card t-gold" aria-labelledby="find-h">
      <h2 id="find-h"><span className="h-title"><span className="h-ico"><Icon name="search" size={17} /></span>1. Find the visitor</span></h2>
      <div className="find-row">
        <Field label="Name, identity number or mobile">
          <div className="search-box">
            <Icon name="search" size={18} />
            <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder="At least 2 characters" />
          </div>
        </Field>
        <button className="btn primary" onClick={() => setScannerOpen(true)} disabled={scanBusy}>
          <Icon name="camera" size={17} />{scanBusy ? 'Looking up…' : 'Scan ID with camera'}
        </button>
        <button className="btn" onClick={() => setCreating(true)}><Icon name="plus" size={16} />New visitor</button>
      </div>
      <div style={{ marginTop: 10 }}><ErrorBanner error={scanError} /></div>
      <IdScanner open={scannerOpen} onClose={() => setScannerOpen(false)} onResult={onScanned} confirmLabel="Continue" />
      <div style={{ marginTop: 14 }}>
        {term.length < 2 ? (
          <div className="search-hint">
            <div className="empty-state t-gold">
              <span className="e-ico"><Icon name="idcard" size={26} /></span>
              <b>Start by finding the visitor</b>
              <span>Type at least 2 characters to search existing profiles, or scan their ID card with the camera.</span>
              <div className="chips">
                <span><Icon name="users" size={13} />Full name</span>
                <span><Icon name="idcard" size={13} />NIC / passport</span>
                <span><Icon name="phone" size={13} />Mobile number</span>
              </div>
            </div>
          </div>
        ) : loading ? <Empty>Searching…</Empty> : !results?.length ? (
          <div className="search-hint">
            <div className="empty-state t-info">
              <span className="e-ico"><Icon name="search" size={24} /></span>
              <b>No matching visitor</b>
              <span>Nobody matches “{term}”. Create a new profile for this visitor.</span>
              <button className="btn small primary" onClick={() => setCreating(true)} style={{ marginTop: 4 }}><Icon name="plus" size={14} />Create a new profile</button>
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <div className="results-head"><span>{results.length} matching profile{results.length === 1 ? '' : 's'}</span></div>
            <table>
              <thead><tr><th>Name</th><th>Identity</th><th>Mobile</th><th>Organisation</th><th /></tr></thead>
              <tbody>
                {results.map((v) => (
                  <tr key={v.id}>
                    <td><span className="who-cell"><span className="avatar">{initials(v.fullName)}</span>{v.fullName}</span></td>
                    <td>{ID_TYPES[v.idType]} {v.idNumber}</td>
                    <td>{v.mobile || '—'}</td>
                    <td>{v.organization || '—'}</td>
                    <td className="num"><button className="btn small primary" onClick={() => onSelected(v)}>Select</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

const FILLABLE = { fullName: 'full name', idNumber: 'ID number', address: 'address' };

/** Turns a camera scan result into form values (only the fields the ID can give us). */
function fromScan(r) {
  return {
    ...(r.idNumber ? { idType: r.idType || 'NIC', idNumber: r.idNumber } : {}),
    ...(r.fullName ? { fullName: r.fullName } : {}),
    ...(r.birthDate ? { dateOfBirth: r.birthDate } : {}),
    ...(r.address ? { address: r.address } : {}),
  };
}

/**
 * The visitor form. Used the same way whether the visitor was scanned (fields pre-filled from the ID)
 * or entered by hand. The phone number is always typed in.
 */
function NewVisitor({ initialName, scan, onCancel, onSelected }) {
  const [f, setF] = useState(() => ({
    ...EMPTY_VISITOR,
    fullName: /\d/.test(initialName) ? '' : initialName,
    ...(scan ? fromScan(scan) : {}),
  }));
  const [photo, setPhoto] = useState(scan?.photo || null);
  const [readValues, setReadValues] = useState(scan?.tokens || []);
  const [lastField, setLastField] = useState('fullName');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [dupes, setDupes] = useState([]);
  const { busy, error, run } = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const scanned = !!(scan || readValues.length);

  const checkDuplicates = async (v = f) => {
    if (!v.idNumber.trim()) return;
    try {
      setDupes(await api.get(`/visitors/possible-duplicates${qs({ idNumber: v.idNumber, mobile: v.mobile, fullName: v.fullName })}`));
    } catch { setDupes([]); }
  };

  // A scanned ID fills the form straight away, so check for duplicates without waiting for a blur.
  useEffect(() => { if (scan) checkDuplicates(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (e) => {
    e.preventDefault();
    run(async () => onSelected(await saveScanPhoto(await api.post('/visitors', { ...f, dateOfBirth: f.dateOfBirth || null }), photo)));
  };

  const onScanned = (r) => {
    setScannerOpen(false);
    const next = { ...f, ...fromScan(r) };
    setF(next);
    setReadValues(r.tokens || []);
    if (r.photo) setPhoto(r.photo);
    checkDuplicates(next);
  };

  const pick = (value) => setF({ ...f, [lastField]: lastField === 'idNumber' ? value.replace(/\s+/g, '').toUpperCase() : value });
  const focus = (k) => () => setLastField(k);
  const nic = f.idType === 'NIC' ? parseNic(f.idNumber) : null;
  const fe = error?.fieldErrors || {};

  return (
    <>
    <IdScanner open={scannerOpen} onClose={() => setScannerOpen(false)} onResult={onScanned} confirmLabel="Continue to form" />
    <form className="card t-gold" onSubmit={save} aria-labelledby="new-h" autoComplete="off">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 id="new-h" style={{ marginBottom: 0 }}><span className="h-title"><span className="h-ico"><Icon name="idcard" size={17} /></span>1. Visitor details</span></h2>
        <button type="button" className="btn small" onClick={() => setScannerOpen(true)}><Icon name="camera" size={14} />{scanned ? 'Scan again' : 'Scan ID with camera'}</button>
      </div>
      {scanned && (
        <div className="alert info" style={{ marginTop: 8 }}>
          Details were filled in from the ID. Check them against the card, then enter the phone number.
        </div>
      )}
      {photo && <div className="alert good" style={{ marginTop: 8 }}>A camera photo of the ID will be saved as the identity scan.</div>}
      <ErrorBanner error={error} />

      <h3 className="form-section">From the identity document</h3>
      <div className="form-grid">
        <Field label="Full name" error={fe.fullName}>
          <input required value={f.fullName} onChange={set('fullName')} autoComplete="off" onFocus={focus('fullName')} onBlur={() => checkDuplicates()} />
        </Field>
        <Field label="Identity document" error={fe.idType}>
          <select value={f.idType} onChange={set('idType')}>
            {Object.entries(ID_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="ID number" error={fe.idNumber}>
          <input required value={f.idNumber} onChange={set('idNumber')} autoComplete="off" name="visitor-id-no" onFocus={focus('idNumber')} onBlur={() => checkDuplicates()} />
        </Field>
        <Field label="Date of birth" error={fe.dateOfBirth}
          hint={nic && nic.birthDate !== f.dateOfBirth
            ? <>The NIC number gives {fmtDate(nic.birthDate)}. <button type="button" className="btn small" onClick={() => setF({ ...f, dateOfBirth: nic.birthDate })}>Use it</button></>
            : undefined}>
          <input type="date" value={f.dateOfBirth} max={isoDate()} onChange={set('dateOfBirth')} />
        </Field>
        <Field label="Address" error={fe.address}>
          <input value={f.address} onChange={set('address')} autoComplete="off" onFocus={focus('address')} maxLength={500} />
        </Field>
      </div>

      {readValues.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div className="small muted" style={{ marginBottom: 6 }}>
            Everything read from the ID. If a field is wrong, click into it, then click the right value here to copy it in (now: {FILLABLE[lastField]}).
          </div>
          <div className="row" style={{ gap: 6 }}>
            {readValues.map((t) => <button key={t} type="button" className="btn small" onClick={() => pick(t)}>{t}</button>)}
          </div>
        </div>
      )}

      <h3 className="form-section">Contact (enter manually)</h3>
      <div className="form-grid">
        <Field label="Phone number" error={fe.mobile}>
          <input type="tel" inputMode="tel" value={f.mobile} onChange={set('mobile')} onBlur={() => checkDuplicates()} autoFocus={scanned} />
        </Field>
        <Field label="E-mail" hint="Optional" error={fe.email}><input type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Organisation" hint="Optional" error={fe.organization}><input value={f.organization} onChange={set('organization')} /></Field>
      </div>

      {dupes.length > 0 && (
        <div className="alert warning" style={{ marginTop: 14, display: 'block' }} role="status">
          <b>Possible duplicate{dupes.length > 1 ? 's' : ''}.</b> Use an existing profile if it is the same person.
          <ul style={{ marginTop: 6, paddingLeft: 18 }}>
            {dupes.map((d) => (
              <li key={d.id} style={{ marginTop: 4 }}>
                {d.fullName} · {ID_TYPES[d.idType]} {d.idNumber} · {d.mobile || 'no mobile'}{' '}
                <button type="button" className="btn small" onClick={() => run(async () => onSelected(await saveScanPhoto(d, photo)))}>Use this profile</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="actions" style={{ marginTop: 16 }}>
        <button type="button" className="btn" onClick={onCancel}>Back to search</button>
        <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save and continue'}</button>
      </div>
    </form>
    </>
  );
}

function VisitForm({ visitor, onBack, onCreated }) {
  const { data: categories } = useApi('/reference/categories');
  const { data: hosts } = useApi('/reference/hosts');
  const [f, setF] = useState({ categoryId: '', hostId: '', appointmentId: '', purpose: '' });
  const today = isoDate();
  const tomorrow = isoDate(new Date(Date.now() + 86400000));
  const apptPath = f.hostId && !APPOINTMENTS_PAUSED
    ?`/appointments${qs({ hostId: f.hostId, from: new Date(today + 'T00:00:00').toISOString(), to: new Date(tomorrow + 'T00:00:00').toISOString() })}`
    : null;
  const { data: appts } = useApi(apptPath);
  const { busy, error, run } = useAction();
  const category = categories?.find((c) => String(c.id) === String(f.categoryId));
  // The backend needs a host on every visit, so the placeholder host account is sent when
  // no host is picked (always, while host selection is paused).
  const placeholder = (hosts || []).find(isPlaceholderHost);
  const realHosts = (hosts || []).filter((h) => !isPlaceholderHost(h));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, ...(k === 'hostId' ? { appointmentId: '' } : {}) });
  const blocked = HOST_SELECTION_PAUSED && hosts && !placeholder;

  // Only one category to choose from: pick it so the receptionist does not have to.
  useEffect(() => {
    if (categories?.length === 1 && !f.categoryId) setF((x) => ({ ...x, categoryId: String(categories[0].id) }));
  }, [categories]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e) => {
    e.preventDefault();
    run(async () => onCreated(await api.post('/visits', {
      visitorId: visitor.id,
      categoryId: Number(f.categoryId),
      hostId: Number((!HOST_SELECTION_PAUSED && f.hostId) || placeholder?.id),
      appointmentId: f.appointmentId ? Number(f.appointmentId) : null,
      purpose: f.purpose,
    })));
  };

  const scheduled = (appts || []).filter((a) => a.status === 'SCHEDULED');
  // The per-host daily limit applies to the placeholder too; say so in plain words.
  const shownError = error && placeholder && /daily limit/i.test(error.message || '') && error.message.includes(placeholder.fullName)
    ? new Error('Today\'s registration limit has been reached. Ask a System Administrator to raise "Max visits per host per day" on screen 14.')
    : error;

  return (
    <form className="card t-gold" onSubmit={submit} aria-labelledby="visit-h">
      <h2 id="visit-h"><span className="h-title"><span className="h-ico"><Icon name="calendar" size={17} /></span>2. Visit details</span></h2>
      <div className="visitor-strip">
        <span className="avatar">{initials(visitor.fullName)}</span>
        <span style={{ minWidth: 0 }}>
          <b>{visitor.fullName}</b>
          <span className="small muted" style={{ display: 'block' }}>{ID_TYPES[visitor.idType]} {visitor.idNumber}
          {visitor.dateOfBirth ? ` · born ${fmtDate(visitor.dateOfBirth)}` : ''}</span>
        </span>
        <span className={`badge ${visitor.idScanAt ? 'good' : 'warning'}`} style={{ marginLeft: 'auto' }}>
          {visitor.idScanAt ? `ID scanned ${fmtDate(visitor.idScanAt)}` : 'No stored ID scan'}
        </span>
      </div>
      <ErrorBanner error={shownError} />
      {categories && categories.length === 0 && (
        <div className="alert warning">No visitor categories exist yet. A System Administrator must add them on screen 14.</div>
      )}
      {blocked && (
        <div className="alert serious" role="alert">
          Registration can't be completed yet. On screen 14 (Staff and roles), a System Administrator needs a staff
          account named “{PLACEHOLDER_HOST_NAME}” that has the <b>Host officer</b> role and is ticked <b>Active</b>.
          Then reload this page.
        </div>
      )}
      {!HOST_SELECTION_PAUSED && hosts && realHosts.length === 0 && (
        <div className="alert warning">No host officers exist yet. A System Administrator must add staff with the Host officer role.</div>
      )}
      <div className="form-grid" style={{ marginTop: 8 }}>
        <Field label="Visitor category">
          <select required value={f.categoryId} onChange={set('categoryId')} autoFocus>
            <option value="">Choose…</option>
            {(categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Purpose of visit" hint="Optional">
          <input value={f.purpose} onChange={set('purpose')} maxLength={500} placeholder="e.g. Meeting, document submission" />
        </Field>
        {!HOST_SELECTION_PAUSED && (
          <Field label="Host officer" hint={placeholder ? 'Optional. With no host, the visit is accepted straight after signing.' : undefined}>
            <select required={!placeholder} value={f.hostId} onChange={set('hostId')}>
              <option value="">{placeholder ? 'No host (optional)' : 'Choose…'}</option>
              {realHosts.map((h) => <option key={h.id} value={h.id}>{h.fullName}{h.department ? ` — ${h.department}` : ''}</option>)}
            </select>
          </Field>
        )}
        {!APPOINTMENTS_PAUSED && (
          <Field label="Today's appointment" hint={category?.requiresAppointment ? 'Required for this category' : 'Optional'}>
            <select value={f.appointmentId} onChange={set('appointmentId')} required={!!category?.requiresAppointment} disabled={!f.hostId}>
              <option value="">{f.hostId ? (scheduled.length ? 'None' : 'No appointments today') : 'Choose a host first'}</option>
              {scheduled.map((a) => <option key={a.id} value={a.id}>{fmtTime(a.startsAt)}–{fmtTime(a.endsAt)} · {a.visitorName}</option>)}
            </select>
          </Field>
        )}
      </div>
      {(HOST_SELECTION_PAUSED || APPOINTMENTS_PAUSED) && (
        <div className="soon-note" role="note">
          <span className="badge info">Coming soon</span>
          <span>
            {HOST_SELECTION_PAUSED && APPOINTMENTS_PAUSED ? 'Host officer and appointment selection' : HOST_SELECTION_PAUSED ? 'Host officer selection' : 'Appointment selection'}.
            {HOST_SELECTION_PAUSED && ' For now the visit is accepted as soon as the visitor signs.'}
          </span>
        </div>
      )}
      {category?.requiresDeviceCustody && (
        <div className="alert info" style={{ marginTop: 12 }}>This category requires the visitor's devices to be held at reception (screen 12).</div>
      )}
      <div className="actions" style={{ marginTop: 16 }}>
        <button type="button" className="btn" onClick={onBack}>Change visitor</button>
        <button className="btn primary" disabled={busy || blocked}>{busy ? 'Registering…' : 'Register and verify identity'}</button>
      </div>
    </form>
  );
}

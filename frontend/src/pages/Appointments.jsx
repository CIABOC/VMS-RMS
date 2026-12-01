import { useMemo, useState } from 'react';
import { api, qs } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useAction, useApi } from '../hooks/useApi.js';
import { Badge, Empty, ErrorBanner, Field, Loading, PageHeader } from '../components/ui.jsx';
import Icon from '../components/Icons.jsx';
import { fmtDate, fmtTime, isoDate } from '../utils/format.js';

function mondayOf(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/** Screen 09 - host calendars. The backend (and a database constraint) reject overlapping bookings. */
export default function Appointments() {
  const { user, hasRole } = useAuth();
  const receptionist = hasRole('RECEPTIONIST');
  const [week, setWeek] = useState(() => mondayOf(new Date()));
  const [hostFilter, setHostFilter] = useState('');
  const weekEnd = useMemo(() => new Date(week.getTime() + 7 * 86400000), [week]);
  const path = `/appointments${qs({ from: week.toISOString(), to: weekEnd.toISOString(), hostId: receptionist ? hostFilter : '' })}`;
  const { data, error, loading, reload } = useApi(path);
  const { data: hosts } = useApi(receptionist ? '/reference/hosts' : null);
  const { busy, error: actionError, run } = useAction();

  const days = Array.from({ length: 7 }, (_, i) => new Date(week.getTime() + i * 86400000));
  const shift = (n) => setWeek(new Date(week.getTime() + n * 7 * 86400000));
  const cancel = (a) => run(async () => { await api.post(`/appointments/${a.id}/cancel`); await reload(); });

  const all = data || [];
  const count = (st) => all.filter((a) => a.status === st).length;
  const todayKey = isoDate();

  return (
    <div className="rx">
      <PageHeader no="09" title="Appointments" actions={<>
        <button className="btn" onClick={() => shift(-1)} aria-label="Previous week">‹ Previous</button>
        <button className="btn" onClick={() => setWeek(mondayOf(new Date()))}><Icon name="calendar" size={15} />This week</button>
        <button className="btn" onClick={() => shift(1)} aria-label="Next week">Next ›</button>
      </>}>
        Week of {fmtDate(week)}. {receptionist ? 'All host calendars.' : 'Your calendar.'}
      </PageHeader>

      <div className="week-strip" aria-label="This week at a glance">
        <div className="week-stat hero"><span className="h-ico"><Icon name="calendar" size={18} /></span><div><b>{all.length}</b><span>Appointments this week</span></div></div>
        <div className="week-stat t-info"><span className="h-ico"><Icon name="clock" size={18} /></span><div><b>{count('SCHEDULED')}</b><span>Scheduled</span></div></div>
        <div className="week-stat t-good"><span className="h-ico"><Icon name="check" size={18} /></span><div><b>{count('COMPLETED')}</b><span>Completed</span></div></div>
        <div className="week-stat t-serious"><span className="h-ico"><Icon name="x" size={18} /></span><div><b>{count('CANCELLED')}</b><span>Cancelled</span></div></div>
      </div>

      <div className="split">
        <section className="card t-navy">
          <h2>
            <span className="h-title"><span className="h-ico"><Icon name="calendar" size={17} /></span>Schedule</span>
            {receptionist && (
              <select className="select-sm" value={hostFilter} onChange={(e) => setHostFilter(e.target.value)} aria-label="Filter by host">
                <option value="">All hosts</option>
                {(hosts || []).map((h) => <option key={h.id} value={h.id}>{h.fullName}</option>)}
              </select>
            )}
          </h2>
          <ErrorBanner error={error || actionError} />
          {loading && !data ? <Loading /> : (
            <div className="days">
              {days.map((day) => {
                const key = isoDate(day);
                const list = all.filter((a) => isoDate(new Date(a.startsAt)) === key);
                const isToday = key === todayKey;
                return (
                  <div key={key} className={`day${list.length === 0 ? ' empty-day' : ''}${isToday ? ' today' : ''}`}>
                    <div className="date-block" aria-hidden="true">
                      <span className="dw">{day.toLocaleDateString('en-GB', { weekday: 'short' })}</span>
                      <span className="dn">{day.getDate()}</span>
                      <span className="dm">{day.toLocaleDateString('en-GB', { month: 'short' })}</span>
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div className="day-head">
                        {fmtDate(day)}
                        {isToday && <span className="badge t-gold count">Today</span>}
                        {list.length === 0
                          ? <span className="muted">· No appointments</span>
                          : <span className="badge dot t-navy count" style={{ marginLeft: 'auto' }}>{list.length} booked</span>}
                      </div>
                      {list.length > 0 && (
                        <div className="appts">
                          {list.map((a) => {
                            const tone = a.status === 'SCHEDULED' ? 'info' : a.status === 'COMPLETED' ? 'good' : a.status === 'CANCELLED' ? 'serious' : '';
                            return (
                              <div key={a.id} className={`appt t-${tone || 'muted'}${a.status === 'CANCELLED' ? ' cancelled' : ''}${receptionist ? '' : ' no-host'}`}>
                                <span className="time"><Icon name="clock" size={14} />{fmtTime(a.startsAt)}–{fmtTime(a.endsAt)}</span>
                                <span className="vis" style={{ minWidth: 0 }}><b>{a.visitorName}</b>{a.purpose && <div className="small muted">{a.purpose}</div>}</span>
                                {receptionist && <span className="host"><span className="avatar">{(a.hostName || '?')[0]}</span>{a.hostName}</span>}
                                <Badge tone={tone}>{a.status.toLowerCase()}</Badge>
                                <span className="act">{a.status === 'SCHEDULED' && <button className="btn small danger" disabled={busy} onClick={() => cancel(a)}><Icon name="x" size={13} />Cancel</button>}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <NewAppointment receptionist={receptionist} me={user} hosts={hosts} onCreated={reload} />
      </div>
    </div>
  );
}

function NewAppointment({ receptionist, me, hosts, onCreated }) {
  const [f, setF] = useState({ hostId: '', visitorName: '', purpose: '', date: isoDate(), start: '', end: '' });
  const [ok, setOk] = useState(null);
  const { busy, error, run } = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = (e) => {
    e.preventDefault();
    setOk(null);
    run(async () => {
      const a = await api.post('/appointments', {
        hostId: receptionist ? Number(f.hostId) : me.id,
        visitorName: f.visitorName,
        purpose: f.purpose,
        startsAt: new Date(`${f.date}T${f.start}`).toISOString(),
        endsAt: new Date(`${f.date}T${f.end}`).toISOString(),
      });
      setOk(`Booked ${a.visitorName} with ${a.hostName} at ${fmtTime(a.startsAt)}.`);
      setF({ ...f, visitorName: '', purpose: '', start: '', end: '' });
      onCreated();
    });
  };

  return (
    <form className="card appt-form t-gold" onSubmit={submit}>
      <h2><span className="h-title"><span className="h-ico"><Icon name="plus" size={17} /></span>New appointment</span></h2>
      <p className="form-sub">Overlapping bookings for the same host are rejected automatically.</p>
      <ErrorBanner error={error} />
      {ok && <div className="alert good" role="status">{ok}</div>}
      <div className="stack" style={{ marginTop: 8 }}>
        {receptionist && (
          <Field label="Host officer">
            <select required value={f.hostId} onChange={set('hostId')}>
              <option value="">Choose…</option>
              {(hosts || []).map((h) => <option key={h.id} value={h.id}>{h.fullName}</option>)}
            </select>
          </Field>
        )}
        <Field label="Visitor name"><input required maxLength={200} value={f.visitorName} onChange={set('visitorName')} /></Field>
        <Field label="Purpose"><input maxLength={500} value={f.purpose} onChange={set('purpose')} /></Field>
        <Field label="Date"><input type="date" required min={isoDate()} value={f.date} onChange={set('date')} /></Field>
        <div className="row">
          <div className="grow"><Field label="Start"><input type="time" required value={f.start} onChange={set('start')} /></Field></div>
          <div className="grow"><Field label="End"><input type="time" required value={f.end} onChange={set('end')} /></Field></div>
        </div>
        {f.start && f.end && f.end <= f.start && <div className="alert warning">The end time must be after the start time.</div>}
        <button className="btn primary" disabled={busy || (f.start && f.end && f.end <= f.start)}>Book appointment</button>
      </div>
    </form>
  );
}

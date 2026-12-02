import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { ErrorBanner, Loading, PageHeader, StatusBadge } from '../components/ui.jsx';
import Icon from '../components/Icons.jsx';
import RegisteredVisitors from '../components/RegisteredVisitors.jsx';
import { isComingSoon, menuFor } from '../config/screens.js';
import { VISIT_STATUS, fmtDate, fmtMinutes } from '../utils/format.js';

/**
 * Order and accent colour of each group in the "today's visit flow" bar.
 * For now the dashboard shows only these four stages; the waiting-for-host, completed and
 * cancelled figures are hidden in the UI. The backend still
 * returns them, so they can be shown again by adding them back here and to the tiles below.
 */
const FLOW = [
  { key: 'REGISTRATION', label: 'Registration in progress', statuses: ['PENDING_VERIFICATION', 'PENDING_SIGNATURE'], tone: 't-warning' },
  { key: 'ACCEPTED', label: VISIT_STATUS.ACCEPTED.label, statuses: ['ACCEPTED'], tone: 't-good' },
  { key: 'IN_PREMISES', label: VISIT_STATUS.IN_PREMISES.label, statuses: ['IN_PREMISES'], tone: 't-navy' },
  { key: 'LEFT', label: 'Left the premises', statuses: ['COMPLETED'], tone: 't-muted' },
  { key: 'DECLINED', label: VISIT_STATUS.DECLINED.label, statuses: ['DECLINED'], tone: 't-serious' },
];

/** Waiting-for-host visits are paused in the UI for now. */
const SHOW_WAITING = false;

const QUICK_ICONS = { '03': 'plus', '06': 'queue', '09': 'calendar', '12': 'phone', '16': 'nfc' };

function Kpi({ label, value, icon, tone, share, foot, hero }) {
  const pct = share === undefined ? null : Math.round(share * 100);
  return (
    <div className={`kpi ${tone}${hero ? ' hero' : ''}`}>
      <div className="k-top">
        <div className="k-label">{label}</div>
        <span className="h-ico"><Icon name={icon} size={17} /></span>
      </div>
      <div className="k-value">{value ?? '—'}</div>
      <div className="k-meter"><i style={{ width: `${pct ?? 100}%` }} /></div>
      <div className="k-foot">{foot ?? (pct === null ? '' : `${pct}% of today's visits`)}</div>
    </div>
  );
}

function EmptyState({ icon, title, children, tone = 't-good' }) {
  return (
    <div className={`empty-state ${tone}`}>
      <span className="e-ico"><Icon name={icon} size={24} /></span>
      <b>{title}</b>
      {children && <span>{children}</span>}
    </div>
  );
}

/** Screen 02 - reception dashboard. */
export default function ReceptionDashboard() {
  const { refreshSeconds, roles } = useAuth();
  const { data, error, loading } = useApi('/dashboard/reception', { refreshSeconds });
  const quick = menuFor(roles).filter((s) => s.no !== '02' && s.group !== 'System' && !isComingSoon(s, roles));

  const total = data?.total || 0;
  const share = (n) => (total ? n / total : 0);
  const count = (f) => (data ? f.statuses.reduce((n, st) => n + (data.counts[st] ?? 0), 0) : 0);
  const shown = FLOW.reduce((n, f) => n + count(f), 0);
  const waitingIds = new Set((data?.waiting || []).map((w) => w.visit.id));
  const alerts = (data?.alerts || []).filter((a) => SHOW_WAITING || !waitingIds.has(a.visitId));

  return (
    <div className="rx">
      <PageHeader no="02" title="Reception dashboard" actions={<>
        <Link className="btn" to="/queue"><Icon name="queue" size={16} />Live queue</Link>
        <Link className="btn primary" to="/visits/new"><Icon name="plus" size={16} />Register visitor</Link>
      </>}>
        {data ? fmtDate(data.date) : 'Today'} · <span className="live">Live</span> refreshes every {refreshSeconds} seconds
      </PageHeader>
      <ErrorBanner error={error} />
      {loading && !data ? <Loading /> : data && (
        <>
          <div className="kpis">
            <Kpi hero label="Visitors today" value={data.total} icon="users" tone="t-gold" foot="Everyone registered today" />
            <Kpi label="Accepted, awaiting entry" value={data.counts.ACCEPTED} icon="check" tone="t-good" share={share(data.counts.ACCEPTED)} />
            <Kpi label="In premises" value={data.counts.IN_PREMISES} icon="building" tone="t-navy" share={share(data.counts.IN_PREMISES)} />
            <Kpi label="Left the premises" value={data.counts.COMPLETED} icon="flag" tone="t-muted" share={share(data.counts.COMPLETED)} />
            <Kpi label="Registration in progress" value={count(FLOW[0])} icon="pen" tone="t-warning" share={share(count(FLOW[0]))} />
            <Kpi label="Declined" value={data.counts.DECLINED} icon="x" tone="t-serious" share={share(data.counts.DECLINED)} />
            <Kpi label="Devices in custody" value={data.devicesHeld} icon="phone" tone="t-warning" foot="Held at reception" />
          </div>

          <div className="dash-grid">
            <section className={`card ${alerts.length ? 't-serious' : 't-good'}`} aria-labelledby="alerts-h">
              <h2 id="alerts-h">
                <span className="h-title"><span className="h-ico"><Icon name="bell" size={17} /></span>Alerts</span>
                <span className="badge count">{alerts.length}</span>
              </h2>
              {alerts.length === 0 ? (
                <EmptyState icon="shield" title="All clear">No alerts right now.</EmptyState>
              ) : (
                <div className="alert-list">
                  {alerts.map((a, i) => (
                    <div key={i} className={`alert ${a.severity}`}>
                      <span style={{ flex: 1 }}>{a.message}</span>
                      {a.visitId && <Link to={`/visits/${a.visitId}`}>Open</Link>}
                    </div>
                  ))}
                </div>
              )}
              {SHOW_WAITING && (
                <p className="card-note">
                  <Icon name="info" size={15} />
                  A host is flagged after {data.hostTimeoutMinutes} minutes without a response (set on screen 14).
                </p>
              )}
            </section>

            {SHOW_WAITING && <section className="card t-info" aria-labelledby="waiting-h">
              <h2 id="waiting-h">
                <span className="h-title"><span className="h-ico"><Icon name="clock" size={17} /></span>Waiting visitors</span>
                <span className="badge count">{data.waiting.length}</span>
              </h2>
              {data.waiting.length === 0 ? (
                <EmptyState icon="users" title="Nobody is waiting" tone="t-info">
                  Visitors waiting for their host will appear here with how long they have waited.
                </EmptyState>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Token</th><th>Visitor</th><th>Host</th><th>Status</th><th className="num">Waited</th></tr></thead>
                    <tbody>
                      {data.waiting.map(({ visit: v, minutesWaiting }) => (
                        <tr key={v.id}>
                          <td><Link className="token" to={`/visits/${v.id}`}>{v.tokenNo}</Link></td>
                          <td>{v.visitorName}</td>
                          <td>{v.hostName}</td>
                          <td><StatusBadge status={v.status} /></td>
                          <td className="num">{fmtMinutes(minutesWaiting)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>}

            <section className="card t-navy" aria-labelledby="flow-h">
              <h2 id="flow-h">
                <span className="h-title"><span className="h-ico"><Icon name="sparkle" size={17} /></span>Today's visit flow</span>
                <span className="small muted" style={{ fontWeight: 500 }}>{shown} visit{shown === 1 ? '' : 's'}</span>
              </h2>
              <div className="flow-bar" role="img" aria-label="Share of today's visits by stage">
                {FLOW.filter((f) => count(f) > 0).map((f) => (
                  <i key={f.key} className={f.tone} style={{ width: `${(count(f) / shown) * 100}%` }} />
                ))}
              </div>
              <div className="flow-legend">
                {FLOW.map((f) => (
                  <div key={f.key} className={f.tone}>{f.label}<b>{count(f)}</b></div>
                ))}
              </div>
            </section>

            <section className="card t-gold" aria-labelledby="quick-h">
              <h2 id="quick-h">
                <span className="h-title"><span className="h-ico"><Icon name="arrow" size={17} /></span>Quick actions</span>
              </h2>
              <nav className="quick" aria-label="Quick actions">
                {quick.map((s) => (
                  <Link key={s.no} to={s.path} className="t-gold">
                    <span className="h-ico"><Icon name={QUICK_ICONS[s.no] || 'arrow'} size={17} /></span>
                    <span><b>{s.title}</b><small>{s.summary}</small></span>
                    <Icon name="arrow" size={16} className="go" />
                  </Link>
                ))}
                <a href="/display/queue" target="_blank" rel="noopener" className="t-gold">
                  <span className="h-ico"><Icon name="display" size={17} /></span>
                  <span><b>Public token display</b><small>Opens in a new tab for the lobby screen</small></span>
                  <Icon name="arrow" size={16} className="go" />
                </a>
              </nav>
            </section>
          </div>

          {/* Temporary: full list of registered visitors with their current status */}
          <RegisteredVisitors refreshSeconds={refreshSeconds} />
        </>
      )}
    </div>
  );
}

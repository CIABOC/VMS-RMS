import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { ErrorBanner, Loading, PageHeader, StatusBadge } from '../components/ui.jsx';
import Icon from '../components/Icons.jsx';
import { menuFor } from '../config/screens.js';
import { VISIT_STATUS, fmtDate, fmtMinutes } from '../utils/format.js';

/** Order and accent colour of each status in the "today's visit flow" bar. */
const FLOW = [
  { status: 'PENDING_VERIFICATION', tone: 't-warning' },
  { status: 'PENDING_SIGNATURE', tone: 't-gold' },
  { status: 'WAITING', tone: 't-info' },
  { status: 'DELAYED', tone: 't-warning' },
  { status: 'ACCEPTED', tone: 't-good' },
  { status: 'IN_PREMISES', tone: 't-navy' },
  { status: 'COMPLETED', tone: 't-muted' },
  { status: 'DECLINED', tone: 't-serious' },
  { status: 'CANCELLED', tone: 't-muted' },
];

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
  const quick = menuFor(roles).filter((s) => s.no !== '02' && s.group !== 'System');

  const total = data?.total || 0;
  const share = (n) => (total ? n / total : 0);
  const waitingNow = data ? data.counts.WAITING + data.counts.DELAYED : 0;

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
            <Kpi hero label="Visits today" value={data.total} icon="users" tone="t-gold" foot="All registrations today" />
            <Kpi label="Waiting for host" value={waitingNow} icon="clock" tone="t-info" share={share(waitingNow)} />
            <Kpi label="Accepted, awaiting entry" value={data.counts.ACCEPTED} icon="check" tone="t-good" share={share(data.counts.ACCEPTED)} />
            <Kpi label="In premises" value={data.counts.IN_PREMISES} icon="building" tone="t-navy" share={share(data.counts.IN_PREMISES)} />
            <Kpi label="Completed" value={data.counts.COMPLETED} icon="flag" tone="t-muted" share={share(data.counts.COMPLETED)} />
            <Kpi label="Devices in custody" value={data.devicesHeld} icon="phone" tone="t-warning" foot="Held at reception" />
          </div>

          <div className="dash-grid">
            <section className={`card ${data.alerts.length ? 't-serious' : 't-good'}`} aria-labelledby="alerts-h">
              <h2 id="alerts-h">
                <span className="h-title"><span className="h-ico"><Icon name="bell" size={17} /></span>Alerts</span>
                <span className="badge count">{data.alerts.length}</span>
              </h2>
              {data.alerts.length === 0 ? (
                <EmptyState icon="shield" title="All clear">No alerts right now. Hosts are responding on time.</EmptyState>
              ) : (
                <div className="alert-list">
                  {data.alerts.map((a, i) => (
                    <div key={i} className={`alert ${a.severity}`}>
                      <span style={{ flex: 1 }}>{a.message}</span>
                      {a.visitId && <Link to={`/visits/${a.visitId}`}>Open</Link>}
                    </div>
                  ))}
                </div>
              )}
              <p className="card-note">
                <Icon name="info" size={15} />
                A host is flagged after {data.hostTimeoutMinutes} minutes without a response (set on screen 14).
              </p>
            </section>

            <section className="card t-info" aria-labelledby="waiting-h">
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
            </section>

            <section className="card t-navy" aria-labelledby="flow-h">
              <h2 id="flow-h">
                <span className="h-title"><span className="h-ico"><Icon name="sparkle" size={17} /></span>Today's visit flow</span>
                <span className="small muted" style={{ fontWeight: 500 }}>{total} visit{total === 1 ? '' : 's'}</span>
              </h2>
              <div className="flow-bar" role="img" aria-label="Share of today's visits by status">
                {FLOW.filter((f) => data.counts[f.status] > 0).map((f) => (
                  <i key={f.status} className={f.tone} style={{ width: `${share(data.counts[f.status]) * 100}%` }} />
                ))}
              </div>
              <div className="flow-legend">
                {FLOW.map((f) => (
                  <div key={f.status} className={f.tone}>{VISIT_STATUS[f.status].label}<b>{data.counts[f.status] ?? 0}</b></div>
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
        </>
      )}
    </div>
  );
}

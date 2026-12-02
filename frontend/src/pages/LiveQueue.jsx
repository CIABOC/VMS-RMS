import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { ErrorBanner, Loading, PageHeader } from '../components/ui.jsx';
import Icon from '../components/Icons.jsx';
import { VISIT_STATUS, fmtMinutes, fmtTime, minutesSince } from '../utils/format.js';
import { isPlaceholderHost } from '../config/placeholderHost.js';

// `paused` lanes are hidden from the board for now (UI only). Remove the flag to show them again.
const ALL_LANES = [
  { title: 'Registration in progress', hint: 'ID check and signature', statuses: ['PENDING_VERIFICATION', 'PENDING_SIGNATURE'], tone: 't-warning', icon: 'pen' },
  { title: 'Waiting for host', hint: 'Host has been notified', statuses: ['WAITING', 'DELAYED'], tone: 't-info', icon: 'clock', paused: true },
  { title: 'Accepted - approve entry', hint: 'Ready to issue a badge', statuses: ['ACCEPTED'], tone: 't-good', icon: 'check' },
  { title: 'In premises', hint: 'Inside the building', statuses: ['IN_PREMISES'], tone: 't-navy', icon: 'building' },
  { title: 'Declined - see out', hint: 'Escort out of reception', statuses: ['DECLINED'], tone: 't-serious', icon: 'x' },
];
const LANES = ALL_LANES.filter((l) => !l.paused);

const TONE_OF = { good: 't-good', info: 't-info', warning: 't-warning', serious: 't-serious', '': 't-muted' };

const nextLink = (v) => {
  if (v.status === 'PENDING_VERIFICATION') return `/visits/${v.id}/verify`;
  if (v.status === 'PENDING_SIGNATURE') return `/visits/${v.id}/sign`;
  return `/visits/${v.id}`;
};

/** Screen 06 - live queue board (also the entry point for screens 04, 05 and 07). */
export default function LiveQueue() {
  const { refreshSeconds } = useAuth();
  const [params] = useSearchParams();
  const step = params.get('step');
  const { data, error, loading } = useApi('/visits', { refreshSeconds });

  const lanes = step ? LANES.filter((l) => l.statuses.includes(step)) : LANES;
  const onBoard = (data || []).filter((v) => LANES.some((l) => l.statuses.includes(v.status)));

  return (
    <div className="rx">
      <PageHeader no="06" title="Live queue board" actions={<>
        <a className="btn" href="/display/queue" target="_blank" rel="noopener"><Icon name="display" size={16} />Open public token display</a>
        <Link className="btn primary" to="/visits/new"><Icon name="plus" size={16} />Register visitor</Link>
      </>}>
        Today's visits by status. Select a card to continue that visit. <span className="live">Live</span> refreshes every {refreshSeconds} seconds.
      </PageHeader>
      {step && <div className="alert info" style={{ marginBottom: 12 }}>Showing visits at step: {VISIT_STATUS[step]?.label}. <Link to="/queue">Show all</Link></div>}
      <ErrorBanner error={error} />
      {loading && !data ? <Loading /> : (
        <>
          <div className="q-summary" aria-label="Queue summary">
            <span className="q-chip total"><Icon name="users" size={16} /><b>{onBoard.length}</b> on the board</span>
            {LANES.map((l) => (
              <span key={l.title} className={`q-chip ${l.tone}`}>
                <span className="dot" /> {l.title.split(' - ')[0]} <b>{onBoard.filter((v) => l.statuses.includes(v.status)).length}</b>
              </span>
            ))}
          </div>
          <div className="board">
            {lanes.map((lane) => {
              const items = (data || []).filter((v) => lane.statuses.includes(v.status));
              return (
                <section key={lane.title} className={`lane ${lane.tone}`} aria-label={lane.title}>
                  <div className="lane-head">
                    <span className="h-ico"><Icon name={lane.icon} size={16} /></span>
                    <h3>{lane.title}<small>{lane.hint}</small></h3>
                    <span className="badge count">{items.length}</span>
                  </div>
                  <div className="lane-body">
                    {items.length === 0 && (
                      <div className="empty-state">
                        <span className="e-ico"><Icon name="inbox" size={22} /></span>
                        <b>None</b>
                        <span>No visits at this step right now.</span>
                      </div>
                    )}
                    {items.map((v) => {
                      const s = VISIT_STATUS[v.status];
                      return (
                        <Link key={v.id} to={nextLink(v)} className={`qcard ${TONE_OF[s.tone] || 't-muted'}`}>
                          <div className="q-top">
                            <span className="token">{v.tokenNo ?? '—'}</span>
                            <span className={`badge ${s.tone}`}>{s.label}</span>
                          </div>
                          <div className="q-name">{v.visitorName}</div>
                          <div className="small muted">{isPlaceholderHost(v.hostName) ? 'No host' : `to ${v.hostName}`} · {v.categoryName}</div>
                          <div className="q-meta">
                            <Icon name="clock" size={13} />
                            {v.status === 'DELAYED' && v.delayUntil ? `Delayed until ${fmtTime(v.delayUntil)}` :
                              v.signedAt && ['WAITING', 'DELAYED'].includes(v.status) ? `Waiting ${fmtMinutes(minutesSince(v.signedAt))}` :
                              v.entryApprovedAt ? `Entered ${fmtTime(v.entryApprovedAt)} · badge ${v.badgeNo}` :
                              `Registered ${fmtTime(v.createdAt)}`}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

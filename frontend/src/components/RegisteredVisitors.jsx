import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { ErrorBanner, Loading, StatusBadge } from './ui.jsx';
import Icon from './Icons.jsx';
import { ID_TYPES, fmtTime, isoDate } from '../utils/format.js';
import { hostLabel } from '../config/placeholderHost.js';

/**
 * Temporary: detailed list of the visitors registered on a day, shown on the reception
 * dashboard. Uses the existing APIs only (GET /visits for the day, GET /visitors/{id} for the
 * profile fields the visit list does not carry, each fetched once per visitor).
 */
export default function RegisteredVisitors({ refreshSeconds }) {
  const [date, setDate] = useState(isoDate());
  const [filter, setFilter] = useState('');
  const { data: visits, error, loading } = useApi(`/visits${qs({ date })}`, { refreshSeconds });
  const [profiles, setProfiles] = useState({});

  useEffect(() => {
    const missing = [...new Set((visits || []).map((v) => v.visitorId))].filter((id) => !(id in profiles));
    if (missing.length === 0) return;
    let live = true;
    Promise.all(missing.map((id) => api.get(`/visitors/${id}`).then((p) => [id, p], () => [id, null])))
      .then((pairs) => { if (live) setProfiles((prev) => ({ ...prev, ...Object.fromEntries(pairs) })); });
    return () => { live = false; };
  }, [visits, profiles]);

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = [...(visits || [])].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    if (!q) return list;
    return list.filter((v) => {
      const p = profiles[v.visitorId] || {};
      return [v.visitorName, p.idNumber, p.mobile, v.visitorOrganization, hostLabel(v.hostName), v.categoryName, v.tokenNo]
        .some((x) => x != null && String(x).toLowerCase().includes(q));
    });
  }, [visits, profiles, filter]);

  return (
    <section className="card t-navy" aria-labelledby="registered-h" style={{ marginTop: 16 }}>
      <h2 id="registered-h">
        <span className="h-title"><span className="h-ico"><Icon name="users" size={17} /></span>Registered visitors</span>
        <span className="badge count">{rows.length}</span>
      </h2>
      <div className="row" style={{ gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
        <label className="field" style={{ width: 180 }}>
          <span>Date</span>
          <input type="date" value={date} max={isoDate()} onChange={(e) => setDate(e.target.value || isoDate())} />
        </label>
        <label className="field grow" style={{ minWidth: 220 }}>
          <span>Search</span>
          <input type="search" placeholder="Name, ID number, mobile, host…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </label>
      </div>
      <ErrorBanner error={error} />
      {loading && !visits ? <Loading what="visitors" /> : rows.length === 0 ? (
        <p className="muted small">{filter ? 'No visitors match the search.' : 'No visitors registered on this day.'}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Token</th>
                <th>Visitor</th>
                <th>ID document</th>
                <th>Mobile</th>
                <th>Organisation</th>
                <th>Category</th>
                <th>Host</th>
                <th>Purpose</th>
                <th>Registered</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => {
                const p = profiles[v.visitorId];
                return (
                  <tr key={v.id}>
                    <td>{v.tokenNo != null ? <Link className="token" to={`/visits/${v.id}`}>{v.tokenNo}</Link> : '—'}</td>
                    <td><Link to={`/visits/${v.id}`}>{v.visitorName}</Link></td>
                    <td>{p ? `${ID_TYPES[p.idType] || p.idType} ${p.idNumber}` : '…'}</td>
                    <td>{p ? p.mobile || '—' : '…'}</td>
                    <td>{v.visitorOrganization || '—'}</td>
                    <td>{v.categoryName}</td>
                    <td>{hostLabel(v.hostName)}</td>
                    <td>{v.purpose || '—'}</td>
                    <td>{fmtTime(v.createdAt)}</td>
                    <td><StatusBadge status={v.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

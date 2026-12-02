import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import { byNo, isComingSoon } from '../config/screens.js';
import { ComingSoon } from '../components/ui.jsx';

/**
 * Route guard: signed in, and (optionally) holding one of `roles`.
 * `screen` (a screen number from config/screens.js) blocks the page with a "coming soon"
 * message while that screen is paused for the user's roles.
 */
export default function RequireAuth({ roles, screen, children }) {
  const { user, ready, hasRole, roles: userRoles } = useAuth();
  const location = useLocation();
  if (!ready) return <div className="empty">Loading…</div>;
  if (!user) return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />;
  if (roles && roles.length && !hasRole(...roles)) {
    return (
      <div className="card" role="alert">
        <h2>Not available for your role</h2>
        <p className="muted">This screen needs one of: {roles.join(', ').replaceAll('_', ' ').toLowerCase()}.</p>
      </div>
    );
  }
  if (screen && isComingSoon(byNo(screen), userRoles)) return <ComingSoon screen={byNo(screen)} />;
  return children;
}

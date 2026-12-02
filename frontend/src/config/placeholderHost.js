// Temporary, UI only: the host officer is optional at registration.
//
// The backend still needs a host on every visit, so when the receptionist does not pick one the
// form sends this placeholder staff account instead. It must exist as an active staff user with
// the Host officer role and exactly this full name (System Administrator, screen 14).
// After the visitor signs, such visits are accepted automatically on the host's behalf, so they
// go straight to "Accepted - approve entry".

export const PLACEHOLDER_HOST_NAME = 'Reception';

/** Names accepted for the placeholder account (any case, extra spaces ignored). */
const ACCEPTED_NAMES = ['reception', 'receptionist'];

const norm = (s) => (s || '').trim().replace(/\s+/g, ' ').toLowerCase();

/** True for the placeholder host, given a host object ({ fullName }) or a host name. */
export const isPlaceholderHost = (hostOrName) =>
  ACCEPTED_NAMES.includes(norm(typeof hostOrName === 'string' ? hostOrName : hostOrName?.fullName));

/** Host name for display: "No host" for the placeholder. */
export const hostLabel = (name) => (isPlaceholderHost(name) ? 'No host' : name);

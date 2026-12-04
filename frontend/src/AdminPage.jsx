import { useEffect, useState } from 'react';
import { Amplify } from 'aws-amplify';
import { fetchAuthSession } from 'aws-amplify/auth';
import { I18n } from 'aws-amplify/utils';
import { translations } from '@aws-amplify/ui';
import { Authenticator, useAuthenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import './amplify-theme.css';
import { money, date, shortDate, time } from './format.js';
import { Header } from './Header.jsx';

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: import.meta.env.VITE_USER_POOL_ID,
      userPoolClientId: import.meta.env.VITE_USER_POOL_CLIENT_ID,
      loginWith: { email: true }, // admins sign in with their email
    },
  },
});

// Login screen texts in Spanish and English, provided by Amplify UI.
I18n.putVocabularies(translations);
I18n.putVocabulariesForLanguage('es', {
  Email: 'Correo electrónico',
  'Enter your Email': 'Escribe tu correo electrónico',
  'Enter your Password': 'Escribe tu contraseña',
});

const API = import.meta.env.VITE_API_URL;

// Admin calls carry the Cognito ID token; Amplify refreshes it when needed.
export async function adminGet(path) {
  const token = (await fetchAuthSession()).tokens?.idToken?.toString();
  if (!token) throw Object.assign(new Error('no session'), { status: 401 });
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw Object.assign(new Error(`${path} ${res.status}`), { status: res.status });
  return res.json();
}

const REFRESH_MS = 5000;
const STATUSES = ['active', 'not_renewed', 'expired'];

export default function AdminPage(props) {
  return (
    <Authenticator.Provider>
      <AdminShell {...props} />
    </Authenticator.Provider>
  );
}

function AdminShell({ t, lang, onToggleLang }) {
  const { authStatus, signOut } = useAuthenticator((c) => [c.authStatus]);
  const signedIn = authStatus === 'authenticated';
  I18n.setLanguage(lang);
  return (
    <div className="page">
      <Header t={t} onToggleLang={onToggleLang}>
        <a className="btn-ghost hide-sm" href="/">
          {t.viewSite}
        </a>
        {signedIn && (
          <button type="button" className="btn-ghost" onClick={signOut}>
            {t.signOut}
          </button>
        )}
      </Header>
      {signedIn ? (
        <Dashboard t={t} />
      ) : (
        // Accounts are created by Nolan in Cognito, so sign-up is hidden.
        // key={lang} re-renders the login texts when the language changes.
        <main className="auth">
          <Authenticator hideSignUp key={lang} />
        </main>
      )}
    </div>
  );
}

function Dashboard({ t }) {
  const [stats, setStats] = useState(null);
  const [members, setMembers] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [error, setError] = useState(null); // 'session' | 'load'
  const [filter, setFilter] = useState('all');

  // Poll every 5 s so new members show up live during the demo.
  useEffect(() => {
    let stopped = false;
    let timer;
    async function load() {
      try {
        const [s, m] = await Promise.all([adminGet('/admin/stats'), adminGet('/admin/members')]);
        if (stopped) return;
        setStats(s);
        setMembers(m);
        setUpdatedAt(new Date());
        setError(null);
      } catch (e) {
        if (!stopped) setError(e.status === 401 ? 'session' : 'load');
      }
      if (!stopped) timer = setTimeout(load, REFRESH_MS);
    }
    load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  const counts = { all: members?.length ?? 0 };
  for (const s of STATUSES) counts[s] = members?.filter((m) => m.status === s).length ?? 0;
  const shown = filter === 'all' ? members : members?.filter((m) => m.status === filter);

  return (
    <main className="admin">
      <div className="admin-head">
        <h1>{t.adminTitle}</h1>
        {updatedAt && <p className="muted small">{t.updatedAt(time(updatedAt, t.locale))}</p>}
      </div>

      {error && (
        <div className="notice notice-error" role="alert">
          {error === 'session' ? t.sessionError : t.loadError}
        </div>
      )}

      {stats && (
        <div className="notice notice-info" role="status">
          {t.banner(date(stats.yearEnd, t.locale), stats.daysUntilYearEnd)}
        </div>
      )}

      <section className="kpis" aria-label={t.adminTitle}>
        <Kpi label={t.kpiActive} hint={t.kpiActiveHint} value={stats?.activeMembers} tone="ok" />
        <Kpi label={t.kpiNotRenewed} hint={t.kpiNotRenewedHint} value={stats?.notRenewed} tone="warn" />
        <Kpi label={t.kpiExpired} hint={t.kpiExpiredHint} value={stats?.expired} tone="muted" />
        <Kpi
          label={t.kpiRevenue}
          hint={t.kpiRevenueHint}
          value={stats ? money(stats.revenueThisYearCents, stats.currency, t.locale) : undefined}
        />
      </section>

      <section className="card members">
        <div className="members-head">
          <h2>{t.membersTitle}</h2>
          <div className="filters" role="group" aria-label={t.colStatus}>
            {['all', ...STATUSES].map((f) => (
              <button
                key={f}
                type="button"
                className={`chip${filter === f ? ' chip-on' : ''}`}
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
              >
                {f === 'all' ? t.filterAll : t.status[f]} <span className="chip-count">{counts[f]}</span>
              </button>
            ))}
          </div>
        </div>

        {!members ? (
          <p className="muted">{error ? '' : t.loading}</p>
        ) : shown.length === 0 ? (
          <p className="muted empty">{members.length === 0 ? t.noMembers : t.noMembersFilter}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t.colName}</th>
                  <th>{t.colEmail}</th>
                  <th>{t.colStatus}</th>
                  <th>{t.colPaidAt}</th>
                  <th>{t.colValidUntil}</th>
                  <th className="num">{t.colTotal}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => (
                  <tr key={m.email}>
                    <td className="name">{m.name}</td>
                    <td className="email">{m.email}</td>
                    <td>
                      <span className={`badge badge-${m.status}`}>{t.status[m.status] ?? m.status}</span>
                    </td>
                    <td>{shortDate(m.paidAt, t.locale)}</td>
                    <td>{shortDate(m.validUntil, t.locale)}</td>
                    <td className="num">{money(m.totalSpentCents, stats?.currency, t.locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}

function Kpi({ label, hint, value, tone }) {
  return (
    <div className={`card kpi${tone ? ` kpi-${tone}` : ''}`}>
      <p className="kpi-label">{label}</p>
      <p className="kpi-value">{value ?? '—'}</p>
      <p className="kpi-hint">{hint}</p>
    </div>
  );
}

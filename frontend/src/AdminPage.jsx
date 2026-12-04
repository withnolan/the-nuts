import { useEffect, useRef, useState } from 'react';
import { Amplify } from 'aws-amplify';
import { fetchAuthSession } from 'aws-amplify/auth';
import { I18n } from 'aws-amplify/utils';
import { translations } from '@aws-amplify/ui';
import { Authenticator, useAuthenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import './amplify-theme.css';
import { money, date, shortDate, time } from './format.js';
import { courseLabel } from './i18n.js';
import { useCountUp } from './motion.js';
import { Header } from './Header.jsx';
import { demoAdminGet } from './demo.js';

const DEMO = import.meta.env.VITE_DEMO === 'true'; // GitHub Pages build: no login, fake data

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
  'Forgot your password?': '¿Has olvidado tu contraseña?',
});

const API = import.meta.env.VITE_API_URL;

// Admin calls carry the Cognito ID token; Amplify refreshes it when needed.
export async function adminGet(path) {
  if (DEMO) return demoAdminGet(path);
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
  const signedIn = DEMO || authStatus === 'authenticated';
  I18n.setLanguage(lang);
  return (
    <div className={`page ${signedIn ? 'paper' : 'login-page'}`}>
      <Header t={t} lang={lang} onToggleLang={onToggleLang}>
        <a className="btn-ghost hide-sm" href={import.meta.env.BASE_URL}>
          {t.viewSite}
        </a>
        {signedIn && !DEMO && (
          <button type="button" className="btn-ghost" onClick={signOut}>
            {t.signOut}
          </button>
        )}
      </Header>
      {/* While Amplify checks for a saved session, show nothing instead of flashing the login. */}
      {!DEMO && authStatus === 'configuring' ? null : signedIn ? (
        <Dashboard t={t} />
      ) : (
        <main className="login">
          <div className="login-intro">
            <p className="eyebrow rise" style={{ '--d': '0ms' }}>
              SEA<span className="wordmark-dot">.</span>
            </p>
            <h1 className="display rise" style={{ '--d': '60ms' }}>
              {t.loginTitle}
            </h1>
            <p className="lead rise" style={{ '--d': '140ms' }}>
              {t.loginLead}
            </p>
          </div>
          <div className="login-box rise" style={{ '--d': '200ms' }}>
            {/* Accounts are created by Nolan in Cognito, so sign-up is hidden.
                key={lang} re-renders the login texts when the language changes. */}
            <Authenticator hideSignUp key={lang} />
          </div>
        </main>
      )}
    </div>
  );
}

function Dashboard({ t }) {
  const [stats, setStats] = useState(null);
  const [members, setMembers] = useState(null);
  const [events, setEvents] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [error, setError] = useState(null); // 'session' | 'load'
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [openEvent, setOpenEvent] = useState(null);
  const [fresh, setFresh] = useState(() => new Set()); // emails that just paid
  const [toasts, setToasts] = useState([]);
  const known = useRef(null); // emails + paidAt seen in the previous poll
  const knownTickets = useRef(null);

  // Poll every 5 s so new members show up live during the demo.
  useEffect(() => {
    let stopped = false;
    let timer;
    async function load() {
      try {
        const [s, m, ev] = await Promise.all([
          adminGet('/admin/stats'),
          adminGet('/admin/members'),
          adminGet('/admin/events'),
        ]);
        if (stopped) return;
        // Anyone with a new payment since the last poll gets highlighted.
        const keys = new Map(m.map((x) => [x.email, x.paidAt]));
        if (known.current) {
          const news = m.filter((x) => known.current.get(x.email) !== x.paidAt);
          if (news.length) {
            setFresh(new Set(news.map((x) => x.email)));
            setToasts((ts) => [
              ...ts,
              ...news.map((x) => ({ id: `${x.email}-${x.paidAt}`, text: t.newMember(x.name) })),
            ]);
          }
        }
        known.current = keys;
        // New ticket sales since the last poll also get a toast.
        const sold = new Set(ev.flatMap((e) => e.attendees.map((a) => `${e.id}|${a.email}|${a.paidAt}`)));
        if (knownTickets.current) {
          const news = ev.flatMap((e) =>
            e.attendees
              .filter((a) => !knownTickets.current.has(`${e.id}|${a.email}|${a.paidAt}`))
              .map((a) => ({ e, a })),
          );
          if (news.length)
            setToasts((ts) => [
              ...ts,
              ...news.map(({ e, a }) => ({
                id: `${e.id}|${a.email}|${a.paidAt}`,
                text: t.ticketSold(a.name, e.title.es),
              })),
            ]);
        }
        knownTickets.current = sold;
        setEvents(ev);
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

  const dismissToast = (id) => setToasts((ts) => ts.filter((x) => x.id !== id));

  const counts = { all: members?.length ?? 0 };
  for (const s of STATUSES) counts[s] = members?.filter((m) => m.status === s).length ?? 0;
  const q = query.trim().toLowerCase();
  const shown = members?.filter(
    (m) =>
      (filter === 'all' || m.status === filter) &&
      (!q || m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q)),
  );
  const yearDone = stats ? Math.min(1, Math.max(0, 1 - stats.daysUntilYearEnd / 365)) : 0;

  return (
    <main className="admin">
      <div className="admin-head">
        <div>
          <p className="eyebrow rise" style={{ '--d': '0ms' }}>
            {stats ? t.course(courseLabel(stats.yearEnd)) : ' '}
          </p>
          <h1 className="display display-sm rise" style={{ '--d': '60ms' }}>
            {t.adminTitle}
          </h1>
        </div>
        {updatedAt && (
          <p className="live" title={time(updatedAt, t.locale)}>
            <span className={`live-dot${error ? ' is-off' : ''}`} />
            {t.live} · {time(updatedAt, t.locale)}
          </p>
        )}
      </div>

      {error && (
        <div className="notice notice-error" role="alert">
          {error === 'session' ? t.sessionError : t.loadError}
        </div>
      )}

      {stats && (
        <div className="year rise" style={{ '--d': '120ms' }}>
          <p>{t.yearProgress(date(stats.yearEnd, t.locale), stats.daysUntilYearEnd)}</p>
          <div className="year-track" aria-hidden="true">
            <div className="year-fill" style={{ transform: `scaleX(${yearDone})` }} />
          </div>
        </div>
      )}

      <section className="kpis rise" style={{ '--d': '180ms' }} aria-label={t.adminTitle}>
        <Kpi label={t.kpiActive} hint={t.kpiActiveHint} value={stats?.activeMembers} tone="ok" />
        <Kpi label={t.kpiNotRenewed} hint={t.kpiNotRenewedHint} value={stats?.notRenewed} tone="warn" />
        <Kpi label={t.kpiExpired} hint={t.kpiExpiredHint} value={stats?.expired} tone="muted" />
        <Kpi
          label={t.kpiRevenue}
          hint={t.kpiRevenueHint}
          value={stats?.revenueThisYearCents}
          format={(v) => money(Math.round(v), stats?.currency, t.locale)}
        />
      </section>

      <section className="members rise" style={{ '--d': '240ms' }}>
        <div className="members-head">
          <h2>{t.membersTitle}</h2>
          <input
            type="search"
            className="search"
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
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
          <p className="muted empty">{error ? '' : t.loading}</p>
        ) : shown.length === 0 ? (
          <p className="muted empty">{members.length === 0 ? t.noMembers : q ? t.noResults : t.noMembersFilter}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t.colMember}</th>
                  <th>{t.colStatus}</th>
                  <th className="hide-md">{t.colPaidAt}</th>
                  <th className="hide-sm">{t.colValidUntil}</th>
                  <th className="num">{t.colTotal}</th>
                </tr>
              </thead>
              <tbody key={filter}>
                {shown.map((m, i) => (
                  <tr
                    key={m.email}
                    className={fresh.has(m.email) ? 'row-new' : ''}
                    style={{ '--i': Math.min(i, 12) }}
                    onAnimationEnd={(e) => {
                      if (e.animationName === 'row-flash')
                        setFresh((f) => {
                          const n = new Set(f);
                          n.delete(m.email);
                          return n;
                        });
                    }}
                  >
                    <td>
                      <div className="m-cell">
                        <span className={`avatar avatar-${m.status}`} aria-hidden="true">
                          {initials(m.name)}
                        </span>
                        <span>
                          <span className="m-name">{m.name}</span>
                          <span className="m-email">{m.email}</span>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className={`status status-${m.status}`}>{t.status[m.status] ?? m.status}</span>
                    </td>
                    <td className="hide-md">{shortDate(m.paidAt, t.locale)}</td>
                    <td className="hide-sm">{shortDate(m.validUntil, t.locale)}</td>
                    <td className="num">{money(m.totalSpentCents, stats?.currency, t.locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {events && (
        <section className="admin-events rise" style={{ '--d': '300ms' }}>
          <div className="members-head">
            <h2>{t.adminEventsTitle}</h2>
          </div>
          <div className="aev-grid">
            {events.map((e) => {
              const members = e.attendees.filter((a) => a.amountCents === e.memberPriceCents).length;
              const general = e.ticketsSold - members;
              const open = openEvent === e.id;
              return (
                <article key={e.id} className="aev">
                  <div className="aev-top">
                    <div>
                      <h3>{e.title[t.locale.startsWith('es') ? 'es' : 'en'] ?? e.title.es}</h3>
                      <p className="muted small">
                        {shortDate(e.date, t.locale)} · {e.place}
                      </p>
                    </div>
                    {new Date(e.date) < new Date() && <span className="aev-past">{t.pastEvent}</span>}
                  </div>
                  <div className="aev-nums">
                    <div>
                      <span className="aev-big">{e.ticketsSold}</span>
                      <span className="muted small">{t.ticketsWord(e.ticketsSold).replace(/^\d+\s/, '')}</span>
                    </div>
                    <div className="num">
                      <span className="aev-big">{money(e.revenueCents, e.currency, t.locale)}</span>
                      <span className="muted small">{t.colRevenue}</span>
                    </div>
                  </div>
                  <div className="aev-bar" aria-hidden="true">
                    <span className="aev-bar-m" style={{ flexGrow: members }} />
                    <span className="aev-bar-g" style={{ flexGrow: general }} />
                  </div>
                  <p className="aev-legend small">
                    <span className="lg lg-m">{t.splitMembers(members)}</span>
                    <span className="lg lg-g">{t.splitGeneral(general)}</span>
                  </p>
                  {e.ticketsSold > 0 ? (
                    <>
                      <button
                        type="button"
                        className="aev-toggle"
                        aria-expanded={open}
                        onClick={() => setOpenEvent(open ? null : e.id)}
                      >
                        {open ? t.hideAttendees : t.showAttendees}
                      </button>
                      <div className={`aev-list${open ? ' is-open' : ''}`} inert={!open}>
                        <ul>
                          {e.attendees.map((a) => (
                            <li key={`${a.email}-${a.paidAt}`}>
                              <span>{a.name}</span>
                              <span className="muted">
                                {money(a.amountCents, e.currency, t.locale)}
                                {a.amountCents === e.memberPriceCents ? ` · ${t.memberPriceTag}` : ''}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </>
                  ) : (
                    <p className="muted small aev-none">{t.noAttendees}</p>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map((x) => (
          <Toast key={x.id} onDone={() => dismissToast(x.id)}>
            {x.text}
          </Toast>
        ))}
      </div>
    </main>
  );
}

// "Lucía Fernández" -> "LF"
const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

function Kpi({ label, hint, value, tone, format = (v) => Math.round(v) }) {
  const shown = useCountUp(value);
  return (
    <div className={`kpi${tone ? ` kpi-${tone}` : ''}`}>
      <p className="kpi-label">{label}</p>
      <p className="kpi-value">{value == null ? '—' : format(shown)}</p>
      <p className="kpi-hint">{hint}</p>
    </div>
  );
}

// Shows for 4 s, then plays a short exit before being removed.
function Toast({ children, onDone }) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setLeaving(true), 4000);
    return () => clearTimeout(a);
  }, []);
  return (
    <div
      className={`toast${leaving ? ' is-leaving' : ''}`}
      role="status"
      onTransitionEnd={(e) => leaving && e.propertyName === 'opacity' && onDone()}
    >
      <span className="toast-dot" />
      {children}
    </div>
  );
}

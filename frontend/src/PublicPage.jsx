import { useEffect, useState } from 'react';
import { getSettings, startCheckout } from './api.js';
import { money, moneyShort, date, dotDate } from './format.js';
import { courseLabel } from './i18n.js';
import { Header } from './Header.jsx';
import { MemberCard } from './MemberCard.jsx';
import { Events, useEvents } from './Events.jsx';

const NAME_KEY = 'sea:pendingName';

// Stripe sends the visitor back to /?pago=ok or /?pago=cancelado.
function readReturnStatus() {
  const params = new URLSearchParams(window.location.search);
  const pago = params.get('pago');
  const evento = params.get('evento');
  if (pago) {
    params.delete('pago');
    params.delete('evento');
    const rest = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
  }
  return { status: pago === 'ok' || pago === 'cancelado' ? pago : null, eventId: evento };
}

export default function PublicPage({ t, lang, onToggleLang }) {
  const [settings, setSettings] = useState(null);
  const [settingsError, setSettingsError] = useState(false);
  const [ret] = useState(readReturnStatus);
  const returned = ret.status;
  const [events, eventsError] = useEvents();
  // After paying, show the name they typed before leaving for Stripe.
  const [name, setName] = useState(() => (returned ? (sessionStorage.getItem(NAME_KEY) ?? '') : ''));
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null); // { code, validUntil }
  // Coming back from a ticket purchase shows the ticket message, not the membership one.
  const ticketPaid = returned === 'ok' && !!ret.eventId;
  const paid = returned === 'ok' && !ticketPaid;
  const boughtEvent = ticketPaid ? events?.find((e) => e.id === ret.eventId) : null;

  useEffect(() => {
    getSettings()
      .then(setSettings)
      .catch(() => setSettingsError(true));
  }, []);

  async function onSubmit(e) {
    e.preventDefault();
    setError(null);
    setSending(true);
    try {
      const r = await startCheckout(name.trim(), email.trim());
      if (r.url) {
        sessionStorage.setItem(NAME_KEY, name.trim());
        window.location.href = r.url;
        return; // keep the button busy while the browser leaves
      }
      setError({ code: r.error, validUntil: r.validUntil });
    } catch {
      setError({ code: 'generic' });
    }
    setSending(false);
  }

  const errorText = (err) => {
    const msg = t.errors[err.code] ?? t.errors.generic;
    return typeof msg === 'function' ? msg(date(err.validUntil, t.locale)) : msg;
  };

  const maxSaving = events?.length ? Math.max(...events.map((e) => e.priceCents - e.memberPriceCents)) : 0;
  const price = settings ? money(settings.priceCents, settings.currency, t.locale) : '';
  const course = settings ? courseLabel(settings.validUntil) : '—';

  return (
    <div className="page paper">
      <Header t={t} lang={lang} onToggleLang={onToggleLang}>
        <a className="nav-link hide-sm" href="#eventos">
          {t.navEvents}
        </a>
        {!paid && (
          <a className="btn-ghost hide-sm" href="#unirse">
            {t.navJoin}
          </a>
        )}
      </Header>

      <main className="public">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow rise" style={{ '--d': '0ms' }}>
              {settings ? t.course(course) : ' '}
            </p>
            {paid || ticketPaid ? (
              <h1 className="display rise" style={{ '--d': '60ms' }}>
                {ticketPaid ? t.ticketOkTitle : t.paidOkTitle}
              </h1>
            ) : (
              <h1 className="display">
                <span className="rise" style={{ '--d': '60ms' }}>
                  {t.heroTitle[0]}
                </span>{' '}
                <em className="rise" style={{ '--d': '140ms' }}>
                  {t.heroTitle[1]}
                </em>
              </h1>
            )}

            {returned === 'ok' && (
              <p className="notice notice-ok rise" role="status" style={{ '--d': '200ms' }}>
                {ticketPaid
                  ? boughtEvent
                    ? t.ticketOk(boughtEvent.title[lang] ?? boughtEvent.title.es)
                    : t.ticketOkGeneric
                  : t.paidOk}
              </p>
            )}
            {returned === 'cancelado' && (
              <p className="notice notice-warn rise" role="status" style={{ '--d': '200ms' }}>
                {t.paidCancelled}
              </p>
            )}

            {!paid && !ticketPaid && (
              <>
                <p className="lead rise" style={{ '--d': '220ms' }}>
                  {t.heroLead}
                </p>

                <div className="join rise" id="unirse" style={{ '--d': '300ms' }}>
                  {settingsError ? (
                    <p className="form-error" role="alert">
                      {t.errors.settings}
                    </p>
                  ) : (
                    <form onSubmit={onSubmit}>
                      <div className="price-block">
                        {settings ? (
                          <>
                            <span className="price-big">{moneyShort(settings.priceCents, settings.currency, t.locale)}</span>
                            <span className="price-per">{t.perCourse}</span>
                            <span className="price-valid">{t.validUntilLong(date(settings.validUntil, t.locale))}</span>
                          </>
                        ) : (
                          <span className="price-valid">{t.loading}</span>
                        )}
                      </div>
                      <div className="fields">
                        <div className="field">
                          <label htmlFor="name">{t.nameLabel}</label>
                          <input
                            id="name"
                            name="name"
                            autoComplete="name"
                            required
                            maxLength={100}
                            placeholder={t.namePlaceholder}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor="email">{t.emailLabel}</label>
                          <input
                            id="email"
                            name="email"
                            type="email"
                            autoComplete="email"
                            required
                            placeholder={t.emailPlaceholder}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                          />
                        </div>
                      </div>

                      {error && (
                        <p className="form-error" role="alert">
                          {errorText(error)}
                        </p>
                      )}

                      <button
                        type="submit"
                        className={`btn-primary${sending ? ' is-busy' : ''}`}
                        disabled={sending || !settings}
                      >
                        <span className="btn-label">{sending ? t.redirecting : t.joinButton(price)}</span>
                        <span className="btn-arrow" aria-hidden="true">
                          →
                        </span>
                        <span className="btn-spinner" aria-hidden="true" />
                      </button>
                      <p className="fine-print">{t.secureNote}</p>
                    </form>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="hero-card rise-card">
            {maxSaving > 0 && !ticketPaid && (
              <p className="savings-chip">{t.savingsChip(moneyShort(maxSaving, events[0].currency, t.locale))}</p>
            )}
            <MemberCard
              t={t}
              name={name.trim()}
              course={course}
              validUntil={settings ? dotDate(settings.validUntil) : '—'}
              paid={paid}
            />
          </div>
        </section>

      </main>

      <Events
        t={t}
        lang={lang}
        events={events}
        loadError={eventsError}
        name={name}
        setName={setName}
        email={email}
        setEmail={setEmail}
      />

      <footer className="footer">
        <span>
          SEA<span className="wordmark-dot">.</span> {t.brandFull}
        </span>
        <a href={`${import.meta.env.BASE_URL}#/admin`}>{t.adminLink}</a>
      </footer>
    </div>
  );
}

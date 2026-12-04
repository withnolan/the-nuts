import { useEffect, useRef, useState } from 'react';
import { getEvents, startEventCheckout } from './api.js';
import { moneyShort, eventDate } from './format.js';

export function useEvents() {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    getEvents()
      .then(setEvents)
      .catch(() => setError(true));
  }, []);
  return [events, error];
}

const title = (ev, lang) => ev.title[lang] ?? ev.title.es;
const discount = (ev) => Math.round((1 - ev.memberPriceCents / ev.priceCents) * 100);

// Upcoming events as poster cards on a dark band. "Buy ticket" opens a small dialog.
export function Events({ t, lang, events, loadError, name, setName, email, setEmail }) {
  const [buying, setBuying] = useState(null); // the event being bought

  return (
    <section className="events-band" id="eventos">
      <div className="events-inner">
        <div className="events-head">
          <div>
            <p className="eyebrow eyebrow-dark">{t.eventsKicker}</p>
            <h2 className="section-title">{t.eventsTitle}</h2>
          </div>
          <p className="events-lead">{t.eventsLead}</p>
        </div>

        {loadError ? (
          <p className="events-empty">{t.eventsError}</p>
        ) : !events ? (
          <p className="events-empty">{t.loading}</p>
        ) : events.length === 0 ? (
          <p className="events-empty">{t.eventsEmpty}</p>
        ) : (
          <ol className="event-grid">
            {events.map((ev, i) => {
              const d = eventDate(ev.date, t.locale);
              return (
                <li key={ev.id} className="event-card" style={{ '--i': i }}>
                  <div className="ec-top">
                    <div className="ec-date">
                      <span className="ec-day">{d.day}</span>
                      <span className="ec-month">{d.month}</span>
                    </div>
                    <span className="ec-off">−{discount(ev)}%</span>
                  </div>
                  <h3 className="ec-title">{title(ev, lang)}</h3>
                  <p className="ec-meta">
                    {d.when} · {ev.place}
                  </p>
                  <div className="ec-prices">
                    <div>
                      <span className="ec-k">{t.priceGeneral}</span>
                      <span className="ec-v ec-general">{moneyShort(ev.priceCents, ev.currency, t.locale)}</span>
                    </div>
                    <div>
                      <span className="ec-k">{t.priceMembers}</span>
                      <span className="ec-v ec-member">{moneyShort(ev.memberPriceCents, ev.currency, t.locale)}</span>
                    </div>
                  </div>
                  <button type="button" className="ec-buy" onClick={() => setBuying(ev)}>
                    {t.buyTicket}
                    <span aria-hidden="true">→</span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {buying && (
        <TicketDialog
          key={buying.id}
          t={t}
          lang={lang}
          ev={buying}
          name={name}
          setName={setName}
          email={email}
          setEmail={setEmail}
          onClose={() => setBuying(null)}
        />
      )}
    </section>
  );
}

function TicketDialog({ t, lang, ev, name, setName, email, setEmail, onClose }) {
  const [leaving, setLeaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const first = useRef(null);
  const d = eventDate(ev.date, t.locale);

  const close = () => setLeaving(true);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e) => e.key === 'Escape' && setLeaving(true);
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, []);

  async function buy(e) {
    e.preventDefault();
    setError(null);
    setSending(true);
    try {
      const r = await startEventCheckout(ev.id, name.trim(), email.trim());
      if (r.url) {
        sessionStorage.setItem('sea:pendingName', name.trim());
        window.location.href = r.url;
        return;
      }
      setError(r.error);
    } catch {
      setError('generic');
    }
    setSending(false);
  }

  return (
    <div
      className={`dialog-backdrop${leaving ? ' is-leaving' : ''}`}
      onMouseDown={(e) => e.target === e.currentTarget && close()}
      onTransitionEnd={(e) => leaving && e.target === e.currentTarget && onClose()}
    >
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <button type="button" className="dialog-close" onClick={close} aria-label={t.closeBuy}>
          ×
        </button>
        <p className="eyebrow">{t.buyTitle}</p>
        <h2 id="dialog-title" className="dialog-title">
          {title(ev, lang)}
        </h2>
        <p className="dialog-meta">
          {d.full} · {ev.place}
        </p>
        <div className="dialog-prices">
          <span>
            {t.priceGeneral} <strong>{moneyShort(ev.priceCents, ev.currency, t.locale)}</strong>
          </span>
          <span className="dialog-member">
            {t.priceMembers} <strong>{moneyShort(ev.memberPriceCents, ev.currency, t.locale)}</strong>
          </span>
        </div>

        <form onSubmit={buy}>
          <div className="field">
            <label htmlFor="t-name">{t.nameLabel}</label>
            <input
              ref={first}
              id="t-name"
              autoComplete="name"
              required
              maxLength={100}
              placeholder={t.namePlaceholder}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="t-email">{t.emailLabel}</label>
            <input
              id="t-email"
              type="email"
              autoComplete="email"
              required
              placeholder={t.emailPlaceholder}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {error && (
            <p className="form-error" role="alert">
              {t.errors[error] ?? t.errors.generic}
            </p>
          )}
          <button type="submit" className={`btn-primary${sending ? ' is-busy' : ''}`} disabled={sending}>
            <span className="btn-label">{sending ? t.redirecting : t.ticketContinue}</span>
            <span className="btn-arrow" aria-hidden="true">
              →
            </span>
            <span className="btn-spinner" aria-hidden="true" />
          </button>
          <p className="fine-print">{t.ticketNote}</p>
        </form>
      </div>
    </div>
  );
}

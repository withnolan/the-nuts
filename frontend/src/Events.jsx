import { useEffect, useState } from 'react';
import { getEvents, startEventCheckout } from './api.js';
import { money, eventDate } from './format.js';

// Upcoming events with general and member price, and an inline ticket form.
export function Events({ t, lang, events, loadError, name, setName, email, setEmail }) {
  const [openId, setOpenId] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  async function buy(e, id) {
    e.preventDefault();
    setError(null);
    setSending(true);
    try {
      const r = await startEventCheckout(id, name.trim(), email.trim());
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
    <section className="events" id="eventos">
      <div className="events-head">
        <h2 className="section-title">{t.eventsTitle}</h2>
        <p className="muted">{t.eventsLead}</p>
      </div>
      {loadError ? (
        <p className="muted">{t.eventsError}</p>
      ) : !events ? (
        <p className="muted">{t.loading}</p>
      ) : events.length === 0 ? (
        <p className="muted">{t.eventsEmpty}</p>
      ) : (
        <ol className="event-list">
          {events.map((ev) => {
            const d = eventDate(ev.date, t.locale);
            const open = openId === ev.id;
            return (
              <li key={ev.id} className={`event${open ? ' is-open' : ''}`}>
                <div className="event-row">
                  <div className="ev-date">
                    <span className="ev-day">{d.day}</span>
                    <span className="ev-month">{d.month}</span>
                  </div>
                  <div className="ev-info">
                    <h3>{ev.title[lang] ?? ev.title.es}</h3>
                    <p className="muted">
                      {d.when} · {ev.place}
                    </p>
                  </div>
                  <div className="ev-price">
                    <span>{money(ev.priceCents, ev.currency, t.locale)}</span>
                    <span className="ev-member">
                      {t.memberPrice(money(ev.memberPriceCents, ev.currency, t.locale))}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost"
                    aria-expanded={open}
                    onClick={() => {
                      setError(null);
                      setOpenId(open ? null : ev.id);
                    }}
                  >
                    {open ? t.closeBuy : t.buyTicket}
                  </button>
                </div>
                <div className="event-buy" inert={!open}>
                  <form className="event-buy-inner" onSubmit={(e) => buy(e, ev.id)}>
                    <div className="fields">
                      <div className="field">
                        <label htmlFor={`n-${ev.id}`}>{t.nameLabel}</label>
                        <input
                          id={`n-${ev.id}`}
                          autoComplete="name"
                          required
                          maxLength={100}
                          placeholder={t.namePlaceholder}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor={`e-${ev.id}`}>{t.emailLabel}</label>
                        <input
                          id={`e-${ev.id}`}
                          type="email"
                          autoComplete="email"
                          required
                          placeholder={t.emailPlaceholder}
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                        />
                      </div>
                    </div>
                    {open && error && (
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
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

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

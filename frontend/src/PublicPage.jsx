import { useEffect, useState } from 'react';
import { getSettings, startCheckout } from './api.js';
import { money, date } from './format.js';
import { Header } from './Header.jsx';

// Stripe sends the visitor back to /?pago=ok or /?pago=cancelado.
function readReturnStatus() {
  const params = new URLSearchParams(window.location.search);
  const pago = params.get('pago');
  if (pago) {
    params.delete('pago');
    const rest = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
  }
  return pago === 'ok' || pago === 'cancelado' ? pago : null;
}

export default function PublicPage({ t, onToggleLang }) {
  const [settings, setSettings] = useState(null);
  const [settingsError, setSettingsError] = useState(false);
  const [returned] = useState(readReturnStatus);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null); // { code, validUntil }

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
        window.location.href = r.url;
        return; // keep the button disabled while the browser leaves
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

  return (
    <div className="page">
      <Header t={t} onToggleLang={onToggleLang} />

      <main className="public">
        {returned === 'ok' && (
          <div className="notice notice-ok" role="status">
            <strong>{t.paidOk}</strong> {t.paidOkDetail}
          </div>
        )}
        {returned === 'cancelado' && (
          <div className="notice notice-warn" role="status">
            {t.paidCancelled}
          </div>
        )}

        <section className="hero">
          <div className="hero-copy">
            <h1>{t.heroTitle(settings?.membershipName ?? 'Socio')}</h1>
            <p className="lead">{t.heroLead}</p>

            <h2 className="benefits-title">{t.benefitsTitle}</h2>
            <ul className="benefits">
              {t.benefits.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>

          <div className="card join-card">
            {settingsError ? (
              <p className="form-error" role="alert">
                {t.errors.settings}
              </p>
            ) : !settings ? (
              <p className="muted">{t.loading}</p>
            ) : (
              <>
                <div className="price">
                  <span className="price-amount">{money(settings.priceCents, settings.currency, t.locale)}</span>
                  <span className="price-period">{t.perYear}</span>
                </div>
                <p className="muted valid">{t.validUntil(date(settings.validUntil, t.locale))}</p>

                <form onSubmit={onSubmit}>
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

                  {error && (
                    <p className="form-error" role="alert">
                      {errorText(error)}
                    </p>
                  )}

                  <button type="submit" className="btn-primary" disabled={sending}>
                    {sending ? t.redirecting : t.joinButton}
                  </button>
                  <p className="fine-print">{t.secureNote}</p>
                </form>
              </>
            )}
          </div>
        </section>
      </main>

      <footer className="footer">
        <a href="/admin">{t.adminLink}</a>
      </footer>
    </div>
  );
}

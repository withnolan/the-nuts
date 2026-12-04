// Top bar shared by both pages: wordmark, page-specific actions, language switch.
export function Header({ t, lang, onToggleLang, children }) {
  return (
    <header className="header">
      <a className="wordmark" href={import.meta.env.BASE_URL} aria-label={`SEA · ${t.brandFull}`}>
        SEA<span className="wordmark-dot">.</span>
        <span className="wordmark-full">{t.brandFull}</span>
      </a>
      <div className="header-actions">
        {children}
        <button
          type="button"
          className="lang-switch"
          onClick={onToggleLang}
          aria-label="Cambiar idioma / Change language"
        >
          <span className={lang === 'es' ? 'on' : ''} lang="es">
            ES
          </span>
          <span className={lang === 'en' ? 'on' : ''} lang="en">
            EN
          </span>
        </button>
      </div>
    </header>
  );
}

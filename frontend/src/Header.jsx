// Top bar shared by both pages: brand, page-specific actions, language switch.
export function Header({ t, onToggleLang, children }) {
  return (
    <header className="header">
      <a className="brand" href="/">
        <span className="brand-mark">{t.brand}</span>
        <span className="brand-name">{t.brandFull}</span>
      </a>
      <div className="header-actions">
        {children}
        <button
          type="button"
          className="btn-ghost"
          onClick={onToggleLang}
          lang={t.langName === 'English' ? 'en' : 'es'}
        >
          {t.langName}
        </button>
      </div>
    </header>
  );
}

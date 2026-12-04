import { lazy, Suspense, useEffect, useState } from 'react';
import { text, initialLang } from './i18n.js';
import PublicPage from './PublicPage.jsx';

// The admin page (Amplify login, dashboard) is only downloaded when /admin is opened.
const AdminPage = lazy(() => import('./AdminPage.jsx'));

// Two pages, no router: /admin (or /#/admin, which works even without a
// hosting rewrite rule) shows the dashboard; everything else is the public page.
const isAdmin = () => window.location.pathname.startsWith('/admin') || window.location.hash.startsWith('#/admin');

export default function App() {
  const [lang, setLang] = useState(initialLang);
  const t = text[lang];

  useEffect(() => {
    localStorage.setItem('lang', lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const toggleLang = () => setLang(lang === 'es' ? 'en' : 'es');

  return isAdmin() ? (
    <Suspense fallback={<p className="muted loading-page">{t.loading}</p>}>
      <AdminPage t={t} lang={lang} onToggleLang={toggleLang} />
    </Suspense>
  ) : (
    <PublicPage t={t} lang={lang} onToggleLang={toggleLang} />
  );
}

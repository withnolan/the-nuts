import { lazy, Suspense, useEffect, useState } from 'react';
import { text, initialLang } from './i18n.js';
import PublicPage from './PublicPage.jsx';
import { resetDemo } from './demo.js';

const DEMO = import.meta.env.VITE_DEMO === 'true';

// The admin page (Amplify login, dashboard) is only downloaded when /admin is opened.
const AdminPage = lazy(() => import('./AdminPage.jsx'));

// Two pages, no router: /admin (or /#/admin, which works even without a
// hosting rewrite rule) shows the dashboard; everything else is the public page.
const isAdmin = () => window.location.pathname.startsWith(`${import.meta.env.BASE_URL}admin`) || window.location.hash.startsWith('#/admin');

export default function App() {
  const [lang, setLang] = useState(initialLang);
  const t = text[lang];
  // Links like #/admin change only the hash, which doesn't reload the page.
  const [admin, setAdmin] = useState(isAdmin);
  useEffect(() => {
    const onHash = () => setAdmin(isAdmin());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    localStorage.setItem('lang', lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const toggleLang = () => setLang(lang === 'es' ? 'en' : 'es');

  const page = admin ? (
    <Suspense fallback={<p className="muted loading-page">{t.loading}</p>}>
      <AdminPage t={t} lang={lang} onToggleLang={toggleLang} />
    </Suspense>
  ) : (
    <PublicPage t={t} lang={lang} onToggleLang={toggleLang} />
  );
  return DEMO ? (
    <>
      <DemoBanner lang={lang} />
      {page}
    </>
  ) : (
    page
  );
}

// GitHub Pages only: the AWS version was deleted after the hackathon.
function DemoBanner({ lang }) {
  const es = lang === 'es';
  const reset = () => { resetDemo(); window.location.href = import.meta.env.BASE_URL; };
  return (
    <div className="demo-banner" role="note">
      <span className="demo-long">
        {es
          ? 'Demo sin AWS: los pagos son simulados (sin Stripe) y los datos se guardan solo en tu navegador. Panel de la junta sin contraseña.'
          : 'Demo without AWS: payments are simulated (no Stripe) and data stays in your browser. Board dashboard without password.'}
      </span>
      <span className="demo-short">{es ? 'Demo sin AWS · pagos simulados' : 'Demo without AWS · simulated payments'}</span>
      <a href={`${import.meta.env.BASE_URL}demo.mp4`}>{es ? 'Vídeo' : 'Video'}</a>
      <a href={`${import.meta.env.BASE_URL}#/admin`}>{es ? 'Panel' : 'Dashboard'}</a>
      <a href={`${import.meta.env.BASE_URL}info.html`}>{es ? 'Contacto' : 'Contact'}</a>
      <button type="button" onClick={reset}>{es ? 'Reiniciar' : 'Reset'}</button>
    </div>
  );
}

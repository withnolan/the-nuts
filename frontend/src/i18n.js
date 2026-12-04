// All visible text, one object per language. Add a key to both languages.
export const LANGS = ['es', 'en'];

export const text = {
  es: {
    locale: 'es-ES',
    langName: 'English',
    brand: 'SEA',
    brandFull: 'Spanish Entrepreneurship Association',

    // Public page
    heroTitle: (name) => `Hazte ${name.toLowerCase()} de SEA`,
    heroLead: 'Paga una vez al año y ahorra en todos nuestros eventos.',
    perYear: 'al año',
    validUntil: (date) => `Válido hasta el ${date}`,
    benefitsTitle: 'Qué incluye',
    benefits: [
      'Descuentos en las entradas de los eventos de SEA',
      'Un único pago, sin renovación automática',
      'Pago seguro con tarjeta a través de Stripe',
    ],
    nameLabel: 'Nombre y apellidos',
    emailLabel: 'Correo electrónico',
    namePlaceholder: 'Ana García',
    emailPlaceholder: 'ana@ejemplo.com',
    joinButton: 'Hazte socio',
    redirecting: 'Abriendo el pago…',
    secureNote: 'Te llevaremos a la página de pago de Stripe. No guardamos los datos de tu tarjeta.',
    loading: 'Cargando…',
    paidOk: '¡Pago recibido! Ya eres socio.',
    paidOkDetail: 'Recibirás el recibo de Stripe por correo electrónico.',
    paidCancelled: 'Pago cancelado. No se te ha cobrado nada.',
    errors: {
      already_member: (date) => `Ya eres socio hasta el ${date}.`,
      invalid_name: 'Escribe tu nombre (máximo 100 caracteres).',
      invalid_email: 'Escribe un correo electrónico válido.',
      settings: 'No hemos podido cargar la información. Recarga la página.',
      generic: 'Algo ha fallado al abrir el pago. Inténtalo de nuevo en unos segundos.',
    },
    adminLink: 'Acceso administración',

    // Admin
    adminTitle: 'Panel de cuotas',
    signOut: 'Cerrar sesión',
    viewSite: 'Ver la web pública',
    banner: (date, days) =>
      days === 1
        ? `Todas las membresías terminan el ${date} (queda 1 día).`
        : `Todas las membresías terminan el ${date} (quedan ${days} días).`,
    kpiActive: 'Socios activos',
    kpiActiveHint: 'Han pagado este curso',
    kpiNotRenewed: 'Sin renovar',
    kpiNotRenewedHint: 'Socios del curso pasado',
    kpiExpired: 'Caducados',
    kpiExpiredHint: 'Hace más de un curso',
    kpiRevenue: 'Ingresos este curso',
    kpiRevenueHint: 'Cuotas cobradas',
    membersTitle: 'Socios',
    filterAll: 'Todos',
    colName: 'Nombre',
    colEmail: 'Correo',
    colStatus: 'Estado',
    colPaidAt: 'Último pago',
    colValidUntil: 'Válido hasta',
    colTotal: 'Total pagado',
    status: { active: 'Activo', not_renewed: 'Sin renovar', expired: 'Caducado' },
    noMembers: 'Todavía no hay socios.',
    noMembersFilter: 'No hay socios con este estado.',
    updatedAt: (time) => `Actualizado a las ${time} · se actualiza cada 5 s`,
    loadError: 'No se han podido cargar los datos. Reintentando…',
    sessionError: 'Tu sesión ha caducado. Cierra sesión y vuelve a entrar.',
  },

  en: {
    locale: 'en-GB',
    langName: 'Español',
    brand: 'SEA',
    brandFull: 'Spanish Entrepreneurship Association',

    heroTitle: () => 'Become an SEA member',
    heroLead: 'Pay once a year and save on all our events.',
    perYear: 'per year',
    validUntil: (date) => `Valid until ${date}`,
    benefitsTitle: "What's included",
    benefits: [
      'Discounts on tickets for SEA events',
      'One payment, no automatic renewal',
      'Secure card payment through Stripe',
    ],
    nameLabel: 'Full name',
    emailLabel: 'Email',
    namePlaceholder: 'Ana García',
    emailPlaceholder: 'ana@example.com',
    joinButton: 'Become a member',
    redirecting: 'Opening payment…',
    secureNote: "We'll take you to Stripe's payment page. We never store your card details.",
    loading: 'Loading…',
    paidOk: "Payment received! You're now a member.",
    paidOkDetail: 'Stripe will email you the receipt.',
    paidCancelled: "Payment cancelled. You haven't been charged.",
    errors: {
      already_member: (date) => `You're already a member until ${date}.`,
      invalid_name: 'Enter your name (100 characters max).',
      invalid_email: 'Enter a valid email address.',
      settings: "We couldn't load the details. Reload the page.",
      generic: 'Something went wrong opening the payment. Try again in a few seconds.',
    },
    adminLink: 'Admin access',

    adminTitle: 'Fees dashboard',
    signOut: 'Sign out',
    viewSite: 'View public site',
    banner: (date, days) =>
      days === 1
        ? `All memberships end on ${date} (1 day left).`
        : `All memberships end on ${date} (${days} days left).`,
    kpiActive: 'Active members',
    kpiActiveHint: 'Paid this academic year',
    kpiNotRenewed: 'Not renewed yet',
    kpiNotRenewedHint: "Last year's members",
    kpiExpired: 'Expired',
    kpiExpiredHint: 'Older than last year',
    kpiRevenue: 'Revenue this year',
    kpiRevenueHint: 'Fees collected',
    membersTitle: 'Members',
    filterAll: 'All',
    colName: 'Name',
    colEmail: 'Email',
    colStatus: 'Status',
    colPaidAt: 'Last payment',
    colValidUntil: 'Valid until',
    colTotal: 'Total paid',
    status: { active: 'Active', not_renewed: 'Not renewed', expired: 'Expired' },
    noMembers: 'No members yet.',
    noMembersFilter: 'No members with this status.',
    updatedAt: (time) => `Updated at ${time} · refreshes every 5 s`,
    loadError: "Couldn't load the data. Retrying…",
    sessionError: 'Your session has expired. Sign out and sign in again.',
  },
};

export function initialLang() {
  const saved = localStorage.getItem('lang');
  if (LANGS.includes(saved)) return saved;
  return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'es';
}

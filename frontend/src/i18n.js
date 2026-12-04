// All visible text, one object per language. Add a key to both languages.
export const LANGS = ['es', 'en'];

export const text = {
  es: {
    locale: 'es-ES',
    brandFull: 'Spanish Entrepreneurship Association',
    loading: 'Cargando…',

    // Public page
    course: (label) => `Curso ${label}`,
    heroTitle: ['Hazte socio.', 'Paga menos en cada evento.'],
    heroLead:
      'Una cuota al año y entras a todos los eventos de SEA con precio de socio. Sin renovaciones automáticas, sin letra pequeña.',
    priceLine: (price, date) => `${price} el curso entero, válido hasta el ${date}.`,
    nameLabel: 'Nombre y apellidos',
    emailLabel: 'Correo electrónico',
    namePlaceholder: 'Ana García',
    emailPlaceholder: 'ana@ejemplo.com',
    joinButton: (price) => `Pagar ${price} y hacerme socio`,
    redirecting: 'Abriendo el pago',
    secureNote: 'Pagas con tarjeta en Stripe. Nosotros nunca vemos tu tarjeta.',
    facts: [
      ['Descuentos', 'Precio de socio en las entradas de todos los eventos.'],
      ['Un solo pago', 'Pagas una vez por curso. Nada se renueva solo.'],
      ['Recibo al momento', 'Stripe te lo envía por correo en cuanto pagas.'],
    ],
    card: {
      label: 'Socio',
      namePlaceholder: 'Tu nombre aquí',
      course: 'Curso',
      validUntil: 'Válido hasta',
      pending: 'Pendiente de pago',
      paid: 'Pagado',
    },
    paidOkTitle: 'Ya eres de SEA.',
    paidOk: 'Pago recibido. Stripe te ha enviado el recibo por correo. Nos vemos en el próximo evento.',
    paidCancelled: 'Has cancelado el pago. No se te ha cobrado nada.',
    errors: {
      already_member: (date) => `Este correo ya es socio hasta el ${date}. No hace falta pagar otra vez.`,
      invalid_name: 'Escribe tu nombre (máximo 100 caracteres).',
      invalid_email: 'Revisa el correo electrónico, parece que falta algo.',
      settings: 'No hemos podido cargar la información. Recarga la página.',
      generic: 'No hemos podido abrir el pago. Inténtalo de nuevo en unos segundos.',
    },
    adminLink: 'Acceso para la junta',

    // Admin
    adminTitle: 'Panel de cuotas',
    loginTitle: 'Panel de cuotas',
    loginLead: 'Acceso solo para la junta de SEA. Las cuentas las crea el equipo técnico.',
    signOut: 'Cerrar sesión',
    viewSite: 'Web pública',
    live: 'En directo',
    yearProgress: (date, days) =>
      days === 1
        ? `Queda 1 día · todas las cuotas vencen el ${date}`
        : `Quedan ${days} días · todas las cuotas vencen el ${date}`,
    kpiActive: 'Socios activos',
    kpiActiveHint: 'Han pagado este curso',
    kpiNotRenewed: 'Sin renovar',
    kpiNotRenewedHint: 'Eran socios el curso pasado',
    kpiExpired: 'Caducados',
    kpiExpiredHint: 'Hace más de un curso',
    kpiRevenue: 'Ingresos del curso',
    kpiRevenueHint: 'Cuotas cobradas',
    membersTitle: 'Socios',
    filterAll: 'Todos',
    colMember: 'Socio',
    colStatus: 'Estado',
    colPaidAt: 'Último pago',
    colValidUntil: 'Válido hasta',
    colTotal: 'Total',
    status: { active: 'Activo', not_renewed: 'Sin renovar', expired: 'Caducado' },
    noMembers: 'Todavía no hay socios. El primero que pague aparecerá aquí al momento.',
    noMembersFilter: 'Nadie con este estado.',
    newMember: (name) => `Nuevo socio: ${name}`,
    loadError: 'No se han podido cargar los datos. Reintentando…',
    sessionError: 'Tu sesión ha caducado. Cierra sesión y vuelve a entrar.',
  },

  en: {
    locale: 'en-GB',
    brandFull: 'Spanish Entrepreneurship Association',
    loading: 'Loading…',

    course: (label) => `Academic year ${label}`,
    heroTitle: ['Become a member.', 'Pay less at every event.'],
    heroLead: 'One fee a year gets you member prices at every SEA event. No automatic renewals, no small print.',
    priceLine: (price, date) => `${price} for the whole year, valid until ${date}.`,
    nameLabel: 'Full name',
    emailLabel: 'Email',
    namePlaceholder: 'Ana García',
    emailPlaceholder: 'ana@example.com',
    joinButton: (price) => `Pay ${price} and join`,
    redirecting: 'Opening payment',
    secureNote: 'You pay by card on Stripe. We never see your card.',
    facts: [
      ['Discounts', 'Member prices on tickets for every event.'],
      ['One payment', 'Pay once per academic year. Nothing renews by itself.'],
      ['Instant receipt', 'Stripe emails it to you as soon as you pay.'],
    ],
    card: {
      label: 'Member',
      namePlaceholder: 'Your name here',
      course: 'Year',
      validUntil: 'Valid until',
      pending: 'Payment pending',
      paid: 'Paid',
    },
    paidOkTitle: "You're in.",
    paidOk: 'Payment received. Stripe has emailed you the receipt. See you at the next event.',
    paidCancelled: "You cancelled the payment. You haven't been charged.",
    errors: {
      already_member: (date) => `This email is already a member until ${date}. No need to pay again.`,
      invalid_name: 'Enter your name (100 characters max).',
      invalid_email: 'Check the email address, something seems to be missing.',
      settings: "We couldn't load the details. Reload the page.",
      generic: "We couldn't open the payment. Try again in a few seconds.",
    },
    adminLink: 'Board access',

    adminTitle: 'Fees dashboard',
    loginTitle: 'Fees dashboard',
    loginLead: 'For the SEA board only. Accounts are created by the tech team.',
    signOut: 'Sign out',
    viewSite: 'Public site',
    live: 'Live',
    yearProgress: (date, days) =>
      days === 1 ? `1 day left · all memberships end on ${date}` : `${days} days left · all memberships end on ${date}`,
    kpiActive: 'Active members',
    kpiActiveHint: 'Paid this academic year',
    kpiNotRenewed: 'Not renewed yet',
    kpiNotRenewedHint: 'Members last year',
    kpiExpired: 'Expired',
    kpiExpiredHint: 'Older than last year',
    kpiRevenue: 'Revenue this year',
    kpiRevenueHint: 'Fees collected',
    membersTitle: 'Members',
    filterAll: 'All',
    colMember: 'Member',
    colStatus: 'Status',
    colPaidAt: 'Last payment',
    colValidUntil: 'Valid until',
    colTotal: 'Total',
    status: { active: 'Active', not_renewed: 'Not renewed', expired: 'Expired' },
    noMembers: 'No members yet. The first one to pay will show up here instantly.',
    noMembersFilter: 'Nobody with this status.',
    newMember: (name) => `New member: ${name}`,
    loadError: "Couldn't load the data. Retrying…",
    sessionError: 'Your session has expired. Sign out and sign in again.',
  },
};

export function initialLang() {
  const saved = localStorage.getItem('lang');
  if (LANGS.includes(saved)) return saved;
  return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'es';
}

// "2026/27" for a membership valid until 31 Aug 2027.
export function courseLabel(validUntilIso) {
  const end = new Date(validUntilIso).getUTCFullYear();
  return `${end - 1}/${String(end % 100).padStart(2, '0')}`;
}

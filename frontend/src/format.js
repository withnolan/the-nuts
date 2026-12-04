// Amounts arrive in cents. Dates are shown in UTC: the backend stores the
// academic-year end as 23:59:59 UTC, which in Spain is already the next day.
export const money = (cents, currency, locale) =>
  new Intl.NumberFormat(locale, { style: 'currency', currency: (currency || 'eur').toUpperCase() }).format(
    (cents || 0) / 100,
  );

// "30 €" when the amount is whole, "7,50 €" otherwise: for big, display-size prices.
export const moneyShort = (cents, currency, locale) =>
  new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: (currency || 'eur').toUpperCase(),
    minimumFractionDigits: (cents || 0) % 100 === 0 ? 0 : 2,
  }).format((cents || 0) / 100);

export const date = (iso, locale) =>
  iso
    ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
        new Date(iso),
      )
    : '—';

export const shortDate = (iso, locale) =>
  iso
    ? new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(
        new Date(iso),
      )
    : '—';

export const time = (d, locale) =>
  new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d);

// 31.08.2027, for the member card.
export const dotDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
};

const MADRID = 'Europe/Madrid';
const part = (iso, locale, opts) =>
  new Intl.DateTimeFormat(locale, { timeZone: MADRID, ...opts }).format(new Date(iso));

// { day: '17', month: 'dic', when: 'jue · 18:30' } for an event date.
export const eventDate = (iso, locale) => ({
  day: part(iso, locale, { day: 'numeric' }),
  month: part(iso, locale, { month: 'short' }).replace('.', ''),
  when: `${part(iso, locale, { weekday: 'short' }).replace('.', '')} · ${part(iso, locale, { hour: '2-digit', minute: '2-digit' })}`,
  full: part(iso, locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }),
});

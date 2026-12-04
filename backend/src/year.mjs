// Academic-year logic. All memberships end on the same day (default 31 August, UTC).

// End of the academic year that contains `now`: the next YEAR_END on or after today.
export function currentYearEnd(now = new Date(), monthDay = '08-31') {
  const [m, d] = monthDay.split('-').map(Number);
  const end = (y) => new Date(Date.UTC(y, m - 1, d, 23, 59, 59));
  const thisYear = end(now.getUTCFullYear());
  return now <= thisYear ? thisYear : end(now.getUTCFullYear() + 1);
}

export function previousYearEnd(now = new Date(), monthDay = '08-31') {
  const cur = currentYearEnd(now, monthDay);
  return new Date(Date.UTC(cur.getUTCFullYear() - 1, cur.getUTCMonth(), cur.getUTCDate(), 23, 59, 59));
}

// active | not_renewed | expired, from the member's validUntil (ISO string).
export function memberStatus(validUntil, now = new Date(), monthDay = '08-31') {
  const v = new Date(validUntil);
  if (v >= currentYearEnd(now, monthDay)) return 'active';
  if (v >= previousYearEnd(now, monthDay)) return 'not_renewed';
  return 'expired';
}

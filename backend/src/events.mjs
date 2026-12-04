// shortcut: sample events live in code, not a table; move them to DynamoDB when the board needs to edit them.
export const EVENTS = [
  {
    id: 'networking-navidad',
    title: { es: 'Networking de Navidad', en: 'Christmas networking' },
    date: '2026-12-17T18:30:00+01:00',
    place: 'UC3M, Getafe',
    priceCents: 1000,
    memberPriceCents: 500,
  },
  {
    id: 'pitch-night',
    title: { es: 'Pitch Night: startups universitarias', en: 'Pitch Night: student startups' },
    date: '2027-01-21T19:00:00+01:00',
    place: 'UC3M, Leganés',
    priceCents: 800,
    memberPriceCents: 400,
  },
  {
    id: 'taller-mvp',
    title: { es: 'Taller: de la idea al MVP', en: 'Workshop: from idea to MVP' },
    date: '2027-02-11T17:00:00+01:00',
    place: 'UC3M, Puerta de Toledo',
    priceCents: 1500,
    memberPriceCents: 800,
  },
];

// Tickets are sold only for events that haven't started yet.
export const openEvent = (id, now = new Date()) => EVENTS.find((e) => e.id === id && new Date(e.date) > now);

export const upcomingEvents = (now = new Date()) => EVENTS.filter((e) => new Date(e.date) > now);

// Active members pay the member price; everyone else pays the full price.
export const ticketPrice = (event, isActiveMember) => (isActiveMember ? event.memberPriceCents : event.priceCents);

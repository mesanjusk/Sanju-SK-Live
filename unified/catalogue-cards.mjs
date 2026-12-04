export function calendarCard(calendar) {
  return {
    key: calendar.type + calendar.format,
    source: 'calendar',
    title: (calendar.type === 'table' ? 'Table' : 'Wall') + ' calendar',
    subtitle: calendar.format + '-page front & back',
    price: calendar.packages[0]?.price,
    href: '/calendar?type=' + calendar.type + '&format=' + calendar.format,
  };
}

export function invitationCard(theme) {
  return {
    key: theme.id,
    source: 'invitation',
    title: theme.name,
    subtitle: ['Digital invitation', theme.category].filter(Boolean).join(' · '),
    keywords: theme.category,
    image: theme.image,
    href: '/invitations/design/' + encodeURIComponent(theme.id),
  };
}

self.addEventListener('push', event => {
  let message = {};
  try { message = event.data?.json() ?? {}; } catch { /* Show a generic reminder if the payload is unreadable. */ }
  event.waitUntil(self.registration.showNotification('NutriTrack Reminder', {
    body: typeof message.body === 'string' ? message.body : 'You have a reminder.',
    tag: typeof message.tag === 'string' ? message.tag : undefined,
    icon: '/favicon.svg',
  }));
});

self.addEventListener('notificationclick', event => {
  const root = new URL('/', self.location.origin);
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).origin === root.origin);
    if (existing) await existing.focus();
    else await self.clients.openWindow(root.href);
  })());
});

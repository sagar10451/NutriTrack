import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import webPush from 'npm:web-push@3.6.7';
import { timingSafeEqual } from 'node:crypto';
import { getDueReminders } from './schedule.ts';

const encoder = new TextEncoder();

function isAuthorized(request: Request, secret: string): boolean {
  const supplied = encoder.encode(request.headers.get('Authorization') ?? '');
  const expected = encoder.encode(`Bearer ${secret}`);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function isPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    const host = url.hostname;
    return host.endsWith('.push.apple.com') || host === 'fcm.googleapis.com'
      || host === 'updates.push.services.mozilla.com' || host.endsWith('.notify.windows.com');
  } catch {
    return false;
  }
}

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const secret = Deno.env.get('WEB_PUSH_CRON_SECRET');
  if (!secret || !isAuthorized(request, secret)) return new Response(null, { status: 401 });

  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const publicKey = Deno.env.get('WEB_PUSH_PUBLIC_KEY');
  const privateKey = Deno.env.get('WEB_PUSH_PRIVATE_KEY');
  const subject = Deno.env.get('WEB_PUSH_SUBJECT');
  if (!url || !serviceRoleKey || !publicKey || !privateKey || !subject) {
    return new Response('Web Push is missing server configuration.', { status: 503 });
  }

  const db = createClient(url, serviceRoleKey, { auth: { persistSession: false } });
  const minute = Math.floor(Date.now() / 60_000) * 60_000;
  let sent = 0;
  let failed = 0;
  let lastId: string | undefined;

  for (;;) {
    const query = db.from('web_push_targets').select('*').order('id').limit(100);
    const { data: targets, error } = await (lastId ? query.gt('id', lastId) : query);
    if (error) return new Response('Could not read Web Push schedules.', { status: 500 });
    if (!targets.length) break;

    for (const target of targets) {
      if (!isPushEndpoint(target.endpoint)) continue;
      for (const offset of [2, 1, 0]) {
        const instant = new Date(minute - offset * 60_000);
        if (Date.parse(target.created_at) > instant.getTime()) continue;

        let due: ReturnType<typeof getDueReminders>;
        try {
          due = getDueReminders(instant, target.time_zone, target.reminders, target.important_dates);
        } catch {
          // An invalid time zone on one device must not block other reminders.
          break;
        }
        if (!due.labels.length) continue;

        const { data: claim, error: claimError } = await db.from('web_push_deliveries')
          .upsert({ subscription_id: target.id, local_minute: due.localMinute }, {
            onConflict: 'subscription_id,local_minute',
            ignoreDuplicates: true,
          }).select('subscription_id').maybeSingle();
        if (claimError) { failed++; continue; }
        if (!claim) continue;

        try {
          const body = due.labels.join(' · ').slice(0, 240);
          const payload = JSON.stringify({ body, tag: `reminder-${due.localMinute}` });
          const push = webPush.generateRequestDetails({
            endpoint: target.endpoint,
            keys: { p256dh: target.p256dh, auth: target.auth },
          }, payload, { vapidDetails: { publicKey, privateKey, subject }, TTL: 300 });
          const response = await fetch(push.endpoint, {
            method: push.method,
            headers: push.headers,
            body: push.body,
            redirect: 'error',
            signal: AbortSignal.timeout(8_000),
          });
          await response.body?.cancel().catch(() => undefined);
          if (response.status === 404 || response.status === 410) {
            const { error: removeError } = await db.from('web_push_subscriptions').delete().eq('id', target.id);
            if (removeError) failed++;
            break;
          }
          if (!response.ok) throw new Error('Push provider rejected the notification.');
          sent++;
        } catch {
          failed++;
          await db.from('web_push_deliveries').delete().eq('subscription_id', target.id).eq('local_minute', due.localMinute);
        }
      }
    }
    lastId = targets[targets.length - 1].id;
  }

  if (failed) console.warn(`Web Push failed for ${failed} delivery attempts.`);
  return Response.json({ sent, failed });
});

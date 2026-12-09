// Supabase Edge Function "kompass": nimmt den Benachrichtigungsplan der App entgegen und sendet fällige Push-Nachrichten.
// Deploy: Supabase Dashboard > Edge Functions > "kompass" > Verify JWT AUS (der Zugriff wird über KOMPASS_TOKEN geschützt).
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, KOMPASS_TOKEN, optional VAPID_SUBJECT.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, authorization, apikey',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'https://simibuild.github.io/kompass-app/',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);

async function getSubscription() {
  const { data } = await sb.from('kompass_subscription').select('subscription').eq('id', 1).maybeSingle();
  return data?.subscription ?? null;
}

async function push(subscription: unknown, body: string) {
  try {
    await webpush.sendNotification(subscription as never, JSON.stringify({ title: 'Kompass', body }), { TTL: 3600, urgency: 'high' });
    return { ok: true };
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) await sb.from('kompass_subscription').delete().eq('id', 1);
    return { ok: false, status, error: String((e as Error).message ?? e) };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST erwartet' }, 405);

  let msg: { action?: string; token?: string; subscription?: unknown; items?: { fire_at: string; body: string }[] };
  try {
    msg = JSON.parse(await req.text());
  } catch {
    return json({ error: 'Ungültige Anfrage' }, 400);
  }
  if (!msg.token || msg.token !== Deno.env.get('KOMPASS_TOKEN')) return json({ error: 'Token falsch' }, 401);

  if (msg.action === 'sync') {
    if (!msg.subscription) return json({ error: 'Abo fehlt' }, 400);
    const items = (msg.items ?? []).slice(0, 400).filter((i) => i?.fire_at && typeof i.body === 'string');
    await sb.from('kompass_subscription').upsert({ id: 1, subscription: msg.subscription, updated_at: new Date().toISOString() });
    await sb.from('kompass_queue').delete().eq('sent', false);
    if (items.length) await sb.from('kompass_queue').insert(items.map((i) => ({ fire_at: i.fire_at, body: i.body.slice(0, 200) })));
    // Erledigte Einträge nach 3 Tagen aufräumen.
    await sb.from('kompass_queue').delete().eq('sent', true).lt('fire_at', new Date(Date.now() - 3 * 864e5).toISOString());
    return json({ ok: true, queued: items.length });
  }

  if (msg.action === 'test') {
    const sub = await getSubscription();
    if (!sub) return json({ error: 'Noch kein Gerät eingerichtet' }, 400);
    const r = await push(sub, 'Testnachricht. Das funktioniert.');
    return json(r, r.ok ? 200 : 502);
  }

  if (msg.action === 'tick') {
    const sub = await getSubscription();
    const now = new Date();
    const { data: due } = await sb
      .from('kompass_queue')
      .select('id, fire_at, body')
      .eq('sent', false)
      .lte('fire_at', now.toISOString())
      .order('fire_at');
    let sent = 0;
    for (const row of due ?? []) {
      const late = now.getTime() - new Date(row.fire_at).getTime() > 2 * 3600 * 1000; // zu alt: nicht mehr senden
      if (sub && !late) {
        const r = await push(sub, row.body);
        if (r.ok) sent++;
      }
      await sb.from('kompass_queue').update({ sent: true }).eq('id', row.id);
    }
    return json({ ok: true, sent });
  }

  return json({ error: 'Unbekannte Aktion' }, 400);
});

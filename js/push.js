import { addDays, atTime, dateKey } from './util.js';
import { get, update } from './state.js';

// Öffentlicher VAPID-Schlüssel (der private liegt nur auf dem Server).
export const VAPID_PUBLIC_KEY = 'BA0nAacea_hboeh_WsleLf0SORODNNnYbdLaN-xuERddD-kCYIRhLh_6zEGF7DtFREeKlqvIZfrKZfC616McHkE';
const DAYS_AHEAD = 14;

const b64ToUint8 = (s) => {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

// Der Index hängt nur vom Tag ab: stabil beim Neuplanen, und an zwei Tagen hintereinander nie derselbe Text.
function pick(pool, dayNumber, offset) {
  const clean = pool.map((p) => p.trim()).filter(Boolean);
  return clean.length ? clean[(dayNumber + offset) % clean.length] : 'Kurzer Check-in.';
}

/** Baut die Liste der nächsten 14 Tage. Maximal 3 pro Tag, am Risikotag eine zusätzliche. */
export function buildSchedule(st = get(), now = new Date()) {
  const s = st.settings;
  const today = dateKey(now);
  const items = [];
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const day = addDays(now, i);
    const key = dateKey(day);
    const dn = Math.floor(day.getTime() / 86400000);
    const isToday = key === today;
    const sunday = day.getDay() === 0;

    if (!(isToday && st.morning[key])) items.push({ at: atTime(day, s.morningTime), body: pick(s.morningPool, dn, 0) });
    if (sunday) items.push({ at: atTime(day, s.weeklyTime), body: pick(s.weeklyPool, dn, 0) });
    else items.push({ at: atTime(day, s.planTime), body: pick(s.planPool, dn, 1) });
    if (!(isToday && st.evening[key])) items.push({ at: atTime(day, s.eveningTime), body: pick(s.eveningPool, dn, 2) });
    if (isToday && st.morning[key]?.risk) items.push({ at: atTime(day, s.riskTime), body: pick(s.riskPool, dn, 3) });
  }
  items.push(...trackerItems(s.tracker, now));
  if (st.urgeTimer && st.urgeTimer.endAt > Date.now() + 5000)
    items.push({ at: new Date(st.urgeTimer.endAt), body: s.timerEndText });
  return items.filter((i) => i.at.getTime() > Date.now() + 5000).map((i) => ({ fire_at: i.at.toISOString(), body: i.body }));
}

/** Zeitpunkte des Bewusstseins-Trackers für heute und die nächsten 2 Tage (wird bei jedem App-Start erneuert). */
export function trackerItems(t, now = new Date()) {
  if (!t || !t.enabled) return [];
  const step = Math.max(1, Math.round(Number(t.intervalMin) || 15));
  const texts = (t.texts || []).map((x) => x.trim()).filter(Boolean);
  const text = (i) => (texts.length ? texts[i % texts.length] : 'Woran denkst du gerade?');
  const out = [];
  for (let d = 0; d < 3; d++) {
    const day = addDays(now, d);
    const start = atTime(day, t.from);
    const end = atTime(day, t.to);
    let n = 0;
    for (let at = new Date(start); at <= end; at = new Date(at.getTime() + step * 60000)) {
      if (t.maxPerDay > 0 && n >= t.maxPerDay) break;
      n++;
      out.push({ at, body: text(out.length) });
    }
  }
  return out.slice(0, 250);
}

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const isStandalone = () => window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

async function post(action, extra) {
  const { url, token } = get().push;
  if (!url || !token) throw new Error('Server-Adresse oder Token fehlt (Einstellungen).');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' }, // vermeidet CORS-Preflight
    body: JSON.stringify({ action, token, ...extra }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Server antwortet mit ${res.status}`);
  return data;
}

export async function enablePush() {
  if (!pushSupported()) throw new Error('Dieser Browser unterstützt keine Push-Nachrichten.');
  if (/iPhone|iPad/.test(navigator.userAgent) && !isStandalone())
    throw new Error('Auf dem iPhone zuerst die Seite zum Home-Bildschirm hinzufügen und von dort öffnen.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Benachrichtigungen wurden nicht erlaubt.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(VAPID_PUBLIC_KEY) });
  await post('sync', { subscription: sub.toJSON(), items: buildSchedule() });
  update((s) => (s.push.enabled = true), { silent: true });
}

let timer = null;
/** Schickt den aktuellen Plan an den Server (leicht verzögert, damit mehrere Änderungen zusammenfallen). */
export function syncSoon() {
  if (!get().push.enabled) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (!sub) return;
      await post('sync', { subscription: sub.toJSON(), items: buildSchedule() });
    } catch (e) {
      console.warn('Sync fehlgeschlagen', e);
    }
  }, 1500);
}

export async function sendTest() {
  await post('test', {});
}

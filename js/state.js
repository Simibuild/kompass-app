import { dateKey, addDays, parseKey, daysBetween, startOfWeek } from './util.js';

export const FEELINGS = [
  'Stress',
  'Langeweile',
  'Müdigkeit',
  'Einsamkeit',
  'Frust',
  'Schlechte Stimmung',
  'Körperlicher Reiz',
  'Anderes',
];

// Startwerte. Alles davon ist in den Einstellungen änderbar.
export const DEFAULT_SETTINGS = {
  why:
    'Ich will frei sein und mir selbst wieder vertrauen können.\n' +
    'Ich will präsent sein für die Menschen, die mir wichtig sind.\n' +
    'Jeder Tag, an dem ich bewusst handle, macht mich stärker.',
  morningText: 'Steh jetzt auf. Erste 10 Minuten: Bad, kalt duschen, raus aus dem Zimmer.',
  urgeText: 'Der Drang ist eine Welle. Sie geht vorbei, wenn du nicht handelst.',
  relapseText: 'Ein Ausrutscher ist ein Ausrutscher, kein Neustart und kein Grund aufzugeben.',
  forgive: '',
  alternatives: ['Kalt duschen', 'Liegestütze', 'Rausgehen', 'Jemanden anrufen'],
  morningTime: '07:00',
  planTime: '17:30',
  eveningTime: '21:30',
  riskTime: '15:30',
  weeklyTime: '19:00', // Sonntag, ersetzt dort die Plan-Nachricht
  morningPool: [
    'Guten Morgen. Steh auf.',
    'Neuer Tag. Aufstehen, Bad, kalt duschen.',
    'Steh jetzt auf. Die ersten 10 Minuten entscheiden viel.',
    'Raus aus dem Bett. Dieser Moment zählt.',
    'Guten Morgen. Erst aufstehen, dann denken.',
  ],
  planPool: [
    'Was ist dein konkreter Plan für heute Abend?',
    'Der Abend kommt. Wo bist du, was machst du?',
    'Kurz innehalten: Wie sieht dein Abend aus?',
    'Plan für heute Abend: Was genau tust du, und mit wem?',
  ],
  eveningPool: [
    'Kurzer Check-in. Eine Minute.',
    'Zeit für deinen Tagesabschluss.',
    'Wie war dein Tag? Check-in öffnen.',
    'Bevor du schlafen gehst: kurz eintragen.',
  ],
  riskPool: [
    'Heute ist ein Risikotag. Check kurz bei dir ein.',
    'Wie geht es dir gerade wirklich?',
    'Halbzeit. Was brauchst du jetzt?',
  ],
  weeklyPool: ['Dein Wochengespräch wartet. Etwa 5 Minuten.', 'Zeit für den Wochenrückblick.'],
  timerEndText: 'Die Zeit ist um. Wie stark ist es jetzt?',
  // Bewusstseins-Tracker: regelmäßige Nachricht "Woran denkst du gerade?"
  tracker: { enabled: false, intervalMin: 15, from: '08:00', to: '20:00', maxPerDay: 0, texts: ['Woran denkst du gerade?'] },
};

const KEY = 'kompass.web.v1';

function fresh() {
  return {
    startDate: dateKey(),
    settings: structuredClone(DEFAULT_SETTINGS),
    morning: {}, // date -> {sleepHours, sleepQuality, mood, aroused, risk, ts}
    evening: {}, // date -> {relapse, urge, endured, stress, focus, energy, note, ts}
    relapses: {}, // date -> {time, place, feeling, tried, before, tomorrow, ts}
    urges: [], // {id, ts, feelings[], activity, endIntensity, endured}
    agent: { apiKey: '', model: 'claude-sonnet-5-5', messages: [], lastWeekly: null },
    push: { url: '', token: '', enabled: false },
    pin: null, // {salt, hash}
    urgeTimer: null, // {endAt, activity}
    setupDismissed: false,
  };
}

let state = fresh();
const listeners = new Set();

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const f = fresh();
      state = {
        ...f,
        ...p,
        settings: { ...f.settings, ...p.settings, tracker: { ...f.settings.tracker, ...(p.settings?.tracker || {}) } },
        agent: { ...f.agent, ...p.agent },
        push: { ...f.push, ...p.push },
      };
    }
  } catch (e) {
    console.warn('Laden fehlgeschlagen', e);
  }
  return state;
}

export const get = () => state;

export function update(fn, { silent = false } = {}) {
  fn(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Speichern fehlgeschlagen', e);
  }
  if (!silent) listeners.forEach((l) => l(state));
}

export const onChange = (fn) => listeners.add(fn);

export function exportJSON() {
  const copy = structuredClone(state);
  return JSON.stringify(copy, null, 2);
}

export function importJSON(text) {
  const p = JSON.parse(text);
  if (!p || typeof p !== 'object' || !p.settings) throw new Error('Keine gültige Sicherung.');
  const f = fresh();
  state = { ...f, ...p, settings: { ...f.settings, ...p.settings } };
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((l) => l(state));
}

/** Tage mit bestätigtem "kein Rückfall" in den letzten 30 Tagen (seit Start). */
export function cleanStats(st = state, today = dateKey()) {
  const first = dateKey(addDays(parseKey(today), -29));
  const from = daysBetween(st.startDate, first) > 0 ? first : st.startDate;
  let clean = 0;
  let total = 0;
  for (let d = parseKey(from); dateKey(d) <= today; d = addDays(d, 1)) {
    const k = dateKey(d);
    const ev = st.evening[k];
    if (k === today && !ev) continue;
    total++;
    if (ev && !ev.relapse && !st.relapses[k]) clean++;
  }
  return { clean, total };
}

export function urgesThisWeek(st = state) {
  const from = startOfWeek().getTime();
  return st.urges.filter((u) => u.endured && u.ts >= from).length;
}

// --- PIN ---
async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function setPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(8)).join('');
  const hash = await sha(salt + pin);
  update((s) => (s.pin = { salt, hash }));
}
export async function checkPin(pin) {
  const p = state.pin;
  if (!p) return true;
  return (await sha(p.salt + pin)) === p.hash;
}
export const clearPin = () => update((s) => (s.pin = null));

import { addDays, avg, dateKey, fmt1, parseKey, startOfWeek, weekdayIndex, WEEKDAYS, WEEKDAYS_LONG } from './util.js';

/** Alle Ereignisse (Rückfälle und ausgehaltene/erlebte Drangmomente) mit Datum und Uhrzeit. */
export function events(st) {
  const ev = [];
  for (const [date, r] of Object.entries(st.relapses)) {
    let hour = null;
    const m = r.time && /^(\d{1,2})[:.](\d{2})$/.exec(r.time);
    if (m) hour = +m[1];
    else if (r.ts) hour = new Date(r.ts).getHours();
    ev.push({ type: 'relapse', date, hour, weekday: weekdayIndex(parseKey(date)), feelings: r.feeling ? [r.feeling] : [] });
  }
  for (const u of st.urges) {
    const d = new Date(u.ts);
    ev.push({ type: 'urge', date: dateKey(d), hour: d.getHours(), weekday: weekdayIndex(d), feelings: u.feelings || [] });
  }
  return ev;
}

export function weekOverview(st, monday = startOfWeek()) {
  const rows = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i);
    const k = dateKey(d);
    rows.push({
      date: k,
      label: WEEKDAYS[i],
      future: k > dateKey(),
      morning: !!st.morning[k],
      evening: !!st.evening[k],
      relapse: !!st.relapses[k] || !!st.evening[k]?.relapse,
      urges: st.urges.filter((u) => u.endured && dateKey(new Date(u.ts)) === k).length,
    });
  }
  return rows;
}

export function riskTimes(st) {
  const ev = events(st);
  const byWeekday = Array(7).fill(0);
  const buckets = Array(8).fill(0); // je 3 Stunden
  for (const e of ev) {
    byWeekday[e.weekday]++;
    if (e.hour != null) buckets[Math.floor(e.hour / 3)]++;
  }
  return { total: ev.length, byWeekday, buckets };
}
export const BUCKET_LABELS = ['0–3', '3–6', '6–9', '9–12', '12–15', '15–18', '18–21', '21–24'];

export function triggers(st) {
  const counts = {};
  for (const e of events(st)) for (const f of e.feelings) counts[f] = (counts[f] || 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

/** Vergleich von Tagen mit Drang/Rückfall und ruhigen Tagen. */
export function correlations(st) {
  const hard = [];
  const calm = [];
  for (const [date, ev] of Object.entries(st.evening)) {
    const m = st.morning[date];
    const hadRelapse = ev.relapse || !!st.relapses[date];
    const hadUrge = ev.urge || st.urges.some((u) => dateKey(new Date(u.ts)) === date);
    const row = {
      sleepHours: m?.sleepHours,
      sleepQuality: m?.sleepQuality,
      mood: m?.mood,
      stress: ev.stress,
      focus: ev.focus,
      energy: ev.energy,
    };
    (hadRelapse || hadUrge ? hard : calm).push(row);
  }
  const keys = [
    ['sleepHours', 'Schlafdauer (Std.)'],
    ['sleepQuality', 'Schlafqualität'],
    ['mood', 'Stimmung morgens'],
    ['stress', 'Stress'],
  ];
  const table = keys.map(([k, label]) => ({
    key: k,
    label,
    hard: avg(hard.map((r) => r[k]).filter((v) => v != null)),
    calm: avg(calm.map((r) => r[k]).filter((v) => v != null)),
  }));
  return { hardN: hard.length, calmN: calm.length, table, enough: hard.length >= 3 && calm.length >= 3 };
}

/** Warnsignale. Bewusst einfach und nachvollziehbar, kein Ersatz für ein Gespräch mit einem Menschen. */
const HOPELESS = /hoffnungslos|sinnlos|keinen ausweg|gebe auf|will nicht mehr|aufgeben|nutzlos|wertlos|kein sinn|zu nichts/i;

export function warnings(st, today = new Date()) {
  const out = [];
  const t = dateKey(today);

  const moods = [];
  for (let i = 0; i < 14; i++) {
    const m = st.morning[dateKey(addDays(today, -i))];
    if (m) moods.push(m.mood);
  }
  if (moods.length >= 7 && avg(moods) <= 2.2) {
    out.push({ kind: 'mood', text: `Deine Stimmung lag in den letzten 14 Tagen im Schnitt bei ${fmt1(avg(moods))} von 5.` });
  }

  const countRel = (from, to) => {
    let n = 0;
    for (let i = from; i < to; i++) {
      const k = dateKey(addDays(today, -i));
      if (st.relapses[k] || st.evening[k]?.relapse) n++;
    }
    return n;
  };
  const last7 = countRel(0, 7);
  const prev7 = countRel(7, 14);
  if (last7 >= 3 && last7 > prev7) {
    out.push({ kind: 'relapse', text: `Rückfalltage nehmen zu: ${last7} in den letzten 7 Tagen, davor ${prev7}.` });
  }

  const hopeless = [];
  for (let i = 0; i < 14; i++) {
    const k = dateKey(addDays(today, -i));
    const note = st.evening[k]?.note || '';
    const rel = st.relapses[k];
    const txt = [note, rel?.before, rel?.tomorrow].filter(Boolean).join(' ');
    if (HOPELESS.test(txt)) hopeless.push(k);
  }
  if (hopeless.length) out.push({ kind: 'hope', text: 'In deinen Notizen tauchen Sätze auf, die nach Hoffnungslosigkeit klingen.' });
  return out;
}

export const CRISIS_WORDS = /suizid|umbringen|nicht mehr leben|mir das leben nehmen|sterben will|selbstmord/i;

/** Regelbasierter Wochenbericht: 3 Beobachtungen und 1 offene Frage. */
export function weeklyReport(st) {
  const monday = startOfWeek();
  const prevMonday = addDays(monday, -7);
  const week = weekOverview(st, monday);
  const prevWeek = weekOverview(st, prevMonday);
  const relNow = week.filter((r) => r.relapse).length;
  const relPrev = prevWeek.filter((r) => r.relapse).length;
  const urgesNow = week.reduce((a, r) => a + r.urges, 0);
  const rt = riskTimes(st);
  const trig = triggers(st);
  const cor = correlations(st);
  const obs = [];

  // 1. Entwicklung
  const checkins = week.filter((r) => !r.future).reduce((a, r) => a + (r.morning ? 1 : 0) + (r.evening ? 1 : 0), 0);
  const possible = week.filter((r) => !r.future).length * 2;
  if (possible === 0) obs.push('Die Woche hat gerade erst begonnen. Es gibt noch nichts auszuwerten.');
  else {
    const trend = relNow < relPrev ? 'weniger als' : relNow > relPrev ? 'mehr als' : 'genauso viele wie';
    obs.push(
      `Diese Woche: ${relNow} Rückfalltag${relNow === 1 ? '' : 'e'} (${trend} in der Vorwoche mit ${relPrev}), ` +
        `${urgesNow} Drangmoment${urgesNow === 1 ? '' : 'e'} ausgehalten, ${checkins} von ${possible} Check-ins gemacht.`,
    );
  }

  // 2. Risikozeit
  if (rt.total >= 4) {
    const wd = rt.byWeekday.indexOf(Math.max(...rt.byWeekday));
    const bk = rt.buckets.indexOf(Math.max(...rt.buckets));
    obs.push(`Deine Risikozeit: meist ${WEEKDAYS_LONG[wd]}, besonders zwischen ${BUCKET_LABELS_TEXT[bk]} Uhr (${rt.total} Ereignisse insgesamt).`);
  } else obs.push('Für Risikozeiten gibt es noch zu wenig Ereignisse (unter 4). Das ist an sich eine gute Nachricht, aber auch eine dünne Datenlage.');

  // 3. Auslöser, Schlaf/Stimmung oder Abarbeiten
  const abarbeiten = afterRelapseBoost(st);
  if (abarbeiten) obs.push(abarbeiten);
  else if (cor.enough) {
    const sleep = cor.table.find((t) => t.key === 'sleepQuality');
    const stress = cor.table.find((t) => t.key === 'stress');
    if (sleep.hard != null && sleep.calm != null && sleep.calm - sleep.hard >= 0.5)
      obs.push(`An schwierigen Tagen war deine Schlafqualität im Schnitt ${fmt1(sleep.hard)}, an ruhigen ${fmt1(sleep.calm)}.`);
    else if (stress.hard != null && stress.calm != null && stress.hard - stress.calm >= 0.5)
      obs.push(`An schwierigen Tagen lag dein Stress bei ${fmt1(stress.hard)}, an ruhigen bei ${fmt1(stress.calm)}.`);
    else obs.push('Schlaf, Stimmung und Stress zeigen bisher keinen deutlichen Unterschied zwischen schwierigen und ruhigen Tagen.');
  } else if (trig.length) {
    obs.push(`Häufigster Auslöser bisher: ${trig[0][0]} (${trig[0][1]} mal).`);
  } else obs.push('Zu Auslösern und Zusammenhängen fehlen noch Daten.');

  // Offene Frage
  let question = 'Was wäre in den nächsten sieben Tagen die eine Sache, die du anders machst als in dieser Woche?';
  if (trig.length && trig[0][1] >= 2)
    question = `${trig[0][0]} taucht bei dir am häufigsten vor Drang oder Rückfall auf. Was genau passiert dann, und was tust du in dem Moment bisher damit?`;
  else if (rt.total >= 4)
    question = 'Was machst du üblicherweise in den zwei Stunden vor deiner Risikozeit, und was davon müsste anders sein?';
  return { observations: obs.slice(0, 3), question };
}

const BUCKET_LABELS_TEXT = ['0 und 3', '3 und 6', '6 und 9', '9 und 12', '12 und 15', '15 und 18', '18 und 21', '21 und 24'];

/** Hinweis, wenn nach Rückfalltagen Fokus oder Energie am Folgetag auffällig höher sind ("Abarbeiten"). */
function afterRelapseBoost(st) {
  const after = [];
  const other = [];
  for (const [date, ev] of Object.entries(st.evening)) {
    const prev = dateKey(addDays(parseKey(date), -1));
    const prevRel = st.relapses[prev] || st.evening[prev]?.relapse;
    const score = (ev.focus + ev.energy) / 2;
    (prevRel ? after : other).push(score);
  }
  if (after.length >= 3 && other.length >= 5 && avg(after) - avg(other) >= 0.7)
    return `Nach Rückfalltagen sind Fokus und Energie am Folgetag bei dir höher (${fmt1(avg(after))} gegen ${fmt1(avg(other))}). Das kann ein Zeichen sein, dass du Rückfälle mit Leistung abarbeitest.`;
  return null;
}

/** Kompakte Datenbasis für den Agenten. */
export function agentContext(st, days = 28) {
  const rows = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const k = dateKey(addDays(today, -i));
    const m = st.morning[k];
    const e = st.evening[k];
    const r = st.relapses[k];
    if (!m && !e && !r) continue;
    rows.push({
      datum: k,
      wochentag: WEEKDAYS[weekdayIndex(parseKey(k))],
      schlaf_std: m?.sleepHours,
      schlaf_qualitaet: m?.sleepQuality,
      stimmung: m?.mood,
      erregt_aufgewacht: m?.aroused,
      risikotag: m?.risk,
      rueckfall: r ? true : e ? e.relapse : undefined,
      rueckfall_details: r ? { uhrzeit: r.time, ort: r.place, gefuehl: r.feeling, versucht: r.tried, davor: r.before, morgen_aendern: r.tomorrow } : undefined,
      drang_abends: e?.urge,
      ausgehalten_wie: e?.endured,
      stress: e?.stress,
      fokus: e?.focus,
      energie: e?.energy,
      notiz: e?.note,
    });
  }
  const urges = st.urges
    .filter((u) => u.ts >= addDays(today, -days).getTime())
    .map((u) => ({
      zeit: new Date(u.ts).toLocaleString('de-DE'),
      gefuehle: u.feelings,
      aktivitaet: u.activity,
      staerke_danach: u.endIntensity,
    }));
  const report = weeklyReport(st);
  return {
    warum: st.settings.why,
    heute: dateKey(),
    tage: rows,
    drang_sos: urges,
    risikozeiten: riskTimes(st),
    ausloeser: triggers(st),
    warnsignale: warnings(st).map((w) => w.text),
    regelbasierter_wochenbericht: report,
  };
}

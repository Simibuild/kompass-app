import { h, dateKey, longDate, nowHHMM, atTime, parseTime, WEEKDAYS_LONG } from './util.js';
import { get, update, cleanStats, urgesThisWeek, FEELINGS, setPin, clearPin, exportJSON, importJSON } from './state.js';
import { card, h2, p, label, btn, chips, scale, yesNo, field, bars, topbar } from './ui.js';
import { weekOverview, riskTimes, BUCKET_LABELS, triggers, correlations, weeklyReport, warnings, CRISIS_WORDS } from './stats.js';
import { enablePush, sendTest, syncSoon, pushSupported, isStandalone } from './push.js';
import * as agent from './agent.js';

const warningCard = () => {
  const w = warnings(get());
  if (!w.length) return null;
  return h(
    'div',
    { class: 'card alert' },
    h2('Ein ehrlicher Hinweis'),
    w.map((x) => p(x.text)),
    p('Das ist ein guter Zeitpunkt, mit einem Arzt, Therapeuten oder einer Beratungsstelle zu sprechen. Diese App kann das nicht ersetzen.'),
    p('Telefonseelsorge: 0800 111 0 111 (kostenlos, rund um die Uhr). Im Notfall: 112.', 'soft'),
  );
};

// ---------------------------------------------------------------- Heute
export function today({ go }) {
  const st = get();
  const s = st.settings;
  const k = dateKey();
  const { clean, total } = cleanStats(st);
  const mDone = !!st.morning[k];
  const eDone = !!st.evening[k];
  const now = new Date();

  const open = [
    { label: 'Morgen-Check-in', time: s.morningTime, done: mDone, to: 'morning' },
    { label: 'Abend-Check-in', time: s.eveningTime, done: eDone, to: 'evening' },
  ].filter((x) => !x.done);
  const next = open[0];
  const nextText = next
    ? atTime(now, next.time) <= now
      ? `${next.label}: jetzt fällig`
      : `${next.label} um ${next.time}`
    : `Alles erledigt. Morgen früh um ${s.morningTime}.`;

  const whyBox = h('div', { class: 'card why' });
  const showWhy = () => {
    whyBox.replaceChildren(
      h2('Mein Warum'),
      h('p', { class: 'why-text', onclick: editWhy }, s.why || 'Tippe hier, um dein Warum zu schreiben.'),
      h('p', { class: 'soft small' }, 'Antippen zum Bearbeiten'),
    );
  };
  const editWhy = () => {
    const f = field('', { value: s.why, multiline: true, rows: 5 });
    whyBox.replaceChildren(
      h2('Mein Warum'),
      f,
      btn('Speichern', () => {
        update((x) => (x.settings.why = f.input.value.trim()));
        s.why = f.input.value.trim();
        showWhy();
      }),
      btn('Abbrechen', showWhy, 'ghost'),
    );
  };
  showWhy();

  const setupItems = [];
  if (!st.pin) setupItems.push(['PIN festlegen', () => go('settings')]);
  if (!st.push.enabled) setupItems.push(['Benachrichtigungen einrichten', () => go('settings')]);
  if (!st.agent.apiKey) setupItems.push(['API-Key für das Wochengespräch eintragen', () => go('settings')]);

  return h(
    'div',
    {},
    h('div', { class: 'date' }, longDate()),
    h('h1', {}, 'Heute'),
    whyBox,
    st.morning[k]?.risk
      ? h('div', { class: 'card warnbox' }, h2('Heute ist ein Risikotag'), p('Du bekommst am Nachmittag eine zusätzliche Erinnerung. Plane den Abend bewusst.', 'soft'))
      : null,
    warningCard(),
    card(
      h2('Status'),
      p(total === 0 ? 'Sauber: noch keine Daten. Der erste Abend-Check-in startet die Übersicht.' : `Sauber an ${clean} von den letzten ${total} Tagen`),
      p(`Drang ausgehalten: ${urgesThisWeek(st)} mal diese Woche`),
    ),
    card(h2('Nächster Check-in'), p(nextText, 'soft'), next ? btn('Jetzt machen', () => go(next.to), 'ghost') : null),
    trackerCard(st, go),
    btn('Ich spüre gerade einen Drang', () => go('urge'), 'urge big'),
    h('div', { class: 'row2' }, btn(mDone ? 'Morgen ✓' : 'Morgen', () => go('morning'), 'ghost'), btn(eDone ? 'Abend ✓' : 'Abend', () => go('evening'), 'ghost')),
    setupItems.length && !st.setupDismissed
      ? card(
          h2('Noch einzurichten'),
          setupItems.map(([t, fn]) => h('button', { class: 'link', type: 'button', onclick: fn }, `› ${t}`)),
          h('button', { class: 'link soft', type: 'button', onclick: () => update((x) => (x.setupDismissed = true)) }, 'Ausblenden'),
        )
      : null,
  );
}

function trackerCard(st, go) {
  const t = st.settings.tracker;
  return card(
    h2('Bewusstseins-Tracker'),
    p(t.enabled ? `An: alle ${t.intervalMin} Minuten von ${t.from} bis ${t.to} Uhr${t.maxPerDay > 0 ? `, höchstens ${t.maxPerDay} am Tag` : ''}.` : 'Aus. Wenn du ihn anschaltest, fragt dich dein Handy regelmäßig: Woran denkst du gerade?', 'soft'),
    btn(t.enabled ? 'Ausschalten' : 'Einschalten', () => {
      update((s) => (s.settings.tracker.enabled = !s.settings.tracker.enabled));
      syncSoon();
    }, 'ghost'),
    h('button', { class: 'link', type: 'button', onclick: () => go('settings') }, '› Takt und Zeiten ändern'),
  );
}

// ---------------------------------------------------------------- Morgen
export function morning({ go }) {
  const st = get();
  const k = dateKey();
  const ex = st.morning[k] || {};
  const d = { hours: ex.sleepHours ?? 7, quality: ex.sleepQuality, mood: ex.mood, aroused: ex.aroused };
  const root = h('div', {});

  const form = () => {
    const hoursLabel = h('div', { class: 'big-num' });
    const setHours = (v) => {
      d.hours = Math.max(0, Math.min(14, v));
      hoursLabel.textContent = `${String(d.hours).replace('.', ',')} Std.`;
    };
    setHours(d.hours);
    const save = btn('Speichern', () => {
      const risk = d.quality <= 2 || d.mood <= 2;
      update((s) => {
        s.morning[k] = { date: k, sleepHours: d.hours, sleepQuality: d.quality, mood: d.mood, aroused: d.aroused, risk, ts: Date.now() };
      });
      done(risk);
    });
    const check = () => (save.disabled = !(d.quality && d.mood && d.aroused !== undefined));
    check();
    root.replaceChildren(
      topbar('Morgen-Check-in', () => go('today')),
      label('Schlafdauer'),
      h('div', { class: 'stepper' }, btn('–', () => setHours(d.hours - 0.5), 'round'), hoursLabel, btn('+', () => setHours(d.hours + 0.5), 'round')),
      label('Schlafqualität (1 schlecht, 5 gut)'),
      scale(d.quality, (v) => ((d.quality = v), check())),
      label('Stimmung (1 schlecht, 5 gut)'),
      scale(d.mood, (v) => ((d.mood = v), check())),
      label('Bin ich erregt oder nach einem Traum aufgewacht?'),
      yesNo(d.aroused, (v) => ((d.aroused = v), check())),
      h('div', { class: 'gap' }),
      save,
    );
  };

  const done = (risk) => {
    root.replaceChildren(
      h('h1', {}, 'Guten Morgen'),
      h('div', { class: 'card soft-card' }, p(st.settings.morningText, 'lead')),
      risk ? h('div', { class: 'card warnbox' }, h2('Heute ist ein Risikotag'), p('Das ist keine Wertung, nur ein Hinweis. Du bekommst am Nachmittag eine zusätzliche Erinnerung.', 'soft')) : null,
      btn('Fertig', () => go('today')),
    );
    syncSoon();
  };

  form();
  return root;
}

// ---------------------------------------------------------------- Abend
export function evening({ go }) {
  const st = get();
  const k = dateKey();
  const ex = st.evening[k] || {};
  const rel = st.relapses[k] || {};
  const d = {
    relapse: ex.relapse,
    time: rel.time ?? nowHHMM(),
    place: rel.place ?? '',
    feeling: rel.feeling,
    tried: rel.tried ?? '',
    urge: ex.urge,
    endured: ex.endured ?? '',
    stress: ex.stress,
    focus: ex.focus,
    energy: ex.energy,
    note: ex.note ?? '',
  };
  const root = h('div', {});
  const branch = h('div', {});
  const save = btn('Speichern', () => {
    update((s) => {
      s.evening[k] = {
        date: k,
        relapse: d.relapse,
        urge: d.relapse ? undefined : d.urge,
        endured: !d.relapse && d.urge ? d.endured.trim() : undefined,
        stress: d.stress,
        focus: d.focus,
        energy: d.energy,
        note: d.note.trim() || undefined,
        ts: Date.now(),
      };
      if (d.relapse) s.relapses[k] = { ...(s.relapses[k] || { ts: Date.now() }), date: k, time: d.time.trim(), place: d.place.trim(), feeling: d.feeling, tried: d.tried.trim() };
    });
    syncSoon();
    if (d.relapse) go('relapse');
    else {
      root.replaceChildren(h('h1', {}, 'Danke'), card(p('Eingetragen. Gute Nacht.')), btn('Fertig', () => go('today')));
    }
  });
  const check = () => (save.disabled = !(d.relapse !== undefined && d.stress && d.focus && d.energy));

  const renderBranch = () => {
    if (d.relapse === true) {
      const tf = field('Uhrzeit', { value: d.time, oninput: (v) => (d.time = v), placeholder: '21:30' });
      branch.replaceChildren(
        card(
          h2('Was war los?'),
          tf,
          field('Ort', { value: d.place, oninput: (v) => (d.place = v), placeholder: 'z. B. Schlafzimmer' }),
          label('Gefühl davor'),
          chips(FEELINGS, d.feeling, (v) => (d.feeling = v)),
          h('div', { class: 'gap' }),
          field('Was habe ich versucht?', { value: d.tried, oninput: (v) => (d.tried = v), multiline: true }),
        ),
      );
    } else if (d.relapse === false) {
      const endField = field('Wie habe ich ihn ausgehalten?', { value: d.endured, oninput: (v) => (d.endured = v), multiline: true });
      const sub = h('div', {});
      const renderSub = () => sub.replaceChildren(d.urge === true ? endField : h('span'));
      renderSub();
      branch.replaceChildren(
        card(
          label('War ein starker Drang da?'),
          yesNo(d.urge, (v) => ((d.urge = v), renderSub())),
          sub,
        ),
      );
    } else branch.replaceChildren();
  };
  renderBranch();

  root.append(
    topbar('Abend-Check-in', () => go('today')),
    label('Gab es heute einen Rückfall?'),
    yesNo(d.relapse, (v) => ((d.relapse = v), renderBranch(), check())),
    branch,
    label('Stress (1 wenig, 5 viel)'),
    scale(d.stress, (v) => ((d.stress = v), check())),
    label('Fokus (1 niedrig, 5 hoch)'),
    scale(d.focus, (v) => ((d.focus = v), check())),
    label('Energie (1 niedrig, 5 hoch)'),
    scale(d.energy, (v) => ((d.energy = v), check())),
    h('div', { class: 'gap' }),
    field('Freitext (optional)', { value: d.note, oninput: (v) => (d.note = v), multiline: true, rows: 4 }),
    save,
  );
  check();
  return root;
}

// ---------------------------------------------------------------- Drang jetzt
export function urge({ go }) {
  const st = get();
  const s = st.settings;
  const MIN = 20;
  const root = h('div', { class: 'sos' });
  const d = { activity: undefined, feelings: [], intensity: undefined };
  let tick = null;
  let wake = null;

  const leave = (to) => {
    clearInterval(tick);
    wake?.release?.().catch(() => {});
    update((x) => (x.urgeTimer = null));
    syncSoon();
    go(to);
  };

  const intro = () => {
    root.replaceChildren(
      topbar('', () => leave('today')),
      h('p', { class: 'sos-line' }, s.urgeText),
      h('div', { class: 'sos-why' }, s.why),
      p('Wechsle jetzt den Raum. Steh auf.', 'lead'),
      label(`Was machst du in den nächsten ${MIN} Minuten?`),
      chips(s.alternatives, d.activity, (v) => (d.activity = v)),
      h('div', { class: 'gap' }),
      btn(`Timer ${MIN} Minuten starten`, startTimer),
    );
  };

  const startTimer = async () => {
    const endAt = Date.now() + MIN * 60 * 1000;
    update((x) => (x.urgeTimer = { endAt, activity: d.activity }));
    syncSoon();
    try {
      wake = await navigator.wakeLock?.request('screen');
    } catch {}
    runTimer(endAt);
  };

  const runTimer = (endAt) => {
    const clock = h('div', { class: 'clock' });
    const upd = () => {
      const rem = Math.max(0, Math.round((endAt - Date.now()) / 1000));
      clock.textContent = `${String(Math.floor(rem / 60)).padStart(2, '0')}:${String(rem % 60).padStart(2, '0')}`;
      if (rem === 0) {
        clearInterval(tick);
        navigator.vibrate?.([200, 100, 200]);
        after();
      }
    };
    root.replaceChildren(
      topbar('', () => leave('today')),
      h('p', { class: 'sos-line' }, s.urgeText),
      h('div', { class: 'sos-why' }, s.why),
      clock,
      d.activity ? p(`Jetzt: ${d.activity}`, 'lead') : null,
      label('Was fühlst du gerade?'),
      chips(FEELINGS, d.feelings, (v) => (d.feelings = v), true),
      h('div', { class: 'gap' }),
      btn('Der Drang ist weg', () => (clearInterval(tick), after()), 'ghost'),
      btn('Es ist passiert', () => leave('relapse'), 'ghost'),
    );
    upd();
    tick = setInterval(upd, 500);
  };

  const after = () => {
    update((x) => (x.urgeTimer = null), { silent: true });
    syncSoon();
    wake?.release?.().catch(() => {});
    const save = btn('Speichern', () => {
      update((x) => x.urges.push({ id: String(Date.now()), ts: Date.now(), feelings: d.feelings, activity: d.activity, endIntensity: d.intensity, endured: true }));
      root.replaceChildren(
        h('h1', {}, 'Ausgehalten'),
        h('div', { class: 'card dark-card' }, p('Das war ein Erfolg. Er ist gespeichert. Mach jetzt etwas Normales weiter.', 'lead')),
        btn('Zurück zu Heute', () => go('today')),
      );
    });
    save.disabled = true;
    root.replaceChildren(
      h('h1', {}, 'Und jetzt?'),
      label('Wie stark ist der Drang jetzt, 1 bis 10?'),
      scale(undefined, (v) => ((d.intensity = v), (save.disabled = false)), 10),
      h('div', { class: 'gap' }),
      save,
      btn('Es ist passiert', () => go('relapse'), 'ghost'),
    );
  };

  // Läuft ein Timer noch (z. B. nach Neuladen), dort weitermachen.
  if (st.urgeTimer && st.urgeTimer.endAt > Date.now()) {
    d.activity = st.urgeTimer.activity;
    runTimer(st.urgeTimer.endAt);
  } else intro();
  root.cleanup = () => clearInterval(tick);
  return root;
}

// ---------------------------------------------------------------- Rückfall-Modus
export function relapse({ go }) {
  const st = get();
  const k = dateKey();
  const ex = st.relapses[k] || {};
  const f = {
    before: field('Was war direkt davor los?', { value: ex.before ?? '', multiline: true, rows: 4 }),
    tomorrow: field('Was ändere ich morgen konkret?', { value: ex.tomorrow ?? '', multiline: true, rows: 4 }),
    forgive: field('', { value: st.settings.forgive, multiline: true, rows: 4, placeholder: 'Eigener Satz oder Vers zu Vergebung und Neuanfang' }),
  };
  return h(
    'div',
    {},
    topbar('Ein Ausrutscher', () => go('today')),
    h('div', { class: 'card soft-card' }, p(st.settings.relapseText, 'lead')),
    f.before,
    f.tomorrow,
    card(p('Nicht abarbeiten, nicht bestrafen. Heute normal weiter.', 'soft')),
    card(h2('Mein Zuspruch'), f.forgive),
    btn('Speichern', () => {
      update((s) => {
        s.relapses[k] = { ...(s.relapses[k] || { ts: Date.now(), date: k }), time: s.relapses[k]?.time ?? nowHHMM(), before: f.before.input.value.trim(), tomorrow: f.tomorrow.input.value.trim() };
        s.settings.forgive = f.forgive.input.value.trim();
      });
      go('today');
    }),
  );
}

// ---------------------------------------------------------------- Auswertung
export function review({ go }) {
  const st = get();
  const week = weekOverview(st);
  const rt = riskTimes(st);
  const trig = triggers(st);
  const cor = correlations(st);
  const rep = weeklyReport(st);
  const relDays = week.filter((r) => r.relapse).length;
  const urgeSum = week.reduce((a, r) => a + r.urges, 0);

  return h(
    'div',
    {},
    h('h1', {}, 'Auswertung'),
    warningCard(),
    card(
      h2('Diese Woche'),
      p(`${relDays} Rückfalltag${relDays === 1 ? '' : 'e'}, ${urgeSum} ausgehaltene Drangmomente`),
      h(
        'div',
        { class: 'weekrow' },
        week.map((r) =>
          h(
            'div',
            { class: 'wd' + (r.future ? ' future' : '') },
            h('div', { class: 'wd-l' }, r.label),
            h('div', { class: 'wd-dot ' + (r.future ? 'none' : r.relapse ? 'rel' : r.evening ? 'ok' : 'none') }),
            h('div', { class: 'wd-u' }, r.urges ? `+${r.urges}` : ''),
          ),
        ),
      ),
      h('p', { class: 'soft small' }, 'Grün: Abend bestätigt ohne Rückfall. Rot: Rückfall. Grau: offen. +n: ausgehaltene Drangmomente.'),
    ),
    card(
      h2('Risikozeiten'),
      rt.total < 3
        ? p('Noch zu wenig Ereignisse für ein Muster.', 'soft')
        : [
            label('Uhrzeit (Rückfälle und Drang)'),
            bars(rt.buckets.map((v, i) => ({ label: BUCKET_LABELS[i], value: v, hot: v === Math.max(...rt.buckets) && v > 0 }))),
            label('Wochentag'),
            bars(rt.byWeekday.map((v, i) => ({ label: WEEKDAYS_LONG[i].slice(0, 2), value: v, hot: v === Math.max(...rt.byWeekday) && v > 0 }))),
          ],
    ),
    card(
      h2('Schlaf, Stimmung, Stress'),
      !cor.enough
        ? p(`Noch zu wenig Daten für einen Vergleich (schwierige Tage: ${cor.hardN}, ruhige Tage: ${cor.calmN}, je mindestens 3 nötig).`, 'soft')
        : [
            p(`Vergleich von ${cor.hardN} schwierigen Tagen (Drang oder Rückfall) mit ${cor.calmN} ruhigen Tagen.`, 'soft'),
            h(
              'table',
              { class: 'tbl' },
              h('tr', {}, h('th', {}, ''), h('th', {}, 'Schwierig'), h('th', {}, 'Ruhig')),
              cor.table.map((t) => h('tr', {}, h('td', {}, t.label), h('td', {}, fmt(t.hard)), h('td', {}, fmt(t.calm)))),
            ),
          ],
    ),
    card(
      h2('Häufigste Auslöser'),
      trig.length ? bars(trig.slice(0, 6).map(([l, v]) => ({ label: l.replace('Schlechte Stimmung', 'Stimmung').replace('Körperlicher Reiz', 'Körper'), value: v })), {}) : p('Noch keine Auslöser erfasst.', 'soft'),
    ),
    card(
      h2('Wochenbericht'),
      rep.observations.map((o, i) => h('p', { class: 'obs' }, h('b', {}, `${i + 1}. `), o)),
      h('p', { class: 'question' }, h('b', {}, 'Offene Frage: '), rep.question),
      btn('Im Wochengespräch besprechen', () => go('agent'), 'ghost'),
    ),
  );
}
const fmt = (n) => (n == null ? '–' : (Math.round(n * 10) / 10).toString().replace('.', ','));

// ---------------------------------------------------------------- Wochengespräch (Agent)
export function agentView({ go, rerender }) {
  const st = get();
  const a = st.agent;
  const root = h('div', {});
  let busy = false;
  let error = '';
  let crisis = false;

  const bubble = (m) => h('div', { class: `bubble ${m.role}` }, m.content);

  const draw = () => {
    const input = h('textarea', { rows: 2, placeholder: 'Deine Antwort…' });
    const sendBtn = btn(busy ? '…' : 'Senden', async () => {
      const text = input.value.trim();
      if (!text || busy) return;
      if (CRISIS_WORDS.test(text)) crisis = true;
      await run(text);
    });
    const thisWeek = a.lastWeekly && new Date(a.lastWeekly) >= startOfThisWeek();
    root.replaceChildren(
      h('h1', {}, 'Wochengespräch'),
      !a.apiKey
        ? card(p('Für das Gespräch brauchst du einen Anthropic-API-Key. Trag ihn in den Einstellungen ein. Er bleibt nur auf diesem Gerät.'), btn('Zu den Einstellungen', () => go('settings')))
        : null,
      crisis
        ? h('div', { class: 'card alert' }, h2('Du musst das nicht allein tragen'), p('Wenn du daran denkst, dir etwas anzutun: Ruf jetzt jemanden an, der dir nahesteht, oder die Telefonseelsorge 0800 111 0 111 (kostenlos, rund um die Uhr). Im Notfall 112.'))
        : null,
      warningCard(),
      h('div', { class: 'chat' }, a.messages.filter((m) => !m.hidden).map(bubble), busy ? h('div', { class: 'bubble assistant typing' }, 'schreibt…') : null),
      error ? p(error, 'errtext') : null,
      a.apiKey && !a.messages.length
        ? btn('Wochengespräch starten', () => run('', true))
        : a.apiKey
          ? [
              input,
              h('div', { class: 'row2' }, sendBtn, !thisWeek ? btn('Neues Wochengespräch', () => run('', true), 'ghost') : btn('Gespräch leeren', clear, 'ghost')),
            ]
          : null,
      p('Der Agent ist ein Werkzeug zum Nachdenken und ersetzt keinen Menschen, keinen Arzt und keinen Therapeuten. Beim Senden gehen deine Daten der letzten 4 Wochen an Anthropic.', 'soft small'),
    );
    root.querySelector('.chat')?.lastElementChild?.scrollIntoView?.({ block: 'end' });
  };

  const clear = () => {
    if (confirm('Gespräch löschen? Deine Check-in-Daten bleiben erhalten.')) {
      update((s) => (s.agent.messages = []));
      draw();
    }
  };

  const run = async (text, weekly = false) => {
    busy = true;
    error = '';
    draw();
    try {
      await agent.send(text, { weekly });
    } catch (e) {
      error = `Das hat nicht geklappt: ${e.message}`;
    }
    busy = false;
    draw();
  };

  draw();
  return root;
}
function startOfThisWeek() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

// ---------------------------------------------------------------- Einstellungen
export function settings({ go, rerender }) {
  const st = get();
  const s = st.settings;
  const lines = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean);
  const F = {
    why: field('Warum (3 Sätze)', { value: s.why, multiline: true, rows: 5 }),
    morningText: field('Satz nach dem Morgen-Check-in', { value: s.morningText, multiline: true }),
    urgeText: field('Satz bei Drang', { value: s.urgeText, multiline: true }),
    relapseText: field('Satz nach Rückfall', { value: s.relapseText, multiline: true }),
    alternatives: field('Ersatzaktivitäten (eine pro Zeile)', { value: s.alternatives.join('\n'), multiline: true, rows: 5 }),
    morningTime: field('Aufstehen', { value: s.morningTime }),
    planTime: field('Früher Abend (Plan)', { value: s.planTime }),
    eveningTime: field('Spät abends (Check-in)', { value: s.eveningTime }),
    riskTime: field('Zusätzlich am Risikotag', { value: s.riskTime }),
    weeklyTime: field('Sonntags (Wochengespräch, ersetzt dort den Plan)', { value: s.weeklyTime }),
    morningPool: field('Aufstehen', { value: s.morningPool.join('\n'), multiline: true, rows: 5 }),
    planPool: field('Früher Abend', { value: s.planPool.join('\n'), multiline: true, rows: 5 }),
    eveningPool: field('Spät abends', { value: s.eveningPool.join('\n'), multiline: true, rows: 5 }),
    riskPool: field('Risikotag', { value: s.riskPool.join('\n'), multiline: true, rows: 4 }),
    weeklyPool: field('Sonntag', { value: s.weeklyPool.join('\n'), multiline: true, rows: 3 }),
    trInterval: field('Minutentakt', { value: String(s.tracker.intervalMin), type: 'number' }),
    trFrom: field('Von (Uhr)', { value: s.tracker.from }),
    trTo: field('Bis (Uhr)', { value: s.tracker.to }),
    trMax: field('Höchstens pro Tag (0 = bis zum Ende des Zeitfensters)', { value: String(s.tracker.maxPerDay), type: 'number' }),
    trText: field('Nachrichten (eine pro Zeile, wechseln sich ab)', { value: s.tracker.texts.join('\n'), multiline: true, rows: 3 }),
    pushUrl: field('Server-Adresse', { value: st.push.url, placeholder: 'https://…supabase.co/functions/v1/kompass' }),
    pushToken: field('Token', { value: st.push.token, type: 'password' }),
    apiKey: field('Anthropic-API-Key', { value: st.agent.apiKey, type: 'password', placeholder: 'sk-ant-…' }),
    model: field('Modell', { value: st.agent.model }),
  };
  const msg = h('p', { class: 'soft' });
  const say = (t, err = false) => {
    msg.textContent = t;
    msg.className = err ? 'errtext' : 'soft';
  };

  const save = () => {
    const ok = /^\d{1,2}[:.]\d{2}$/;
    const times = ['morningTime', 'planTime', 'eveningTime', 'riskTime', 'weeklyTime'];
    if (![...times.map((t) => F[t].input.value), F.trFrom.input.value, F.trTo.input.value].every((t) => ok.test(t.trim()))) return say('Uhrzeiten bitte als HH:MM eingeben, z. B. 07:00.', true);
    const interval = Math.round(Number(F.trInterval.input.value));
    if (!(interval >= 1 && interval <= 720)) return say('Der Minutentakt muss zwischen 1 und 720 liegen.', true);
    update((x) => {
      const v = (k) => F[k].input.value;
      Object.assign(x.settings, {
        why: v('why').trim(),
        morningText: v('morningText').trim(),
        urgeText: v('urgeText').trim(),
        relapseText: v('relapseText').trim(),
        alternatives: lines(v('alternatives')),
        morningPool: lines(v('morningPool')),
        planPool: lines(v('planPool')),
        eveningPool: lines(v('eveningPool')),
        riskPool: lines(v('riskPool')),
        weeklyPool: lines(v('weeklyPool')),
      });
      times.forEach((t) => (x.settings[t] = v(t).trim().replace('.', ':')));
      Object.assign(x.settings.tracker, {
        intervalMin: interval,
        from: v('trFrom').trim().replace('.', ':'),
        to: v('trTo').trim().replace('.', ':'),
        maxPerDay: Math.max(0, Math.round(Number(v('trMax')) || 0)),
        texts: lines(v('trText')),
      });
      x.push.url = v('pushUrl').trim();
      x.push.token = v('pushToken').trim();
      x.agent.apiKey = v('apiKey').trim();
      x.agent.model = v('model').trim() || 'claude-sonnet-5-5';
    });
    syncSoon();
    say('Gespeichert.');
  };

  const pinBox = h('div', {});
  const drawPin = () => {
    const f = field('Neuer PIN (mind. 4 Ziffern)', { type: 'password' });
    f.input.inputMode = 'numeric';
    pinBox.replaceChildren(
      p(get().pin ? 'PIN ist aktiv.' : 'Kein PIN gesetzt.', 'soft'),
      f,
      btn(get().pin ? 'PIN ändern' : 'PIN setzen', async () => {
        if (!/^\d{4,}$/.test(f.input.value)) return say('Der PIN braucht mindestens 4 Ziffern.', true);
        await setPin(f.input.value);
        say('PIN gesetzt.');
        drawPin();
      }, 'ghost'),
      get().pin ? btn('PIN entfernen', () => (clearPin(), drawPin()), 'ghost') : null,
    );
  };
  drawPin();

  const pushBox = h(
    'div',
    {},
    p(st.push.enabled ? 'Push ist auf diesem Gerät eingerichtet.' : 'Push ist noch nicht eingerichtet.', 'soft'),
    !isStandalone() && /iPhone|iPad/.test(navigator.userAgent) ? p('Auf dem iPhone: In Safari „Teilen“, dann „Zum Home-Bildschirm“, und die App von dort öffnen. Erst dann kann Push eingerichtet werden.', 'warntext') : null,
    btn('Benachrichtigungen aktivieren', async () => {
      save();
      try {
        await enablePush();
        say('Aktiviert. Du kannst jetzt eine Testnachricht schicken.');
      } catch (e) {
        say(e.message, true);
      }
    }, 'ghost'),
    btn('Testnachricht senden', async () => {
      try {
        await sendTest();
        say('Testnachricht ist unterwegs.');
      } catch (e) {
        say(e.message, true);
      }
    }, 'ghost'),
  );

  const importInput = h('input', { type: 'file', accept: 'application/json', hidden: true });
  importInput.addEventListener('change', async () => {
    try {
      importJSON(await importInput.files[0].text());
      say('Sicherung geladen.');
      rerender();
    } catch (e) {
      say(e.message, true);
    }
  });

  return h(
    'div',
    {},
    h('h1', {}, 'Einstellungen'),
    card(h2('Sperre'), pinBox),
    card(h2('Meine Texte'), F.why, F.morningText, F.urgeText, F.relapseText, F.alternatives),
    card(h2('Uhrzeiten'), F.morningTime, F.planTime, F.eveningTime, F.riskTime, F.weeklyTime),
    card(
      h2('Texte der Benachrichtigungen'),
      p('Eine pro Zeile. Sie wechseln täglich. Halte sie neutral, sie stehen auf dem Sperrbildschirm und liegen auf dem Server.', 'soft'),
      F.morningPool,
      F.planPool,
      F.eveningPool,
      F.riskPool,
      F.weeklyPool,
    ),
    card(
      h2('Bewusstseins-Tracker'),
      p('Regelmäßige Nachricht, die dich zum Beobachten deiner Gedanken erinnert. Ein- und ausschalten kannst du ihn auf der Seite „Heute“. Er zählt nicht zu den 3 festen Nachrichten pro Tag.', 'soft'),
      F.trInterval,
      F.trFrom,
      F.trTo,
      F.trMax,
      F.trText,
    ),
    card(h2('Push-Server'), F.pushUrl, F.pushToken, pushBox),
    card(h2('Wochengespräch'), F.apiKey, F.model),
    msg,
    btn('Alles speichern', save),
    card(
      h2('Sicherung'),
      p('Deine Daten liegen nur auf diesem Gerät. Sichere sie regelmäßig, vor allem vor dem Löschen von Browserdaten.', 'soft'),
      btn('Sicherung herunterladen', () => {
        const a = h('a', { href: URL.createObjectURL(new Blob([exportJSON()], { type: 'application/json' })), download: `kompass-sicherung-${dateKey()}.json` });
        a.click();
      }, 'ghost'),
      btn('Sicherung laden', () => importInput.click(), 'ghost'),
      importInput,
    ),
  );
}

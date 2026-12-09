import { h } from './util.js';
import { load, get, onChange, checkPin } from './state.js';
import * as V from './views.js';
import { syncSoon } from './push.js';

load();

const root = document.getElementById('app');
const MAIN = { today: 'Heute', review: 'Auswertung', agent: 'Gespräch', settings: 'Einstellungen' };
const SCREENS = { today: V.today, morning: V.morning, evening: V.evening, urge: V.urge, relapse: V.relapse, review: V.review, agent: V.agentView, settings: V.settings };

let route = 'today';
let current = null;
let locked = !!get().pin;
let hiddenAt = 0;
const RELOCK_MS = 30_000;

function go(r) {
  route = SCREENS[r] ? r : 'today';
  render();
  window.scrollTo(0, 0);
}

function render() {
  current?.cleanup?.();
  if (locked) return renderLock();
  const view = SCREENS[route]({ go, rerender: render });
  current = view;
  const nav = MAIN[route]
    ? h(
        'nav',
        { class: 'tabs' },
        Object.entries(MAIN).map(([k, t]) => h('button', { type: 'button', class: k === route ? 'on' : '', onclick: () => go(k) }, t)),
      )
    : null;
  document.body.classList.toggle('sos-mode', route === 'urge');
  root.replaceChildren(h('main', { class: 'page' }, view), nav);
}

function renderLock() {
  document.body.classList.remove('sos-mode');
  let entered = '';
  const dots = h('div', { class: 'pin-dots' });
  const msg = h('p', { class: 'soft' }, '');
  const draw = () => dots.replaceChildren(...Array.from({ length: Math.max(4, entered.length) }, (_, i) => h('span', { class: i < entered.length ? 'on' : '' })));
  const tryUnlock = async () => {
    if (await checkPin(entered)) {
      locked = false;
      render();
      syncSoon();
    } else {
      msg.textContent = 'Falscher PIN.';
      entered = '';
      draw();
    }
  };
  const key = (k) =>
    h(
      'button',
      {
        type: 'button',
        class: 'key',
        onclick: () => {
          if (k === '⌫') entered = entered.slice(0, -1);
          else if (k === 'OK') return tryUnlock();
          else entered += k;
          msg.textContent = '';
          draw();
        },
      },
      k,
    );
  draw();
  root.replaceChildren(
    h('div', { class: 'lock' }, h('h1', {}, 'Kompass'), dots, msg, h('div', { class: 'keys' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', 'OK'].map(key))),
  );
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (get().pin && hiddenAt && Date.now() - hiddenAt > RELOCK_MS) {
    locked = true;
    render();
  } else if (!document.hidden) syncSoon();
});

// Änderungen am Datenstand zeichnen die Hauptansicht neu, aber nicht mitten in Eingaben.
onChange(() => {
  if (route === 'today' && !locked) render();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW', e));
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.go && !locked) go(e.data.go);
  });
}

render();
syncSoon();

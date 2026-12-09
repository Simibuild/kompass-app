import { h } from './util.js';

export const card = (...kids) => h('div', { class: 'card' }, ...kids);
export const h2 = (t) => h('h2', {}, t);
export const p = (t, cls = '') => h('p', { class: cls }, t);
export const label = (t) => h('div', { class: 'label' }, t);

export function btn(text, onclick, kind = 'primary', extra = {}) {
  return h('button', { class: `btn ${kind}`, onclick, type: 'button', ...extra }, text);
}

/** Auswahl aus mehreren Optionen. multi: Array, sonst Einzelwert. */
export function chips(options, value, onChange, multi = false) {
  const wrap = h('div', { class: 'chips' });
  const sel = (o) => (multi ? value.includes(o) : value === o);
  const render = () => {
    wrap.replaceChildren(
      ...options.map((o) =>
        h(
          'button',
          {
            type: 'button',
            class: 'chip' + (sel(o) ? ' on' : ''),
            onclick: () => {
              if (multi) value = value.includes(o) ? value.filter((x) => x !== o) : [...value, o];
              else value = o;
              onChange(value);
              render();
            },
          },
          o,
        ),
      ),
    );
  };
  render();
  return wrap;
}

export function scale(value, onChange, max = 5) {
  const wrap = h('div', { class: 'scale' });
  const render = () =>
    wrap.replaceChildren(
      ...Array.from({ length: max }, (_, i) => i + 1).map((n) =>
        h(
          'button',
          {
            type: 'button',
            class: 'dot' + (value === n ? ' on' : ''),
            onclick: () => {
              value = n;
              onChange(n);
              render();
            },
          },
          String(n),
        ),
      ),
    );
  render();
  return wrap;
}

export const yesNo = (value, onChange) =>
  chips(['Ja', 'Nein'], value === true ? 'Ja' : value === false ? 'Nein' : undefined, (v) => onChange(v === 'Ja'));

export function field(labelText, { value = '', multiline = false, placeholder = '', type = 'text', oninput, rows = 3 } = {}) {
  const input = multiline
    ? h('textarea', { rows, placeholder }, value)
    : h('input', { type, placeholder, value });
  if (oninput) input.addEventListener('input', () => oninput(input.value));
  const box = h('label', { class: 'field' }, labelText ? h('span', { class: 'label' }, labelText) : null, input);
  box.input = input;
  return box;
}

export function bars(items, { max } = {}) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  return h(
    'div',
    { class: 'bars' },
    items.map((i) =>
      h(
        'div',
        { class: 'bar' },
        h('div', { class: 'bar-val' }, i.value ? String(i.value) : ''),
        h('div', { class: 'bar-col' }, h('div', { class: 'bar-fill' + (i.hot ? ' hot' : ''), style: `height:${(i.value / m) * 100}%` })),
        h('div', { class: 'bar-lab' }, i.label),
      ),
    ),
  );
}

export function topbar(title, onBack) {
  return h(
    'div',
    { class: 'topbar' },
    onBack ? h('button', { class: 'back', type: 'button', onclick: onBack }, '‹ Zurück') : h('span'),
    title ? h('h1', {}, title) : null,
  );
}

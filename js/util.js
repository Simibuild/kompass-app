// Kleine Helfer: DOM-Erzeugung und Datumsfunktionen.
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const pad = (n) => String(n).padStart(2, '0');

export const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseKey = (k) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d, n) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
};
export const daysBetween = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 86400000);
export const startOfWeek = (d = new Date()) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};
export function parseTime(t) {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(t).trim());
  if (!m) return { h: 7, m: 0 };
  return { h: Math.min(23, +m[1]), m: Math.min(59, +m[2]) };
}
export const atTime = (day, t) => {
  const { h, m } = parseTime(t);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0);
};
export const nowHHMM = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const longDate = (d = new Date()) =>
  d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
export const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const WEEKDAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const weekdayIndex = (d) => (d.getDay() + 6) % 7;
export const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
export const fmt1 = (n) => (n == null ? '–' : (Math.round(n * 10) / 10).toString().replace('.', ','));

// replaceChildren soll leere Einträge (null, false) ignorieren und Listen auflösen,
// statt "null" oder "[object ...]" als Text anzuzeigen.
const origReplace = Element.prototype.replaceChildren;
Element.prototype.replaceChildren = function (...kids) {
  const flat = kids.flat(Infinity).filter((k) => k != null && k !== false);
  return origReplace.apply(this, flat.map((k) => (k.nodeType ? k : document.createTextNode(String(k)))));
};

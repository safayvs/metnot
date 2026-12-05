// Tiny html`` template: escapes every interpolation unless it is itself html`` / raw().
const RAW = Symbol('raw');
export const raw = (s) => ({ [RAW]: s });
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const val = (v) => (v == null || v === false ? '' : Array.isArray(v) ? v.map(val).join('') : typeof v === 'object' && RAW in v ? v[RAW] : esc(v));
export const html = (s, ...v) => raw(s.reduce((o, x, i) => o + x + (i < v.length ? val(v[i]) : ''), ''));
export const pad = (n) => String(n).padStart(2, '0');
export const hhmmZ = (d) => `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}Z`;

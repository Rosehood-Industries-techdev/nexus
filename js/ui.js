// UI toolkit: escaped HTML templates, icons, dialogs, a form builder, toasts and small SVG charts.
import { numberProblem, readNumber } from './util.js';

/* ---------- Safe templates ---------- */
class Safe {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
export const raw = s => new Safe(String(s));
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const value = v => (v == null || v === false ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(value).join('') : esc(v));
/** In aria-checked and the like "false" must be written out: left empty, a screen reader does not know there is a state. */
const SAYS = /\saria-[a-z]+="$/;
/** Tagged template: interpolated values are escaped unless they are themselves html`` results. */
export const html = (strings, ...vals) => new Safe(strings.reduce((out, s, i) => out + s + (i >= vals.length ? '' : vals[i] === false && SAYS.test(s) ? 'false' : value(vals[i])), ''));

/* ---------- Icons (24px grid, stroke drawn) ---------- */
const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  heart: 'M12 20.5l-7.6-7.7a5 5 0 0 1 7.1-7.1l.5.6.5-.6a5 5 0 0 1 7.1 7.1z',
  spark: 'M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z',
  award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.2 13.9 7 22l5-3 5 3-1.2-8.1',
  note: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
  tick: 'M20 6 9 17l-5-5',
  check: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  flame: 'M12 22c4 0 7-2.7 7-7 0-4.5-4-7-4.5-11-2.5 1.5-4.5 4.5-4 8-1.5-.5-2.5-2-2.5-3.5C6 10 5 12.5 5 15c0 4.3 3 7 7 7z',
  dumbbell: 'M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11',
  body: 'M12 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM5 9.5l7 1.5 7-1.5M12 11v5M12 16l-3 6M12 16l3 6',
  meal: 'M4 3v8a3 3 0 0 0 3 3v7M7 3v6M10 3v8a3 3 0 0 1-3 3M17 21V3c-2 1-3 3.5-3 7s1 4 3 4',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3',
  bank: 'M3 21h18M12 3 3 8v2h18V8zM6 10v8M10 10v8M14 10v8M18 10v8M4 18h16',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2zM16 14.5h.01',
  zap: 'M13 2 4 14h7l-1 8 9-12h-7z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  plus: 'M12 5v14M5 12h14',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  x: 'M18 6 6 18M6 6l12 12',
  more: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  play: 'M6 4l14 8-14 8z',
  stop: 'M6 6h12v12H6z',
  pin: 'M12 17v5M9 3h6l-1 6 4 4H6l4-4z',
  down: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  up: 'M12 21V9M7 14l5-5 5 5M5 3h14',
  left: 'M15 18l-6-6 6-6',
  right: 'M9 18l6-6-6-6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z',
  fingerprint: 'M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4M14 13.12c0 2.38 0 6.38-1 8.88M17.29 21.02c.12-.6.43-2.3.5-3.02M2 12a10 10 0 0 1 18-6M2 16h.01M21.8 16c.2-2 .131-5.354 0-6M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2M8.65 22c.21-.66.45-1.32.57-2M9 6.8a6 6 0 0 1 9 5.2v2',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  mood1: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 9l2 1M16 9l-2 1M8.3 16.8c1.2-2.6 6.2-2.6 7.4 0',
  mood2: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9.8h.01M15 9.8h.01M8.8 16c1.6-1.3 4.8-1.3 6.4 0',
  mood3: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9.8h.01M15 9.8h.01M8.8 15.2h6.4',
  mood4: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9.8h.01M15 9.8h.01M8.6 14.2c1.6 1.8 5.2 1.8 6.8 0',
  mood5: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9.3h.01M15 9.3h.01M7.8 13.3h8.4c-.5 4.6-7.9 4.6-8.4 0z',
  mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5',
  drop: 'M12 3s6.5 6.6 6.5 11.2a6.5 6.5 0 0 1-13 0C5.5 9.6 12 3 12 3z',
  moon: 'M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z',
  cards: 'M8 7V4h13v13h-3M3 7h15v13H3z',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  camera: 'M3 8a2 2 0 0 1 2-2h2.5L9 4h6l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
};
export const icon = (name, cls = '') => raw(`<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name] || PATHS.spark}"/></svg>`);

/* ---------- Empty states ---------- */
export const empty = ({ iconName = 'spark', title, text, action }) => html`
  <div class="empty">
    <div class="empty-icon">${icon(iconName)}</div>
    <h3>${title}</h3>
    ${text ? html`<p>${text}</p>` : ''}
    ${action ? html`<button class="btn primary" data-action="${action.id}">${icon('plus')} ${action.label}</button>` : ''}
  </div>`;

/* ---------- Number fields ---------- */
// <input type="number"> silently drops the comma on many phones, so 12,5 became 125. Number fields are therefore text fields
// marked data-number: a comma and a point both work, and code that listens to "change" gets a plain number.
if (globalThis.document) {
  const typed = event => (event.target.matches?.('input[data-number]') ? event.target : null);
  document.addEventListener('input', event => {
    const el = typed(event);
    if (!el || !/[^\d.,\s\u00a0\u202f'’−–-]/.test(el.value)) return;
    const at = el.selectionStart;
    const clean = s => s.replace(/[^\d.,\s\u00a0\u202f'’−–-]/g, '');
    const caret = clean(el.value.slice(0, at)).length;
    el.value = clean(el.value);
    el.setSelectionRange(caret, caret);
  }, true);
  document.addEventListener('change', event => {
    const el = typed(event);
    if (!el) return;
    const plain = readNumber(el.value);
    if (plain !== null) el.value = plain;
    else if (!el.closest('dialog')) el.value = ''; // in a form the mistake stays, with a message on saving
  }, true);
}
/** Marks the number fields that cannot be saved as they are. */
function checkNumbers(form) {
  for (const el of form.querySelectorAll('input[data-number]')) {
    if (el.dataset.wrong) { el.setCustomValidity(''); delete el.dataset.wrong; }
    if (el.disabled) continue;
    const problem = numberProblem(el.value, { min: el.getAttribute('min'), max: el.getAttribute('max'), step: el.getAttribute('step') });
    if (!problem) continue;
    el.setCustomValidity(problem);
    el.dataset.wrong = '1';
    el.addEventListener('input', () => { if (el.dataset.wrong) { el.setCustomValidity(''); delete el.dataset.wrong; } }, { once: true });
  }
}

/* ---------- A double tap on a button that closes a form ---------- */
// The second tap would land on whatever was behind the form, such as the bottom bar, and open another page.
const SECOND_TAP = 400; // ms
const NEAR = 40; // pixels
let lastTap = null; // where the last tap was
let closedAt = -Infinity;
if (globalThis.document) {
  for (const type of ['mousedown', 'click']) document.addEventListener(type, event => {
    if (!event.detail) return; // a key press or a program, not a finger
    if (lastTap && performance.now() - closedAt < SECOND_TAP && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < NEAR) {
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (type === 'click') lastTap = { x: event.clientX, y: event.clientY };
  }, true);
}

/* ---------- Dialogs ---------- */
/** Everything filled in on a form, to see whether the user changed something. */
const filledIn = form => JSON.stringify([[...form.elements].filter(el => el.matches('input, textarea, select')).map(el => (/checkbox|radio/.test(el.type) ? el.checked : el.value)), form.querySelectorAll('.slip-list li').length]);
/**
 * Opens a modal <dialog>. `body` is html; the first form inside is submitted by the primary button.
 * onSubmit(form) may return false to keep the dialog open. Resolves when the dialog closes.
 */
export function openDialog({ title, body, submitLabel = 'Save', cancelLabel = 'Cancel', onSubmit, onDelete, deleteLabel = 'Delete', wide = false, onOpen }) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = `dialog${wide ? ' wide' : ''}`;
    dialog.innerHTML = String(html`
      <form method="dialog" class="dialog-form" novalidate>
        <header class="dialog-head">
          <h2>${title}</h2>
          <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
        </header>
        <div class="dialog-body">${body}</div>
        <footer class="dialog-foot">
          ${onDelete ? html`<button type="button" class="btn danger-text" data-delete>${icon('trash')} ${deleteLabel}</button>` : ''}
          <span class="spacer"></span>
          <button type="button" class="btn" data-close>${cancelLabel}</button>
          ${onSubmit ? html`<button type="submit" class="btn primary">${submitLabel}</button>` : ''}
        </footer>
      </form>`);
    document.body.append(dialog);
    const form = dialog.querySelector('form');
    const close = result => { closedAt = performance.now(); dialog.close(); dialog.remove(); resolve(result); };

    // Back, the cross and a tap beside the form are easily hit by accident, so they ask before typed text is lost. Cancel does not.
    let untouched = '';
    let asking = false;
    const leave = async () => {
      if (asking) return;
      if (!onSubmit || filledIn(form) === untouched) { close(null); return; }
      asking = true;
      const sure = await confirmDialog('What you filled in has not been saved.', { title: 'Close without saving?', confirmLabel: 'Close it', cancelLabel: 'Keep editing' });
      asking = false;
      if (sure && dialog.isConnected) close(null);
    };
    dialog.addEventListener('cancel', event => { if (event.target !== dialog) return; event.preventDefault(); leave(); });
    // A press that starts in a text field and slips outside is not a tap beside the form.
    let pressedOn = null;
    dialog.addEventListener('pointerdown', event => { pressedOn = event.target; });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) { if (pressedOn === dialog) leave(); return; }
      const button = event.target.closest('[data-close]');
      if (button) button.closest('.dialog-head') ? leave() : close(null);
    });
    dialog.querySelector('[data-delete]')?.addEventListener('click', async () => {
      if ((await onDelete()) !== false) close('deleted');
    });
    let saving = false;
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (saving) return; // a second tap while the first is still being saved
      checkNumbers(form);
      if (!form.checkValidity()) {
        form.querySelectorAll(':invalid').forEach(reveal);
        form.reportValidity();
        return;
      }
      saving = true;
      try { if ((await onSubmit?.(form)) !== false) close('saved'); } finally { saving = false; }
    });
    dialog.showModal();
    onOpen?.(dialog);
    setTimeout(() => { untouched = filledIn(form); }, 0); // the page may still fill in a few things right after opening
    (dialog.querySelector('[autofocus]') || dialog.querySelector('.dialog-body input, .dialog-body textarea, .dialog-body select'))?.focus();
  });
}

/** Opens the "More" section a field sits in, so its error message can be seen. */
const reveal = el => { const more = el.closest('details'); if (more) more.open = true; };

/* ---------- Form builder ---------- */
const optionList = options => (Array.isArray(options) ? options.map(o => (typeof o === 'object' ? o : { value: o, label: o })) : Object.entries(options).map(([v, l]) => ({ value: v, label: l })));

function field(f, values) {
  const v = values[f.name] ?? f.value ?? '';
  const id = `f-${f.name}`;
  const common = html`id="${id}" name="${f.name}" ${f.required ? raw('required') : ''} ${f.placeholder ? html`placeholder="${f.placeholder}"` : ''}`;
  let control;
  switch (f.type) {
    case 'textarea':
      control = html`<textarea ${common} rows="${f.rows || 4}">${v}</textarea>`;
      break;
    case 'select':
      control = html`<select ${common}>${optionList(f.options).map(o => html`<option value="${o.value}" ${String(o.value) === String(v) ? raw('selected') : ''}>${o.label}</option>`)}</select>`;
      break;
    case 'checkbox':
      return html`<label class="check-field ${f.half ? 'half' : ''}"><input type="checkbox" id="${id}" name="${f.name}" ${v ? raw('checked') : ''}> <span>${f.label}</span></label>`;
    default:
      control = html`<input ${f.type === 'number' ? raw('type="text" data-number') : html`type="${f.type || 'text'}"`} ${common} value="${v}" ${f.min != null ? html`min="${f.min}"` : ''} ${f.max != null ? html`max="${f.max}"` : ''} ${f.inputmode || f.type === 'number' ? html`inputmode="${f.inputmode || 'decimal'}"` : ''} ${f.step != null ? html`step="${f.step}"` : ''} ${f.list ? html`list="${f.list}"` : ''} autocomplete="off">`;
  }
  return html`<div class="field ${f.half ? 'half' : ''} ${f.type === 'number' ? 'number' : ''}">
    <label for="${id}">${f.label}${f.required || f.type === 'select' ? '' : html` <span class="optional">optional</span>`}</label>
    ${control}
    ${f.hint ? html`<small class="hint">${f.hint}</small>` : ''}
  </div>`;
}

/** Fields marked `more` are tucked into a "More options" section, which starts open if `openMore` is set. */
export const formFields = (fields, values = {}, { openMore = false } = {}) => {
  const grid = list => html`<div class="form-grid">${list.map(f => field(f, values))}</div>`;
  const main = fields.filter(f => !f.more);
  const more = fields.filter(f => f.more);
  return html`${main.length ? grid(main) : ''}${more.length ? html`<details class="more" ${openMore ? raw('open') : ''}><summary>${icon('right')} More options</summary>${grid(more)}</details>` : ''}`;
};

/** Reads a form built by formFields back into a typed object. */
export function readForm(form, fields) {
  const data = {};
  for (const f of fields) {
    const el = form.elements[f.name];
    if (!el) continue;
    if (f.type === 'checkbox') data[f.name] = el.checked;
    else if (f.type === 'number') data[f.name] = readNumber(el.value) ? Number(readNumber(el.value)) : null;
    else data[f.name] = el.value.trim();
  }
  return data;
}

/**
 * Shows `message` on a form field and keeps the dialog open: return its result from onSubmit.
 * The message clears on the next edit anywhere in the form, so fixing a related field works too.
 */
export function fieldError(form, name, message) {
  const el = form.elements[name];
  if (!el) return false;
  reveal(el);
  el.setCustomValidity(message);
  el.reportValidity();
  const clear = () => {
    el.setCustomValidity('');
    form.removeEventListener('input', clear);
    form.removeEventListener('change', clear);
  };
  form.addEventListener('input', clear);
  form.addEventListener('change', clear);
  return false;
}

/** One call for the common "edit these fields" dialog. */
export function openForm({ title, fields, values = {}, submitLabel, onSubmit, onDelete, deleteLabel, wide, openMore }) {
  return openDialog({ title, body: formFields(fields, values, { openMore }), submitLabel, wide, onDelete, deleteLabel, onSubmit: form => onSubmit(readForm(form, fields), form) });
}

export function confirmDialog(message, { title = 'Are you sure?', confirmLabel = 'Delete', cancelLabel, danger = true } = {}) {
  return new Promise(resolve => {
    openDialog({ title, body: html`<p class="confirm-text">${message}</p>`, submitLabel: confirmLabel, cancelLabel, onSubmit: () => { resolve(true); } })
      .then(result => { if (result !== 'saved') resolve(false); });
    const btn = document.querySelector('dialog.dialog:last-of-type button[type=submit]');
    if (btn && danger) btn.classList.add('danger');
  });
}

/* ---------- Toasts ---------- */
export function toast(message, { actionLabel, onAction, timeout = 5000 } = {}) {
  let host = document.getElementById('toasts');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toasts';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.append(host);
  }
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = String(html`<span>${message}</span>${actionLabel ? html`<button type="button" class="toast-action">${actionLabel}</button>` : ''}`);
  const dismiss = () => { el.classList.add('leaving'); setTimeout(() => el.remove(), 200); };
  el.querySelector('.toast-action')?.addEventListener('click', () => { onAction?.(); dismiss(); });
  host.append(el);
  setTimeout(dismiss, timeout);
}

/* ---------- Charts ---------- */
/** Progress bar. `tone` adds a colour class (good, warn, bad). */
export const bar = (percent, { tone = '', label } = {}) => html`
  <div class="bar ${tone}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(percent)}" ${label ? html`aria-label="${label}"` : ''}>
    <span style="width:${Math.max(0, Math.min(100, percent))}%"></span>
  </div>`;

/** Circular progress with text in the middle. */
export function ring(percent, { size = 120, stroke = 10, label = `${Math.round(percent)}%`, sub = '' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, percent));
  return html`<div class="ring" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" class="ring-track"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" class="ring-value" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p / 100)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>
    <div class="ring-label"><strong>${label}</strong>${sub ? html`<small>${sub}</small>` : ''}</div>
  </div>`;
}

/**
 * Vertical bar chart. series: [{ key, label, cls }]; rows: [{ label, [key]: number }].
 * Bars are grouped per row. Values are shown on hover via <title>.
 */
export function barChart(rows, series, { height = 180, format = v => v } = {}) {
  const max = Math.max(1, ...rows.flatMap(r => series.map(s => Number(r[s.key]) || 0)));
  return html`<div class="chart">
    <div class="chart-plot" style="height:${height}px">
      ${rows.map(r => html`<div class="chart-col">
        <div class="chart-bars">
          ${series.map(s => {
            const v = Number(r[s.key]) || 0;
            return html`<span class="chart-bar ${s.cls}" style="height:${(v / max) * 100}%" title="${s.label}: ${format(v)}"></span>`;
          })}
        </div>
        <span class="chart-x">${r.label}</span>
      </div>`)}
    </div>
    ${series.length > 1 ? html`<div class="chart-legend">${series.map(s => html`<span><i class="${s.cls}"></i>${s.label}</span>`)}</div>` : ''}
  </div>`;
}

/** Simple line chart for a single series of { label, value } points. */
export function lineChart(points, { height = 160, format = v => v, scale = false, dots = true } = {}) {
  if (points.length < 2) return html`<p class="muted small">Add at least two entries to see a trend.</p>`;
  const w = 600;
  const values = points.map(p => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 12;
  const xy = points.map((p, i) => [pad + (i / (points.length - 1)) * (w - pad * 2), pad + (max === min ? 0.5 : 1 - (p.value - min) / span) * (height - pad * 2)]);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return html`<div class="line-chart ${scale ? 'scaled' : ''}">
    ${scale ? html`<div class="line-scale" style="height:${height}px" aria-hidden="true"><span>${format(max)}</span>${max === min ? '' : html`<span>${format(min)}</span>`}</div>` : ''}
    <svg viewBox="0 0 ${w} ${height}" preserveAspectRatio="none" style="height:${height}px" role="img" aria-label="Trend from ${format(values[0])} to ${format(values.at(-1))}">
      <path d="${d} L${xy.at(-1)[0]},${height} L${xy[0][0]},${height} Z" class="line-area"/>
      <path d="${d}" class="line-path" vector-effect="non-scaling-stroke"/>
      ${!dots ? '' : xy.map(([x, y], i) => html`<circle cx="${x}" cy="${y}" r="3.5" class="line-dot"><title>${points[i].label}: ${format(points[i].value)}</title></circle>`)}
    </svg>
    <div class="line-axis"><span>${points[0].label}</span><span>${points.at(-1).label}</span></div>
  </div>`;
}

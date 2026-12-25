import { store } from '../store.js';
import { html, raw, esc, icon, empty } from '../ui.js';
import { matches, relDay, dateKey } from '../util.js';
import { refresh, clearParams } from '../app.js';
import { pageHeader, primaryButton, removeWithUndo } from './common.js';

let selectedId = null;
let query = '';
let tagFilter = '';
let preview = false;

const parseTags = text => [...new Set(String(text).split(',').map(t => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))];
const snippet = body => String(body || '').replace(/\[[ xX]\]/g, '').replace(/[#*`>\-[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90);

/** A small, safe Markdown subset: headings, bold, italic, code, links, lists, checkboxes, quotes. */
export function renderMarkdown(text) {
  const inline = s => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const out = [];
  let list = null;
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const line of String(text || '').split('\n')) {
    let m;
    if ((m = line.match(/^(#{1,3})\s+(.*)/))) { closeList(); out.push(`<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`); }
    else if ((m = line.match(/^\s*[-*]\s+\[( |x)\]\s+(.*)/i))) { if (list !== 'ul') { closeList(); out.push('<ul class="checks">'); list = 'ul'; } out.push(`<li class="${m[1].trim() ? 'done' : ''}"><span class="box"></span>${inline(m[2])}</li>`); }
    else if ((m = line.match(/^\s*[-*]\s+(.*)/))) { if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = line.match(/^\s*\d+\.\s+(.*)/))) { if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = line.match(/^>\s?(.*)/))) { closeList(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); }
    else if (!line.trim()) { closeList(); }
    else { closeList(); out.push(`<p>${inline(line)}</p>`); }
  }
  closeList();
  return out.join('');
}

// Typing saves quietly (no re-render, so the cursor never jumps) a moment after the last keystroke.
let pending = null;
let timer = null;
function flushSave() {
  clearTimeout(timer);
  if (!pending) return;
  store.update('notes', pending.id, pending.patch, { silent: true });
  pending = null;
  const status = document.getElementById('note-status');
  if (status) status.textContent = 'Saved';
}
function save(id, patch) {
  pending = { id, patch: pending?.id === id ? { ...pending.patch, ...patch } : patch };
  clearTimeout(timer);
  timer = setTimeout(flushSave, 400);
}

const isBlank = n => !String(n.title || '').trim() && !String(n.body || '').trim() && !(n.tags || []).length;

/** Saves pending typing, then quietly deletes notes left with no title, text or tags (except `keepId`). */
function dropBlankNotes(keepId = null) {
  flushSave();
  store.state.notes.filter(n => n.id !== keepId && isBlank(n)).forEach(n => store.remove('notes', n.id, { silent: true }));
}

export function newNote(template = {}) {
  dropBlankNotes();
  const note = store.add('notes', { title: '', body: '', tags: [], pinned: false, ...template });
  selectedId = note.id;
  preview = false;
  refresh();
  setTimeout(() => document.getElementById('note-title')?.focus(), 0);
}

function listItem(n) {
  return html`<li>
    <button class="note-item ${n.id === selectedId ? 'active' : ''}" data-action="select" data-id="${n.id}" aria-current="${n.id === selectedId}">
      <span class="note-item-title" data-title-for="${n.id}">${n.pinned ? icon('pin', 'pin') : ''}${n.title || 'Untitled note'}</span>
      <span class="note-item-snippet" data-snippet-for="${n.id}">${snippet(n.body) || 'No content yet'}</span>
      <span class="note-item-meta">${relDay(dateKey(new Date(n.updatedAt || n.createdAt)))}${(n.tags || []).length ? ` · #${n.tags.join(' #')}` : ''}</span>
    </button>
  </li>`;
}

function editor(n) {
  return html`<div class="note-editor">
    <div class="note-toolbar">
      <button class="icon-btn mobile-only" data-action="back" aria-label="Back to notes">${icon('left')}</button>
      <span class="small muted" id="note-status" aria-live="polite">${n.updatedAt ? 'Saved' : ''}</span>
      <span class="spacer"></span>
      <button class="btn sm ${preview ? 'on' : ''}" data-action="preview" aria-pressed="${preview}">${preview ? 'Edit' : 'Preview'}</button>
      <button class="icon-btn ${n.pinned ? 'on' : ''}" data-action="pin" aria-pressed="${!!n.pinned}" aria-label="${n.pinned ? 'Unpin note' : 'Pin note'}" title="${n.pinned ? 'Unpin' : 'Pin to top'}">${icon('pin')}</button>
      <button class="icon-btn" data-action="delete" aria-label="Delete note" title="Delete">${icon('trash')}</button>
    </div>
    <input id="note-title" class="note-title" placeholder="Untitled note" value="${n.title}" data-input="edit" data-field="title" aria-label="Note title">
    <input class="note-tags" placeholder="Add tags, separated by commas" value="${(n.tags || []).join(', ')}" data-change="tags" aria-label="Tags">
    ${preview
      ? html`<div class="note-preview prose">${raw(renderMarkdown(n.body) || '<p class="muted">Nothing to preview yet.</p>')}</div>`
      : html`<textarea class="note-body" placeholder="Start writing… Markdown works: # heading, **bold**, - list, - [ ] checklist" data-input="edit" data-field="body" aria-label="Note text">${n.body}</textarea>`}
  </div>`;
}

export default {
  title: 'Notes',
  // A note started but never written in is not kept: tidy up on the way out and on the way back in.
  leave() { dropBlankNotes(); },
  enter() { dropBlankNotes(); },
  render({ state }) {
    const all = state.notes;
    if (selectedId && !all.some(n => n.id === selectedId)) selectedId = null;
    const tags = [...new Set(all.flatMap(n => n.tags || []))].sort();
    const list = all
      .filter(n => (!tagFilter || (n.tags || []).includes(tagFilter)) && matches(query, n.title, n.body, (n.tags || []).join(' ')))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
    const selected = all.find(n => n.id === selectedId);

    if (!all.length) {
      return html`${pageHeader({ eyebrow: 'Journal', title: 'Notes', subtitle: 'Ideas, journal entries, meeting notes and anything worth keeping.' })}
        ${empty({ iconName: 'note', title: 'Your notes live here', text: 'Write freely. Notes save as you type and support simple Markdown.', action: { id: 'new', label: 'Write your first note' } })}
        <div class="center"><button class="btn" data-action="daily">${icon('calendar')} Start today's journal entry</button></div>`;
    }

    return html`
      ${pageHeader({ eyebrow: 'Journal', title: 'Notes', subtitle: 'Ideas, journal entries, meeting notes and anything worth keeping.', actions: html`<button class="btn" data-action="daily">${icon('calendar')} Today's journal</button>${primaryButton('new', 'New note')}` })}
      <div class="notes-layout ${selected ? 'has-selection' : ''}">
        <aside class="notes-list panel">
          <label class="search-field">${icon('search')}<input type="search" placeholder="Search notes" value="${query}" data-input="search" data-focus-key="note-search" aria-label="Search notes"></label>
          ${tags.length ? html`<div class="tag-row">
            <button class="tag ${!tagFilter ? 'on' : ''}" data-action="tag" data-value="">All</button>
            ${tags.map(t => html`<button class="tag ${tagFilter === t ? 'on' : ''}" data-action="tag" data-value="${t}">#${t}</button>`)}
          </div>` : ''}
          ${list.length ? html`<ul class="note-items">${list.map(listItem)}</ul>` : html`<p class="muted small pad">No notes match.</p>`}
        </aside>
        <section class="panel note-pane">
          ${selected ? editor(selected) : html`<div class="empty compact"><div class="empty-icon">${icon('note')}</div><h3>Pick a note</h3><p>Choose a note on the left, or start a new one.</p><button class="btn primary" data-action="new">${icon('plus')} New note</button></div>`}
        </section>
      </div>`;
  },
  mount(root, { params }) {
    if (params.open) {
      selectedId = params.open;
      clearParams();
      refresh();
    }
  },
  actions: {
    new: () => newNote(),
    daily: () => {
      const today = dateKey();
      const title = `Journal · ${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}`;
      const existing = store.state.notes.find(n => n.journalDate === today);
      if (existing) { dropBlankNotes(existing.id); selectedId = existing.id; refresh(); return; }
      newNote({ title, journalDate: today, tags: ['journal'], body: '## Grateful for\n- \n\n## Today I will\n- [ ] \n\n## Notes\n' });
    },
    select: el => { dropBlankNotes(el.dataset.id); selectedId = el.dataset.id; preview = false; refresh(); },
    back: () => { dropBlankNotes(); selectedId = null; refresh(); },
    search: el => { query = el.value; refresh(); },
    tag: el => { tagFilter = el.dataset.value; refresh(); },
    preview: () => {
      flushSave();
      preview = !preview;
      refresh();
    },
    pin: () => { flushSave(); const n = store.find('notes', selectedId); store.update('notes', n.id, { pinned: !n.pinned }); },
    delete: () => {
      flushSave();
      const n = store.find('notes', selectedId);
      selectedId = null;
      removeWithUndo('notes', n.id, n.title ? `“${n.title}”` : 'Note');
    },
    edit: el => {
      const field = el.dataset.field;
      const status = document.getElementById('note-status');
      if (status) status.textContent = 'Saving…';
      save(selectedId, { [field]: el.value });
      if (field === 'title') {
        const t = document.querySelector(`[data-title-for="${selectedId}"]`);
        if (t) t.lastChild.textContent = el.value || 'Untitled note';
      } else {
        const s = document.querySelector(`[data-snippet-for="${selectedId}"]`);
        if (s) s.textContent = snippet(el.value) || 'No content yet';
      }
    },
    tags: el => { flushSave(); store.update('notes', selectedId, { tags: parseTags(el.value) }); },
  },
};

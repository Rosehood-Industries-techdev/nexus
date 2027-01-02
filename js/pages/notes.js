import { store } from '../store.js';
import { html, raw, esc, icon, empty, toast } from '../ui.js';
import { matches, relDay, dateKey, daysBetween, todayKey, fmtDate, fmtTime } from '../util.js';
import { go, refresh, clearParams } from '../app.js';
import { canSpeak, endVoice, toggleVoice } from '../voice.js';
import { isEntry } from '../logic/journal.js';
import { compareNote, oldLinks, tickLines } from '../logic/note-tasks.js';
import { isPlan, readPlan, scheduleLines } from '../logic/plan-text.js';
import { completeTask, reopenTask } from '../logic/tasks.js';
import { momentOf } from '../logic/reminders.js';
import { canRemind, reminderSaved } from '../reminders.js';
import { pageHeader, primaryButton, removeWithUndo } from './common.js';
import { reviewPlan } from './plan-review.js';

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

const isBlank = n => !isEntry(n) && !String(n.title || '').trim() && !String(n.body || '').trim() && !(n.tags || []).length;

/** Saves pending typing, then quietly deletes notes left with no title, text or tags (except `keepId`). */
function dropBlankNotes(keepId = null) {
  endVoice();
  flushSave();
  store.state.notes.filter(n => n.id !== keepId && isBlank(n)).forEach(n => store.remove('notes', n.id, { silent: true }));
}

// Task lines in the open note as last compared with the task list (see logic/note-tasks.js).
let links = [];

/** Opens a note, with its checklist ticked as in the task list. */
function openNote(id) {
  selectedId = id;
  const n = store.find('notes', id);
  if (!n) return;
  links = n.taskLinks || oldLinks(n.body);
  const ticked = tickLines(n.body, links, store.state.tasks);
  if (ticked.body === n.body) return;
  links = ticked.links;
  store.update('notes', id, { body: ticked.body, taskLinks: links }, { silent: true });
}

/** Adds the tasks written in the open note to the task list. Done when the user leaves the note, so half a line never becomes a task. */
function takeTasks({ ask = true } = {}) {
  flushSave();
  const n = store.find('notes', selectedId);
  if (!n) return;
  const found = compareNote(links, n.body);
  // One line with a whole plan in it is not one task: ask about its parts. Not while the screen is dark or in another app.
  const plans = found.add.filter(a => isPlan(a.link.line));
  found.add = found.add.filter(a => !plans.includes(a));
  if (document.hidden) found.links = found.links.filter(l => !plans.some(p => p.link === l));
  const asking = ask && !document.hidden;
  const list = newSchedule(n, asking);
  if (asking && (plans.length || list.length)) setTimeout(() => review([...plans.flatMap(p => readPlan(p.link.line)), ...list]), 0);
  if (JSON.stringify(found.links) === JSON.stringify(links)) return;
  const quiet = { silent: true };
  const open = id => store.find('tasks', id)?.status === 'todo';
  for (const { link, task } of found.add) link.id = store.add('tasks', { ...task, priority: 'medium', status: 'todo', subtasks: [], notes: '' }, quiet).id;
  for (const { id, patch } of found.change) if (open(id)) store.update('tasks', id, patch, quiet);
  for (const id of found.finish) if (open(id)) completeTask(store, id);
  for (const id of found.reopen) if (store.find('tasks', id)?.status === 'done') reopenTask(store, id);
  links = found.links;
  store.update('notes', n.id, { taskLinks: links });
  tellAdded(found.add.map(a => a.task), found.change.map(c => c.patch).filter(p => p.remindAt));
}

/** Lines such as "Run - 4 Jan - 04:40" that are still to come and not in Tasks. Each line is asked about once. */
function newSchedule(n, asking) {
  const now = new Date();
  const lines = scheduleLines(n.body, now);
  const seen = new Set(n.scheduleSeen || []);
  const fresh = lines.filter(l => !seen.has(l.line));
  if (!asking || !fresh.length) return [];
  store.update('notes', n.id, { scheduleSeen: lines.map(l => l.line) }, { silent: true });
  const known = l => store.state.tasks.some(t => t.due === l.due && t.title.toLowerCase() === l.title.toLowerCase());
  return fresh.filter(l => momentOf(l.due, l.remindAt) > now && !known(l)).map(({ title, due, remindAt }) => ({ title, due, remindAt, repeat: 'none', timed: true }));
}

async function review(tasks, options) {
  if (tasks.length && !(await reviewPlan(tasks, options))) toast('Nothing was added. Tap Find tasks in the note to try again.', { timeout: 7000 });
}

/** Looks for tasks in the whole open note, leaving out the lines that already are one. */
function findTasks() {
  endVoice();
  takeTasks({ ask: false }); // the whole note is shown below
  const n = store.find('notes', selectedId);
  const task = link => link.id && store.find('tasks', link.id);
  const own = links.filter(task);
  const long = own.find(l => task(l).status === 'todo' && isPlan(l.line)); // from before Nexus could split a plan
  const body = String(n.body || '').split('\n').filter(line => !/^\s*(?:[-*]\s*)?\[x\]/i.test(line) && !own.some(l => l !== long && line.includes(l.line))).join('\n');
  reviewPlan(readPlan(body, new Date(), { loose: true }), { replaces: long?.id });
}

function tellAdded(added, changed) {
  const [first] = [...added, ...changed];
  if (!first || document.hidden) return;
  const away = daysBetween(todayKey(), first.due);
  const day = away === 0 ? '' : away < 7 ? `${relDay(first.due).toLowerCase()} ` : `${fmtDate(first.due)} `;
  const when = canRemind ? ` Reminder ${day}at ${fmtTime(first.remindAt)}.` : '';
  if (added.length) toast(added.length === 1 ? `Added to Tasks: ${first.title}.${when}` : `Added ${added.length} tasks from your note${canRemind ? ', each with a reminder' : ''}.`, { timeout: 6000, actionLabel: 'View', onAction: () => go('tasks') });
  reminderSaved(first.remindAt, first.due);
}

document.addEventListener('visibilitychange', () => { if (document.hidden && document.querySelector('.note-editor')) takeTasks(); });

const speak = () => toggleVoice('.note-body');
/** Leaves the open note: takes its tasks, then tidies up. */
function closeNote(keepId) {
  endVoice();
  takeTasks();
  dropBlankNotes(keepId);
}

/** Makes the line with the cursor a checklist line, or starts a new one below it if it is one already. */
function startTaskLine(box) {
  const text = box.value;
  const start = text.lastIndexOf('\n', box.selectionStart - 1) + 1;
  const end = text.indexOf('\n', start) < 0 ? text.length : text.indexOf('\n', start);
  const line = text.slice(start, end);
  const isTask = /^\s*-\s\[[ x]\]/i.test(line);
  const next = isTask ? `${line}\n- [ ] ` : `- [ ] ${line.replace(/^\s*(?:[-*]\s+)?/, '')}`;
  box.setRangeText(next, start, end, 'end');
  box.focus();
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

/** A new note that starts by listening. */
export const voiceNote = () => { newNote(); setTimeout(speak, 100); };

export function newNote(template = {}) {
  closeNote();
  const note = store.add('notes', { title: '', body: '', tags: [], pinned: false, taskLinks: [], ...template });
  openNote(note.id);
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
      ${canSpeak && !preview ? html`<button class="btn sm" data-action="voice">${icon('mic')} Speak</button>` : ''}
      <button class="btn sm ${preview ? 'on' : ''}" data-action="preview" aria-pressed="${preview}">${preview ? 'Edit' : 'Preview'}</button>
      <button class="icon-btn ${n.pinned ? 'on' : ''}" data-action="pin" aria-pressed="${!!n.pinned}" aria-label="${n.pinned ? 'Unpin note' : 'Pin note'}" title="${n.pinned ? 'Unpin' : 'Pin to top'}">${icon('pin')}</button>
      <button class="icon-btn" data-action="delete" aria-label="Delete note" title="Delete">${icon('trash')}</button>
    </div>
    <input id="note-title" data-focus-key="note-title" class="note-title" placeholder="Untitled note" value="${n.title}" data-input="edit" data-field="title" aria-label="Note title">
    <input class="note-tags" placeholder="Add tags, separated by commas" value="${(n.tags || []).join(', ')}" data-change="tags" aria-label="Tags">
    ${preview ? '' : html`<div class="note-task"><button class="btn sm" data-action="task">${icon('check')} Add a task</button><button class="btn sm" data-action="find">${icon('spark')} Find tasks</button></div>`}
    ${preview
      ? html`<div class="note-preview prose">${raw(renderMarkdown(n.body) || '<p class="muted">Nothing to preview yet.</p>')}</div>`
      : html`<textarea class="note-body" data-focus-key="note-body" placeholder="Start writing… Markdown works: # heading, **bold**, - list, - [ ] checklist" data-input="edit" data-field="body" aria-label="Note text">${n.body}</textarea>`}
  </div>`;
}

export default {
  title: 'Notes',
  // Saved tasks redraw the page, so on the way out they wait until the next page is there.
  // A note started but never written in is not kept: tidy up on the way out and on the way back in.
  leave() { dropBlankNotes(); setTimeout(takeTasks, 0); },
  enter() { dropBlankNotes(); if (selectedId) openNote(selectedId); },
  render() {
    flushSave(); // silent, so typing or speech that was not saved yet is not lost
    const { state } = store;
    const all = state.notes.filter(n => !isEntry(n)); // the journal has its own page
    if (selectedId && !all.some(n => n.id === selectedId)) selectedId = null;
    const tags = [...new Set(all.flatMap(n => n.tags || []))].sort();
    const list = all
      .filter(n => (!tagFilter || (n.tags || []).includes(tagFilter)) && matches(query, n.title, n.body, (n.tags || []).join(' ')))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
    const selected = all.find(n => n.id === selectedId);

    if (!all.length) {
      return html`${pageHeader({ eyebrow: 'My day', title: 'Notes', subtitle: 'Ideas, lists, meeting notes and anything worth keeping.' })}
        ${empty({ iconName: 'note', title: 'Your notes live here', text: 'Write freely. Notes save as you type and support simple Markdown.', action: { id: 'new', label: 'Write your first note' } })}`;
    }

    return html`
      ${pageHeader({ eyebrow: 'My day', title: 'Notes', subtitle: 'Ideas, lists, meeting notes and anything worth keeping.', actions: primaryButton('new', 'New note') })}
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
      if (store.state.notes.some(n => n.id === params.open && isEntry(n))) { go('journal', { open: params.open }); return; }
      if (selectedId) closeNote(params.open);
      openNote(params.open);
      clearParams();
      refresh();
    }
  },
  actions: {
    new: () => newNote(),
    select: el => { closeNote(el.dataset.id); openNote(el.dataset.id); preview = false; refresh(); },
    back: () => { closeNote(); selectedId = null; refresh(); },
    search: el => { query = el.value; refresh(); },
    tag: el => { tagFilter = el.dataset.value; refresh(); },
    voice: () => { speak(); },
    find: () => findTasks(),
    task: () => startTaskLine(document.querySelector('.note-body')),
    preview: () => {
      endVoice();
      takeTasks();
      preview = !preview;
      refresh();
    },
    pin: () => { flushSave(); const n = store.find('notes', selectedId); store.update('notes', n.id, { pinned: !n.pinned }); },
    delete: () => {
      endVoice();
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

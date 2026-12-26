// Terms, privacy policy and notices, read from the same files that GitHub shows. They are part of the app, so they open offline.
import { html, raw } from '../ui.js';
import { refresh } from '../app.js';
import { pageHeader, panel, segmented } from './common.js';
import { renderMarkdown } from './notes.js';

const DOCS = { terms: ['Terms', 'TERMS.md'], privacy: ['Privacy', 'PRIVACY.md'], notices: ['Notices', 'THIRD_PARTY_NOTICES.md'] };
const texts = {};
let shown = null;

/** The document as HTML: licence texts between ``` lines stay as they are, and links between the documents open here. */
export function legalHtml(text) {
  const body = text.replaceAll('\r', '').replace(/^# .*\n/, '');
  return body.split(/^```\n/m).map((part, i) => (i % 2 ? String(html`<pre>${part}</pre>`) : renderMarkdown(part))).join('')
    .replace(/\[([^\]]+)\]\(([A-Z_]+\.md)\)/g, (all, label, file) => {
      const doc = Object.keys(DOCS).find(key => DOCS[key][1] === file);
      return doc ? `<a href="#/legal?doc=${doc}">${label.endsWith('.md') ? 'Notices' : label}</a>` : label;
    });
}

async function load(doc) {
  try {
    const answer = await fetch(DOCS[doc][1]);
    if (!answer.ok) throw new Error('missing');
    texts[doc] = await answer.text();
  } catch { texts[doc] = ''; }
  refresh();
}

export default {
  title: 'Terms and privacy',
  leave() { shown = null; },
  render({ params }) {
    const doc = DOCS[params.doc] ? params.doc : 'terms';
    const text = texts[doc];
    const title = text?.match(/^# (.*)/)?.[1] || 'Terms and privacy';
    return html`${pageHeader({ eyebrow: 'Nexus', title, actions: segmented('doc', Object.fromEntries(Object.entries(DOCS).map(([key, [label]]) => [key, label])), doc, 'Document') })}
      ${panel('', text ? html`<div class="prose legal">${raw(legalHtml(text))}</div>` : html`<p class="muted">${text === undefined ? 'Opening…' : 'This page could not be opened. Please try again.'}</p>`)}`;
  },
  mount(root, { params }) {
    const doc = DOCS[params.doc] ? params.doc : 'terms';
    if (shown !== doc) { shown = doc; window.scrollTo(0, 0); if (!texts[doc]) load(doc); }
  },
  actions: {
    doc: el => { location.hash = `#/legal?doc=${el.dataset.value}`; },
  },
};

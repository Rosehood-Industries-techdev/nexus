import { store } from '../store.js';
import { html, icon, empty, openForm, fieldError } from '../ui.js';
import { fmtDate, todayKey, daysBetween } from '../util.js';
import { pageHeader, primaryButton, stat, removeWithUndo, openFromParams } from './common.js';

const fields = [
  { name: 'name', label: 'Certificate', required: true, placeholder: 'e.g. AWS Cloud Practitioner' },
  { name: 'issuer', label: 'Issued by', half: true, placeholder: 'e.g. Amazon Web Services' },
  { name: 'credentialId', label: 'Credential ID', half: true },
  { name: 'issued', label: 'Issue date', type: 'date', half: true },
  { name: 'expires', label: 'Expiry date', type: 'date', half: true, hint: 'Leave empty if it never expires.' },
  { name: 'url', label: 'Verification link', type: 'url', placeholder: 'https://' },
  { name: 'notes', label: 'Notes', type: 'textarea', rows: 3 },
];

function edit(cert) {
  openForm({
    title: cert ? 'Edit certificate' : 'Add a certificate',
    fields,
    values: cert || { issued: todayKey() },
    submitLabel: cert ? 'Save changes' : 'Add certificate',
    onSubmit: (data, form) => {
      if (data.issued && data.expires && data.expires < data.issued) return fieldError(form, 'expires', 'The expiry date must be on or after the issue date.');
      cert ? store.update('certificates', cert.id, data) : store.add('certificates', data);
    },
    onDelete: cert ? () => removeWithUndo('certificates', cert.id, `“${cert.name}”`) : null,
  });
}

/** valid | expiring (within 60 days) | expired | lifetime */
export function certStatus(cert, today = todayKey()) {
  if (!cert.expires) return { key: 'lifetime', label: 'No expiry' };
  const days = daysBetween(today, cert.expires);
  if (days < 0) return { key: 'expired', label: `Expired ${fmtDate(cert.expires)}` };
  if (days <= 60) return { key: 'expiring', label: `Expires in ${days} day${days === 1 ? '' : 's'}` };
  return { key: 'valid', label: `Valid until ${fmtDate(cert.expires)}` };
}

const safeUrl = url => (/^https?:\/\//i.test(url || '') ? url : '');

function card(c) {
  const status = certStatus(c);
  const url = safeUrl(c.url);
  return html`<article class="card cert">
    <div class="card-top">
      <div class="cert-title">
        <span class="cert-icon">${icon('award')}</span>
        <div>
          <h3><button class="link" data-action="edit" data-id="${c.id}">${c.name}</button></h3>
          <p class="muted small">${c.issuer || 'Issuer not set'}</p>
        </div>
      </div>
      <button class="icon-btn" data-action="edit" data-id="${c.id}" aria-label="Edit ${c.name}">${icon('edit')}</button>
    </div>
    <dl class="meta-list">
      ${c.issued ? html`<div><dt>Issued</dt><dd>${fmtDate(c.issued)}</dd></div>` : ''}
      ${c.credentialId ? html`<div><dt>Credential ID</dt><dd>${c.credentialId}</dd></div>` : ''}
    </dl>
    <div class="card-foot">
      <span class="pill ${status.key}">${status.label}</span>
      ${url ? html`<a class="btn sm" href="${url}" target="_blank" rel="noopener noreferrer">${icon('link')} Verify</a>` : ''}
    </div>
  </article>`;
}

export default {
  title: 'Certificates',
  render({ state }) {
    const certs = [...state.certificates].sort((a, b) => String(b.issued).localeCompare(String(a.issued)));
    const statuses = certs.map(c => certStatus(c).key);
    return html`
      ${pageHeader({ eyebrow: 'Mind', title: 'Certificates', subtitle: 'Your credentials in one place, with reminders before they expire.', actions: primaryButton('add', 'Add certificate') })}
      <div class="stats">
        ${stat('Certificates', certs.length)}
        ${stat('Active', statuses.filter(s => s !== 'expired').length)}
        ${stat('Expiring soon', statuses.filter(s => s === 'expiring').length, 'within 60 days', statuses.includes('expiring') ? 'warn' : '')}
        ${stat('Expired', statuses.filter(s => s === 'expired').length, '', statuses.includes('expired') ? 'bad' : '')}
      </div>
      ${certs.length ? html`<div class="card-grid">${certs.map(card)}</div>`
        : empty({ iconName: 'award', title: 'No certificates yet', text: 'Add courses and credentials you have earned. Nexus will remind you before any expire.', action: { id: 'add', label: 'Add a certificate' } })}`;
  },
  mount(root, { params }) { openFromParams(params, 'certificates', edit); },
  actions: {
    add: () => edit(),
    edit: el => edit(store.find('certificates', el.dataset.id)),
  },
};

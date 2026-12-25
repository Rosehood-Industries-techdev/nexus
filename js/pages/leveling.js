import { html, icon, ring, bar } from '../ui.js';
import { fmtNumber } from '../util.js';
import { AREAS, computeXP, levelInfo, levelTitle, achievementStatus } from '../logic/leveling.js';
import { pageHeader, panel } from './common.js';

const AREA_ICONS = { mind: 'book', journal: 'note', health: 'dumbbell', wealth: 'wallet' };

export default {
  title: 'Leveling',
  render({ state }) {
    const xp = computeXP(state);
    const overall = levelInfo(xp.total);
    const badges = achievementStatus(state);
    const unlocked = badges.filter(b => b.unlocked).length;

    return html`
      ${pageHeader({ eyebrow: 'Progress', title: 'Leveling', subtitle: 'Everything you record earns experience points (XP). Levels go up as you grow in each area.' })}
      <section class="panel level-hero">
        ${ring(overall.progress, { size: 150, stroke: 12, label: String(overall.level), sub: 'level' })}
        <div class="level-hero-text">
          <span class="eyebrow">${levelTitle(overall.level)}</span>
          <h2>${state.profile.name ? `${state.profile.name}, you're level ${overall.level}` : `You're level ${overall.level}`}</h2>
          <p class="muted">${fmtNumber(overall.current)} of ${fmtNumber(overall.needed)} XP to level ${overall.level + 1} · ${fmtNumber(xp.total)} XP in total</p>
          ${bar(overall.progress, { label: 'Progress to next level' })}
        </div>
      </section>
      <div class="area-grid">
        ${Object.entries(AREAS).map(([key, area]) => {
          const info = levelInfo(xp.areas[key]);
          return html`<article class="card area area-${key}">
            <div class="card-top"><span class="area-icon">${icon(AREA_ICONS[key])}</span><span class="level-badge sm">${info.level}</span></div>
            <h3>${area.label}</h3>
            <p class="muted small">${area.hint}</p>
            ${bar(info.progress, { label: `${area.label} progress` })}
            <p class="small muted">${fmtNumber(xp.areas[key])} XP · ${info.needed - info.current} to next level</p>
          </article>`;
        })}
      </div>
      <div class="grid-2-1">
        ${panel(`Achievements · ${unlocked} of ${badges.length}`, html`<div class="badge-grid">${badges.map(b => html`
          <article class="badge ${b.unlocked ? 'unlocked' : ''}" title="${b.desc}">
            <span class="badge-icon">${icon(b.unlocked ? 'trophy' : 'lock')}</span>
            <div><h3>${b.name}</h3><p class="muted small">${b.desc}</p>
            ${b.unlocked ? html`<span class="small good-text">Unlocked</span>` : html`${bar(b.progress)}<span class="small muted">${fmtNumber(b.value)} / ${fmtNumber(b.goal)}</span>`}</div>
          </article>`)}</div>`)}
        ${panel('Where your XP comes from', xp.sources.length ? html`<ul class="plain-list">${xp.sources.map(s => html`<li><span>${s.label} <span class="muted small area-${s.area}"><span class="area-dot"></span>${AREAS[s.area].label}</span></span><strong>${fmtNumber(s.xp)}</strong></li>`)}</ul>`
          : html`<p class="muted small">Add a book, finish a task or log a workout to earn your first XP.</p>`)}
      </div>`;
  },
};

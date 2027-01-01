// Compact (~4 KB) inline SVG Front Range corridor map. Zero external libraries or tile servers.
// Inherently respects light-dark() CSS variables, keyboard navigation, and screen readers.
import { REGIONS, regionOfTown } from './community/sites.js';
import { esc, langIndex, number, t } from './format.js';
import { remote } from './places.js';

// Stylized north-to-south (left-to-right) I-25 & US-36 corridor layout inside viewBox="0 0 720 124".
const NODES = [
  { id: 'noco', x: 92, y: 66, lx: 92, ly: 36, sub: ['Fort Collins · Greeley', 'Fort Collins · Greeley'] },
  { id: 'boulder', x: 220, y: 46, lx: 220, ly: 20, sub: ['Boulder · Longmont', 'Boulder · Longmont'] },
  { id: 'metro', x: 356, y: 66, lx: 356, ly: 36, sub: ['Denver Metro', 'Área de Denver'] },
  { id: 'cos', x: 510, y: 66, lx: 510, ly: 36, sub: ['Colorado Springs', 'Colorado Springs'] },
  { id: 'pueblo', x: 638, y: 66, lx: 638, ly: 36, sub: ['Pueblo', 'Pueblo'] },
];

export function regionCounts(jobs) {
  const counts = Object.fromEntries(REGIONS.map(r => [r.id, 0]));
  for (const j of jobs) {
    if (remote(j)) continue;
    const r = regionOfTown(j.town);
    if (r && Object.hasOwn(counts, r)) counts[r]++;
  }
  return counts;
}

/**
 * Renders the compact interactive corridor strip.
 * `activeRegion` highlights one region ('metro' | 'boulder' | 'noco' | 'cos' | 'pueblo'), or '' for all Front Range.
 * `anchorRegion` is the active city subdomain's region (shown with radius ring when distance-filtered).
 */
export function corridorMap({ jobs, activeRegion = '', anchorRegion = 'metro', dist = '', expanded = false } = {}) {
  if (!REGIONS.length) return '';
  const counts = regionCounts(jobs);
  const i = langIndex();
  const haloR = !dist && !activeRegion ? 0 : +dist >= 50 ? 40 : +dist >= 25 ? 26 : +dist ? 18 : 24;
  const highlighted = activeRegion || (dist ? anchorRegion : '');
  const allMode = !activeRegion && !dist;

  const pins = NODES.map(n => {
    const count = counts[n.id] ?? 0;
    const on = activeRegion === n.id || (!activeRegion && dist && anchorRegion === n.id);
    const label = n.sub[i];
    const aria = `${label}: ${number(count)}`;
    const badgeW = Math.max(40, String(number(count)).length * 8 + 16);
    return /* HTML */ `<g
      class="cm-node${on ? ' on' : ''}${allMode ? ' all' : ''}"
      role="button"
      tabindex="0"
      data-a="mapregion"
      data-k="${n.id}"
      aria-pressed="${activeRegion === n.id}"
      aria-label="${esc(aria)}"
    >
      ${on && haloR ? `<circle class="cm-halo" cx="${n.x}" cy="${n.y}" r="${haloR}" />` : ''}
      <circle class="cm-hit" cx="${n.x}" cy="${n.y}" r="24" />
      <circle class="cm-dot" cx="${n.x}" cy="${n.y}" r="${on ? 8.5 : 6.5}" />
      <text class="cm-label" x="${n.lx}" y="${n.ly}" text-anchor="middle">${esc(label)}</text>
      <rect
        class="cm-pill"
        x="${n.x - badgeW / 2}"
        y="${n.y + 15}"
        width="${badgeW}"
        height="21"
        rx="10.5"
      />
      <text class="cm-num" x="${n.x}" y="${n.y + 29.5}" text-anchor="middle">${esc(number(count))}</text>
    </g>`;
  }).join('');

  return /* HTML */ `<div class="corridor-wrap${expanded ? ' open' : ''}" id="corridor-map">
    <svg
      class="corridor-svg"
      viewBox="0 0 720 116"
      role="group"
      aria-label="${esc(t('loc_corridor'))}"
    >
      <path
        class="cm-ridge"
        d="M0 108 L44 82 L88 94 L142 64 L196 86 L246 58 L294 82 L362 72 L438 88 L496 52 L554 84 L622 76 L676 92 L720 80 L720 116 L0 116 Z"
      />
      <path class="cm-spur" d="M220 46 Q286 48 356 66" />
      <line class="cm-spine${allMode ? ' all' : ''}" x1="92" y1="66" x2="638" y2="66" />
      <text class="cm-hwy" x="434" y="60" text-anchor="middle">I-25</text>
      <text class="cm-hwy" x="288" y="45" text-anchor="middle">US-36</text>
      ${pins}
    </svg>
    <p class="cm-hint small">
      ${esc(highlighted ? t('loc_mapHint') : t('loc_mapAllHint'))}
    </p>
  </div>`;
}

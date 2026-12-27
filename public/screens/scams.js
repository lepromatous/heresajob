// "Spot a job scam", and the short warnings that lead there.
import { SCAMS } from '../community/help.js';
import { esc, langIndex, outLink, section, t } from '../format.js';
import { HELP_WORDS } from '../help-words.js';

const pairs = k =>
  /* HTML */ `<dl class="tips">
    ${HELP_WORDS[k][langIndex()]
      .map(
        ([a, b]) =>
          /* HTML */ `<dt>${esc(a)}</dt>
            <dd>${esc(b)}</dd>`,
      )
      .join('')}
  </dl>`;

/** One line, beside a button that leaves the site. */
export const scamLine = () =>
  /* HTML */ `<p class="small scamline"><b>${esc(t('scamT'))}.</b> <a href="#scams">${esc(t('sc_link'))}</a></p>`;

/** The gold box. */
export const scamBox = () =>
  /* HTML */ `<div class="warn">
    <h2>${esc(t('scamT'))}</h2>
    <p>${esc(t('scam'))}</p>
    <p>
      <a href="#scams"><b>${esc(t('sc_link'))}</b></a>
    </p>
  </div>`;

export function scamScreen() {
  const es = langIndex();
  const reports = [
    [t('sc_ftc'), es ? 'https://reportefraude.ftc.gov' : 'https://reportfraud.ftc.gov'],
    [t('sc_id'), es ? 'https://www.robodeidentidad.gov' : 'https://www.identitytheft.gov'],
    ...(SCAMS ? [[SCAMS.says[es], SCAMS.url]] : []),
  ];
  return (
    section(
      /* HTML */ `<h2>${esc(t('sc_T'))}</h2>
        <div class="warn">
          <p><b>${esc(t('sc_rule'))}</b></p>
          <p>${esc(t('sc_rule2'))}</p>
        </div>`,
    ) +
    section(
      /* HTML */ `<h2>${esc(t('sc_signsT'))}</h2>
        ${pairs('sc_signs')}`,
    ) +
    section(
      /* HTML */ `<h2>${esc(t('sc_checkT'))}</h2>
        ${pairs('sc_check')}`,
    ) +
    section(
      /* HTML */ `<h2>${esc(t('sc_didT'))}</h2>
        ${pairs('sc_did')}
        <ul class="list">
          ${reports.map(([words, url]) => /* HTML */ `<li>${outLink(words, url)}</li>`).join('')}
        </ul>`,
    ) +
    section(
      /* HTML */ `<h2>${esc(t('sc_hereT'))}</h2>
        <p>${esc(t('sc_here'))}</p>
        <div class="row"><a class="btn" href="#tell">${esc(t('tl_T'))}</a></div>`,
    )
  );
}

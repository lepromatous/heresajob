// City subdomains for Colorado’s Front Range. All subdomains share one Cloudflare Worker, one job dataset and one
// People database, while focusing the default location, copy, climb peaks and SEO tags on each city.
import settings from './settings.js';
import { TOWNS, TOWN_REGIONS, COUNTIES } from './towns.js';

export const REGIONS = [
  { id: 'metro', en: 'Denver Metro', es: 'Área de Denver', anchor: 'Denver' },
  { id: 'boulder', en: 'Boulder / US-36', es: 'Boulder / US-36', anchor: 'Boulder' },
  { id: 'noco', en: 'Northern CO', es: 'Norte de CO', anchor: 'Fort Collins' },
  { id: 'cos', en: 'Colorado Springs', es: 'Colorado Springs', anchor: 'Colorado Springs' },
  { id: 'pueblo', en: 'Pueblo', es: 'Pueblo', anchor: 'Pueblo' },
];

export const REGION_BY_ID = Object.fromEntries(REGIONS.map(r => [r.id, r]));

export const SITES = [
  {
    id: 'denver',
    host: 'denver.heresajob.com',
    main: true,
    city: 'Denver',
    region: 'metro',
    short: ['Denver', 'Denver'],
    area: ['Denver & Front Range', 'Denver y el Front Range'],
    title: [
      `${settings.name} · Denver & Front Range Jobs`,
      `${settings.name} · Empleos en Denver y el Front Range`,
    ],
    description:
      'Find work in Denver and across Colorado’s Front Range — from Fort Collins to Colorado Springs and Pueblo. Search by job, employer or town in English or Spanish. Save jobs for free without an account or résumé.',
    heroSub: [
      'Explore {n} jobs across Denver and Colorado’s Front Range, including remote work.',
      'Explore {n} empleos en Denver y el Front Range de Colorado, incluidos los de trabajo a distancia.',
    ],
    defaultRadius: 25,
    nearbyRadius: 50,
    townShortcuts: ['Denver', 'Aurora', 'Lakewood', 'Boulder'],
    climb: {
      start: 5280,
      marks: [
        [7377, 'Lookout Mountain'],
        [9708, 'Bergen Peak'],
        [11990, 'Loveland Pass'],
        [14278, 'Grays Peak'],
      ],
    },
  },
  {
    id: 'boulder',
    host: 'boulder.heresajob.com',
    city: 'Boulder',
    region: 'boulder',
    short: ['Boulder', 'Boulder'],
    area: ['Boulder Area', 'Zona de Boulder'],
    title: [`${settings.name} · Boulder Area Jobs`, `${settings.name} · Empleos en la zona de Boulder`],
    description:
      'Find work in Boulder, Longmont, Lafayette, Louisville and Broomfield — plus nearby Front Range jobs. Search by job, employer or town in English or Spanish for free without an account.',
    heroSub: [
      'Explore {n} jobs around Boulder and the Front Range, including remote work.',
      'Explore {n} empleos en la zona de Boulder y el Front Range, incluidos los de trabajo a distancia.',
    ],
    defaultRadius: 25,
    nearbyRadius: 50,
    townShortcuts: ['Boulder', 'Longmont', 'Lafayette', 'Broomfield'],
    climb: {
      start: 5430,
      marks: [
        [6983, 'Flagstaff Mountain'],
        [8461, 'Bear Peak'],
        [11314, 'Brainard Lake'],
        [14259, 'Longs Peak'],
      ],
    },
  },
  {
    id: 'fortcollins',
    host: 'fortcollins.heresajob.com',
    city: 'Fort Collins',
    region: 'noco',
    short: ['Fort Collins', 'Fort Collins'],
    area: ['Fort Collins & Northern Colorado', 'Fort Collins y el norte de Colorado'],
    title: [
      `${settings.name} · Fort Collins & Northern Colorado Jobs`,
      `${settings.name} · Empleos en Fort Collins y el norte de Colorado`,
    ],
    description:
      'Find work in Fort Collins, Loveland, Greeley, Windsor and Northern Colorado — plus nearby Front Range jobs. Search by job, employer or town in English or Spanish for free without an account.',
    heroSub: [
      'Explore {n} jobs around Fort Collins, Loveland, Greeley and the Front Range, including remote work.',
      'Explore {n} empleos en Fort Collins, Loveland, Greeley y el Front Range, incluidos los de trabajo a distancia.',
    ],
    defaultRadius: 25,
    nearbyRadius: 50,
    townShortcuts: ['Fort Collins', 'Loveland', 'Greeley', 'Windsor'],
    climb: {
      start: 5003,
      marks: [
        [7255, 'Horsetooth Rock'],
        [10276, 'Cameron Pass'],
        [12296, 'Mount Richthofen'],
        [14259, 'Longs Peak'],
      ],
    },
  },
  {
    id: 'cosprings',
    host: 'cosprings.heresajob.com',
    city: 'Colorado Springs',
    region: 'cos',
    short: ['Colorado Springs', 'Colorado Springs'],
    area: ['Colorado Springs Area', 'Zona de Colorado Springs'],
    title: [
      `${settings.name} · Colorado Springs Area Jobs`,
      `${settings.name} · Empleos en la zona de Colorado Springs`,
    ],
    description:
      'Find work in Colorado Springs, Fountain, Monument, Manitou Springs and El Paso County — plus nearby Front Range jobs. Search by job, employer or town in English or Spanish for free without an account.',
    heroSub: [
      'Explore {n} jobs around Colorado Springs and the Front Range, including remote work.',
      'Explore {n} empleos en Colorado Springs y el Front Range, incluidos los de trabajo a distancia.',
    ],
    defaultRadius: 25,
    nearbyRadius: 50,
    townShortcuts: ['Colorado Springs', 'Fountain', 'Monument', 'Woodland Park'],
    climb: {
      start: 6035,
      marks: [
        [7600, 'Red Rock Canyon'],
        [9570, 'Cheyenne Mountain'],
        [11500, 'Barr Camp'],
        [14115, 'Pikes Peak'],
      ],
    },
  },
  {
    id: 'pueblo',
    host: 'pueblo.heresajob.com',
    city: 'Pueblo',
    region: 'pueblo',
    short: ['Pueblo', 'Pueblo'],
    area: ['Pueblo Area', 'Zona de Pueblo'],
    title: [`${settings.name} · Pueblo Area Jobs`, `${settings.name} · Empleos en la zona de Pueblo`],
    description:
      'Find work in Pueblo, Pueblo West and Southern Colorado’s Front Range — plus nearby Colorado Springs and remote jobs. Search by job, employer or town in English or Spanish for free without an account.',
    heroSub: [
      'Explore {n} jobs around Pueblo and the Front Range, including remote work.',
      'Explore {n} empleos en Pueblo y el Front Range, incluidos los de trabajo a distancia.',
    ],
    defaultRadius: 25,
    nearbyRadius: 50,
    townShortcuts: ['Pueblo', 'Pueblo West', 'Colorado Springs', 'Fountain'],
    climb: {
      start: 4692,
      marks: [
        [6500, 'Lake Pueblo Rim'],
        [9400, 'Beulah Valley'],
        [12347, 'Greenhorn Mountain'],
        [14115, 'Pikes Peak'],
      ],
    },
  },
];

export const SITE_BY_ID = Object.fromEntries(SITES.map(s => [s.id, s]));
export const SITE_BY_HOST = Object.fromEntries(SITES.map(s => [s.host.toLowerCase(), s]));

export const isLocalHost = hostname => {
  const h = String(hostname ?? '').toLowerCase();
  return (
    !h ||
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '[::1]' ||
    h.endsWith('.localhost') ||
    h.endsWith('.workers.dev') ||
    h.endsWith('.pages.dev')
  );
};

/** Resolve which city site applies for a hostname and optional query string (?site=cosprings in local dev). */
export function siteFor({ hostname = '', search = '' } = {}) {
  const h = String(hostname ?? '').toLowerCase();
  if (search && isLocalHost(h)) {
    const params = new URLSearchParams(search);
    const wanted = (params.get('site') || params.get('city') || '').toLowerCase().trim();
    if (SITE_BY_ID[wanted]) return SITE_BY_ID[wanted];
  }
  if (SITE_BY_HOST[h]) return SITE_BY_HOST[h];
  if (h.endsWith('.localhost')) {
    const prefix = h.slice(0, -'.localhost'.length);
    if (SITE_BY_ID[prefix]) return SITE_BY_ID[prefix];
  }
  return SITES[0];
}

/** Browser-side active site, honoring ?site= overrides on localhost and edge-injected <meta name="site-id">. */
export function currentSite() {
  const loc = globalThis.location;
  if (!loc) return SITES[0];
  const h = String(loc.hostname ?? '').toLowerCase();
  if (isLocalHost(h)) {
    const params = new URLSearchParams(loc.search || '');
    const wanted = (params.get('site') || params.get('city') || '').toLowerCase().trim();
    if (SITE_BY_ID[wanted]) {
      try {
        globalThis.sessionStorage?.setItem('heresajob_site', wanted);
      } catch {
        /* ignore */
      }
      return SITE_BY_ID[wanted];
    }
    try {
      const remembered = globalThis.sessionStorage?.getItem('heresajob_site');
      if (remembered && SITE_BY_ID[remembered]) return SITE_BY_ID[remembered];
    } catch {
      /* ignore */
    }
  }
  const meta = globalThis.document?.querySelector?.('meta[name="site-id"]')?.getAttribute?.('content');
  if (meta && SITE_BY_ID[meta] && !isLocalHost(h)) return SITE_BY_ID[meta];
  return siteFor({ hostname: h, search: loc.search || '' });
}

/** Link to a sibling Front Range city site, keeping local dev working via ?site=. */
export function siteHref(target, { query = '' } = {}) {
  const q = query ? String(query).trim() : '';
  const loc = globalThis.location;
  if (loc && isLocalHost(loc.hostname)) {
    const params = new URLSearchParams({ site: target.id });
    if (q) params.set('q', q);
    return `${loc.pathname || '/'}?${params}${q ? '#jobs' : ''}`;
  }
  const params = q ? `?${new URLSearchParams({ q })}#jobs` : '';
  return `https://${target.host}/${params}`;
}

/** Region id ('metro' | 'boulder' | 'noco' | 'cos' | 'pueblo') for any town or county in TOWNS/COUNTIES. */
export function regionOfTown(name) {
  if (!name) return '';
  const resolved = TOWNS[name] ? name : COUNTIES[name];
  if (!resolved || !TOWNS[resolved]) return '';
  return TOWN_REGIONS[resolved] ?? 'metro';
}

export const regionLabel = (id, langIndex = 0) => {
  const r = REGION_BY_ID[id];
  return r ? (langIndex ? r.es : r.en) : '';
};

export const siteOrigin = site => `https://${site.host}/`;

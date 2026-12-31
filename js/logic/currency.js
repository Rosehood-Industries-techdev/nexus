// The currencies Nexus offers, and a first guess for new users from the phone's own settings. Nothing is looked up online.
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'JPY', 'CHF', 'INR', 'ZAR', 'BRL', 'MXN', 'SGD', 'PHP', 'NGN', 'KES'];

const COUNTRIES = { ZA: 'ZAR', US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD', JP: 'JPY', CH: 'CHF', LI: 'CHF', IN: 'INR', BR: 'BRL', MX: 'MXN', SG: 'SGD', PH: 'PHP', NG: 'NGN', KE: 'KES' };
for (const c of 'AT BE HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES'.split(' ')) COUNTRIES[c] = 'EUR';

// The time zone says more than the language: many phones in South Africa are set to English (United States).
const ZONES = [
  ['ZAR', /^Africa\/Johannesburg$/], ['NGN', /^Africa\/Lagos$/], ['KES', /^Africa\/Nairobi$/], ['GBP', /^Europe\/(?:London|Belfast|Jersey|Guernsey|Isle_of_Man)$/], ['CHF', /^Europe\/(?:Zurich|Vaduz)$/],
  ['EUR', /^Europe\/(?:Vienna|Brussels|Zagreb|Nicosia|Tallinn|Helsinki|Mariehamn|Paris|Berlin|Busingen|Athens|Dublin|Rome|Riga|Vilnius|Luxembourg|Malta|Amsterdam|Lisbon|Bratislava|Ljubljana|Madrid)$/],
  ['JPY', /^Asia\/Tokyo$/], ['INR', /^Asia\/(?:Kolkata|Calcutta)$/], ['SGD', /^Asia\/Singapore$/], ['PHP', /^Asia\/Manila$/], ['AUD', /^Australia\//], ['NZD', /^Pacific\/(?:Auckland|Chatham)$/],
  ['BRL', /^America\/(?:Sao_Paulo|Bahia|Fortaleza|Manaus|Recife|Belem)$/], ['MXN', /^America\/(?:Mexico_City|Monterrey|Tijuana|Cancun|Merida)$/], ['CAD', /^America\/(?:Toronto|Vancouver|Montreal|Edmonton|Winnipeg|Halifax|St_Johns|Regina)$/],
  ['USD', /^(?:America\/(?:New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit)|Pacific\/Honolulu)$/],
];

/** The currency of the country this device seems to be in, or USD. */
export function localCurrency(zone = Intl.DateTimeFormat().resolvedOptions().timeZone, languages = globalThis.navigator?.languages || []) {
  const byZone = ZONES.find(([, pattern]) => pattern.test(zone || ''))?.[0];
  if (byZone) return byZone;
  for (const language of languages) {
    const found = COUNTRIES[String(language).match(/-([A-Z]{2})\b/)?.[1]];
    if (found) return found;
  }
  return 'USD';
}

export const PLAYER_KEY = 'voidrunner.player.v1';
export const IP_COUNTRY_URL = 'https://api.country.is/';
export type CountrySource = 'ip' | 'timezone' | 'locale' | 'unknown';
export interface PlayerIdentity { token: string; name: string; country: string }
export interface DetectedCountry { country: string; source: CountrySource }

const COUNTRY_CODE = /^[A-Z]{2}$/;
const TIMEZONE_COUNTRIES: Readonly<Record<string, string>> = {
  'Asia/Bangkok': 'TH', 'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Taipei': 'TW', 'Asia/Hong_Kong': 'HK',
  'Asia/Macau': 'MO', 'Asia/Shanghai': 'CN', 'Asia/Urumqi': 'CN', 'Asia/Singapore': 'SG', 'Asia/Kuala_Lumpur': 'MY',
  'Asia/Kuching': 'MY', 'Asia/Jakarta': 'ID', 'Asia/Pontianak': 'ID', 'Asia/Makassar': 'ID', 'Asia/Jayapura': 'ID',
  'Asia/Manila': 'PH', 'Asia/Ho_Chi_Minh': 'VN', 'Asia/Saigon': 'VN', 'Asia/Vientiane': 'LA', 'Asia/Phnom_Penh': 'KH',
  'Asia/Yangon': 'MM', 'Asia/Rangoon': 'MM', 'Asia/Brunei': 'BN', 'Asia/Dili': 'TL', 'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN', 'Asia/Colombo': 'LK', 'Asia/Dhaka': 'BD', 'Asia/Kathmandu': 'NP', 'Asia/Katmandu': 'NP',
  'Asia/Karachi': 'PK', 'Asia/Thimphu': 'BT', 'Indian/Maldives': 'MV', 'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA',
  'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM', 'Asia/Jerusalem': 'IL',
  'Asia/Tel_Aviv': 'IL', 'Asia/Amman': 'JO', 'Asia/Beirut': 'LB', 'Asia/Baghdad': 'IQ', 'Asia/Tehran': 'IR',
  'Asia/Almaty': 'KZ', 'Asia/Tashkent': 'UZ', 'Asia/Ulaanbaatar': 'MN', 'Asia/Baku': 'AZ', 'Asia/Tbilisi': 'GE',
  'Asia/Yerevan': 'AM', 'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU', 'Australia/Adelaide': 'AU', 'Australia/Darwin': 'AU', 'Australia/Hobart': 'AU',
  'Pacific/Auckland': 'NZ', 'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE',
  'Europe/Madrid': 'ES', 'Europe/Lisbon': 'PT', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE',
  'Europe/Zurich': 'CH', 'Europe/Vienna': 'AT', 'Europe/Warsaw': 'PL', 'Europe/Prague': 'CZ', 'Europe/Budapest': 'HU',
  'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI', 'Europe/Athens': 'GR',
  'Europe/Bucharest': 'RO', 'Europe/Sofia': 'BG', 'Europe/Istanbul': 'TR', 'Asia/Istanbul': 'TR', 'Europe/Kyiv': 'UA',
  'Europe/Kiev': 'UA', 'Europe/Moscow': 'RU', 'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US',
  'America/Los_Angeles': 'US', 'America/Phoenix': 'US', 'America/Anchorage': 'US', 'Pacific/Honolulu': 'US',
  'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Edmonton': 'CA', 'America/Winnipeg': 'CA',
  'America/Halifax': 'CA', 'America/Mexico_City': 'MX', 'America/Sao_Paulo': 'BR', 'America/Manaus': 'BR',
  'America/Argentina/Buenos_Aires': 'AR', 'America/Buenos_Aires': 'AR', 'America/Santiago': 'CL', 'America/Bogota': 'CO',
  'America/Lima': 'PE', 'Africa/Cairo': 'EG', 'Africa/Johannesburg': 'ZA', 'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE',
  'Africa/Casablanca': 'MA',
};

export function defaultTimeZone(): string | undefined {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; }
  catch { return undefined; }
}

export function detectCountryFromTimeZone(timeZone: string | undefined): string | null {
  if (!timeZone) return null;
  return TIMEZONE_COUNTRIES[timeZone] ?? null;
}

export function detectCountry(languages: readonly string[]): string {
  for (const language of languages) {
    try {
      const region = new Intl.Locale(language).region;
      if (region && COUNTRY_CODE.test(region)) return region;
    } catch { /* Ignore malformed locale identifiers. */ }
  }
  return 'ZZ';
}

export function detectFallbackCountry(languages: readonly string[], timeZone?: string): DetectedCountry {
  const tzCountry = detectCountryFromTimeZone(timeZone);
  if (tzCountry) return { country: tzCountry, source: 'timezone' };
  const localeCountry = detectCountry(languages);
  if (localeCountry !== 'ZZ') return { country: localeCountry, source: 'locale' };
  return { country: 'ZZ', source: 'unknown' };
}

export async function fetchIpCountry(fetcher: typeof fetch = fetch, timeoutMs = 3500): Promise<string | null> {
  try {
    const response = await fetcher(IP_COUNTRY_URL, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return null;
    const data = await response.json() as { country?: unknown };
    if (typeof data?.country !== 'string') return null;
    const code = data.country.trim().toUpperCase();
    return COUNTRY_CODE.test(code) && code !== 'ZZ' ? code : null;
  } catch { return null; }
}

export function readPlayer(storage: Pick<Storage, 'getItem' | 'setItem'>, languages: readonly string[], random: (bytes: Uint8Array) => Uint8Array = bytes => crypto.getRandomValues(bytes), timeZone?: string): PlayerIdentity | null {
  const fallback = detectFallbackCountry(languages, timeZone).country;
  try {
    const raw = storage.getItem(PLAYER_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<PlayerIdentity>;
      if (typeof saved.token === 'string' && /^[a-f0-9]{64}$/.test(saved.token)) {
        return { token: saved.token, name: typeof saved.name === 'string' ? saved.name.slice(0, 24) : '', country: fallback };
      }
    }
    const token = [...random(new Uint8Array(32))].map(byte => byte.toString(16).padStart(2, '0')).join('');
    const player = { token, name: '', country: fallback };
    storage.setItem(PLAYER_KEY, JSON.stringify(player));
    return player;
  } catch { return null; }
}

export function savePlayer(storage: Pick<Storage, 'setItem'>, player: PlayerIdentity, name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed || [...trimmed].length > 24 || /[\p{Cc}\p{Cf}]/u.test(trimmed)) return false;
  try { storage.setItem(PLAYER_KEY, JSON.stringify({ ...player, name: trimmed })); }
  catch { return false; }
  player.name = trimmed;
  return true;
}

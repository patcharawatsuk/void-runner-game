export const PLAYER_KEY = 'voidrunner.player.v1';
export interface PlayerIdentity { token: string; name: string; country: string }

export function detectCountry(languages: readonly string[]): string {
  for (const language of languages) {
    try {
      const region = new Intl.Locale(language).region;
      if (region && /^[A-Z]{2}$/.test(region)) return region;
    } catch { /* Ignore malformed locale identifiers. */ }
  }
  return 'ZZ';
}

export function readPlayer(storage: Pick<Storage, 'getItem' | 'setItem'>, languages: readonly string[], random: (bytes: Uint8Array) => Uint8Array = bytes => crypto.getRandomValues(bytes)): PlayerIdentity | null {
  try {
    const raw = storage.getItem(PLAYER_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<PlayerIdentity>;
      if (typeof saved.token === 'string' && /^[a-f0-9]{64}$/.test(saved.token)) {
        return { token: saved.token, name: typeof saved.name === 'string' ? saved.name.slice(0, 24) : '', country: detectCountry(languages) };
      }
    }
    const token = [...random(new Uint8Array(32))].map(byte => byte.toString(16).padStart(2, '0')).join('');
    const player = { token, name: '', country: detectCountry(languages) };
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

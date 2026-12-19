import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { defaultTimeZone, detectFallbackCountry, fetchIpCountry, PLAYER_KEY, readPlayer, savePlayer, type CountrySource, type PlayerIdentity } from './PlayerIdentity.ts';

export type CloudStatus = 'unconfigured' | 'loading' | 'ready' | 'starting' | 'saving' | 'saved' | 'offline' | 'rejected';
export interface RunTicket { runId: string }
export interface LeaderboardEntry { name: string; bestscore: number; country: string; played_at: string }
interface PendingResult { ticket: RunTicket; score: number; seconds: number }
const PENDING_KEY = 'voidrunner.pending-result.v1';

function configuredClient(): SupabaseClient | null {
  const url = import.meta.env?.VITE_SUPABASE_URL?.trim();
  const key = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key || key.startsWith('sb_secret_')) return null;
  try { return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }); }
  catch { return null; }
}

export class CloudScores {
  readonly client: SupabaseClient | null;
  readonly player: PlayerIdentity | null;
  best = 0;
  totalPlays: number | null = null;
  status: CloudStatus = 'unconfigured';
  countrySource: CountrySource = 'unknown';
  countryDetecting = false;
  private pending: PendingResult | null = null;
  private readonly storage: Storage | null;
  private readonly listeners = new Set<() => void>();
  private readonly countryPromise: Promise<void>;
  private disposed = false;
  private revision = 0;

  constructor(
    client: SupabaseClient | null = configuredClient(),
    storage?: Storage | null,
    languages: readonly string[] = typeof navigator === 'undefined' ? ['en'] : navigator.languages,
    resolveCountry: () => Promise<string | null> = () => fetchIpCountry(),
    timeZone: string | undefined = defaultTimeZone(),
  ) {
    this.client = client;
    try { this.storage = storage === undefined ? localStorage : storage; } catch { this.storage = null; }
    this.player = this.storage ? readPlayer(this.storage, languages, undefined, timeZone) : null;
    this.countrySource = this.player ? detectFallbackCountry(languages, timeZone).source : 'unknown';
    try {
      const saved = JSON.parse(this.storage?.getItem(PENDING_KEY) ?? 'null') as PendingResult | null;
      if (this.player && saved && typeof saved.ticket?.runId === 'string' && /^[a-f0-9-]{36}$/i.test(saved.ticket.runId) && Number.isSafeInteger(saved.score) && saved.score >= 0 && Number.isFinite(saved.seconds) && saved.seconds >= 0) this.pending = saved;
    } catch { /* Ignore corrupt local pending results; RPC still validates all submissions. */ }
    if (client) {
      this.status = 'loading';
      if (this.player) {
        this.countryDetecting = true;
        this.countryPromise = this.resolveIpCountry(resolveCountry);
      } else {
        this.countryPromise = Promise.resolve();
      }
      queueMicrotask(() => { if (this.pending) void this.retrySave(); else void this.loadBest(); });
    } else {
      this.countryPromise = Promise.resolve();
    }
  }

  private async resolveIpCountry(resolveCountry: () => Promise<string | null>): Promise<void> {
    try {
      const raw = await resolveCountry();
      if (this.disposed || !this.player || typeof raw !== 'string') return;
      const code = raw.trim().toUpperCase();
      if (/^[A-Z]{2}$/.test(code) && code !== 'ZZ') {
        this.player.country = code;
        this.countrySource = 'ip';
        try { this.storage?.setItem(PLAYER_KEY, JSON.stringify(this.player)); } catch { /* Storage may be blocked. */ }
      }
    } catch { /* Fall back to timezone or browser locale country. */ }
    finally {
      this.countryDetecting = false;
      this.emit();
    }
  }

  get hasPending(): boolean { return this.client !== null && this.pending !== null; }
  get busy(): boolean { return this.status === 'starting' || this.status === 'saving'; }

  setName(name: string): boolean {
    return !!this.player && !!this.storage && savePlayer(this.storage, this.player, name);
  }

  subscribe(callback: () => void): () => void { this.listeners.add(callback); return () => this.listeners.delete(callback); }
  private emit(): void { if (!this.disposed) this.listeners.forEach(listener => listener()); }

  private async invoke(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.client) throw new Error('unconfigured');
    const { data, error } = await this.client.rpc('flight_score', args).abortSignal(AbortSignal.timeout(12000));
    if (error || !data || typeof data !== 'object') throw new Error('rpc-failed');
    return data as Record<string, unknown>;
  }

  private acceptSummary(data: Record<string, unknown>): void {
    if (!Number.isSafeInteger(data.bestScore) || (data.bestScore as number) < 0 || !Number.isSafeInteger(data.totalPlays) || (data.totalPlays as number) < 0) throw new Error('invalid-summary');
    this.best = Math.max(this.best, data.bestScore as number);
    this.totalPlays = Math.max(this.totalPlays ?? 0, data.totalPlays as number);
  }

  async loadBest(): Promise<void> {
    if (!this.client || this.busy || this.disposed) return;
    const revision = this.revision;
    try {
      const data = await this.invoke({ p_action: 'summary', p_player_token: this.player?.token ?? null });
      if (this.disposed || revision !== this.revision) return;
      this.acceptSummary(data);
      this.status = this.pending ? 'rejected' : 'ready';
    } catch {
      if (this.disposed || revision !== this.revision) return;
      this.status = this.pending ? 'rejected' : 'offline';
    }
    this.emit();
  }

  async leaderboard(offset: number): Promise<{ entries: LeaderboardEntry[]; totalPlayers: number }> {
    const data = await this.invoke({ p_action: 'leaderboard', p_offset: offset });
    if (!Array.isArray(data.entries) || !Number.isSafeInteger(data.totalPlayers) || (data.totalPlayers as number) < 0) throw new Error('invalid-board');
    const valid = data.entries.every(entry => entry && typeof entry.name === 'string' && Number.isSafeInteger(entry.bestscore) && entry.bestscore >= 0 && typeof entry.country === 'string' && typeof entry.played_at === 'string');
    if (!valid) throw new Error('invalid-board');
    return { entries: data.entries as LeaderboardEntry[], totalPlayers: data.totalPlayers as number };
  }

  async startRun(): Promise<RunTicket | null> {
    if (!this.client || !this.player?.name || this.pending || this.busy || this.disposed) return null;
    this.revision++;
    this.status = 'starting'; this.emit();
    try {
      await this.countryPromise;
      if (this.disposed || !this.player) return null;
      const data = await this.invoke({ p_action: 'start', p_player_token: this.player.token, p_name: this.player.name, p_country: this.player.country });
      if (this.disposed) return null;
      if (typeof data.runId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(data.runId)) throw new Error('invalid-run');
      this.status = 'ready'; this.emit();
      return { runId: data.runId };
    } catch { if (!this.disposed) { this.status = 'offline'; this.emit(); } return null; }
  }

  async finishRun(ticket: RunTicket | null, score: number, activeSeconds: number): Promise<void> {
    if (!ticket || !this.player || this.disposed || this.pending) return;
    this.pending = { ticket, score: Math.floor(score), seconds: activeSeconds };
    try { this.storage?.setItem(PENDING_KEY, JSON.stringify(this.pending)); } catch { /* Retry remains available in memory. */ }
    await this.retrySave();
  }

  async retrySave(): Promise<void> {
    if (!this.pending || !this.player || this.busy || this.disposed) return;
    this.revision++;
    const pending = this.pending;
    this.status = 'saving'; this.emit();
    try {
      const data = await this.invoke({ p_action: 'finish', p_player_token: this.player.token, p_run_id: pending.ticket.runId, p_score: pending.score, p_active_seconds: pending.seconds });
      if (this.disposed) return;
      this.acceptSummary(data);
      this.pending = null;
      try { this.storage?.removeItem(PENDING_KEY); } catch { /* An idempotent retry after reload is harmless. */ }
      this.status = 'saved';
    } catch { if (!this.disposed) this.status = 'rejected'; }
    this.emit();
  }

  discardPending(): void {
    if (this.busy) return;
    this.pending = null;
    try { this.storage?.removeItem(PENDING_KEY); } catch { /* Local storage may be blocked. */ }
    this.status = this.client ? 'ready' : 'unconfigured'; this.emit();
  }

  dispose(): void { this.disposed = true; this.listeners.clear(); }
}

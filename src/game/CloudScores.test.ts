import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { CloudScores } from './CloudScores.ts';
import { detectCountry, detectCountryFromTimeZone, detectFallbackCountry, fetchIpCountry, readPlayer, savePlayer } from './PlayerIdentity.ts';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function storage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } } as Storage;
}
function setup(
  store = storage(),
  resolveCountry: () => Promise<string | null> = async () => null,
  languages: readonly string[] = ['th-TH'],
  timeZone = 'Etc/UTC',
) {
  let response: (body: Record<string, unknown>) => Promise<Record<string, unknown>> = async body => body.p_action === 'start' ? { runId: '11111111-1111-4111-8111-111111111111' } : { bestScore: 120, totalPlays: 5 };
  const calls: Record<string, unknown>[] = [];
  const client = { rpc(name: string, args: Record<string, unknown>) {
    assert.equal(name, 'flight_score'); calls.push(args);
    return { abortSignal: async () => ({ data: await response(args), error: null }) };
  } } as unknown as SupabaseClient;
  const cloud = new CloudScores(client, store, languages, resolveCountry, timeZone);
  return { cloud, calls, store, respond(fn: typeof response) { response = fn; } };
}

test('browser identity persists independently of duplicate names and locale is only a region hint', () => {
  const store = storage();
  const a = readPlayer(store, ['th-TH'])!;
  assert.match(a.token, /^[a-f0-9]{64}$/);
  assert.equal(savePlayer(store, a, '  Pilot  '), true);
  assert.equal(readPlayer(store, ['en-US'])?.token, a.token);
  assert.equal(readPlayer(store, ['en-US'])?.name, 'Pilot');
  assert.equal(savePlayer(store, a, '   '), false);
  assert.equal(savePlayer(store, a, 'a'.repeat(25)), false);
  assert.notEqual(readPlayer(storage(), ['th-TH'])?.token, a.token);
  assert.equal(detectCountry(['en']), 'ZZ');
  assert.equal(detectCountry(['invalid_locale', 'th-TH']), 'TH');
  assert.equal(detectCountry(['es-419']), 'ZZ');
  assert.equal(detectCountryFromTimeZone('Asia/Bangkok'), 'TH');
  assert.equal(detectCountryFromTimeZone('Asia/Saigon'), 'VN');
  assert.equal(detectCountryFromTimeZone('Etc/UTC'), null);
  assert.deepEqual(detectFallbackCountry(['en-US'], 'Asia/Bangkok'), { country: 'TH', source: 'timezone' });
  assert.deepEqual(detectFallbackCountry(['en-US'], 'Etc/UTC'), { country: 'US', source: 'locale' });
  assert.deepEqual(detectFallbackCountry(['en'], 'Etc/UTC'), { country: 'ZZ', source: 'unknown' });
});

test('fetchIpCountry validates API responses and fails closed to null', async () => {
  const jsonResponse = (body: unknown, ok = true) => new Response(JSON.stringify(body), { status: ok ? 200 : 500 });
  assert.equal(await fetchIpCountry(async () => jsonResponse({ ip: '1.2.3.4', country: 'th' })), 'TH');
  assert.equal(await fetchIpCountry(async () => jsonResponse({ country: ' ZZ ' })), null);
  assert.equal(await fetchIpCountry(async () => jsonResponse({ country: 'THA' })), null);
  assert.equal(await fetchIpCountry(async () => jsonResponse({ country: 'TH' }, false)), null);
  assert.equal(await fetchIpCountry(async () => { throw new Error('blocked'); }), null);
});

test('startRun waits for IP country lookup and falls back to timezone or locale on failure', async () => {
  let finishLookup!: (value: string | null) => void;
  const ipLookup = new Promise<string | null>(resolve => { finishLookup = resolve; });
  const fromIp = setup(storage(), () => ipLookup, ['en-US'], 'Etc/UTC');
  assert.equal(fromIp.cloud.countryDetecting, true);
  assert.equal(fromIp.cloud.player?.country, 'US');
  fromIp.cloud.setName('Pilot');
  const startPromise = fromIp.cloud.startRun();
  await tick();
  assert.equal(fromIp.calls.some(c => c.p_action === 'start'), false);
  finishLookup('TH');
  await startPromise;
  assert.equal(fromIp.cloud.countryDetecting, false);
  assert.equal(fromIp.cloud.countrySource, 'ip');
  assert.equal(fromIp.cloud.player?.country, 'TH');
  assert.equal(fromIp.calls.find(c => c.p_action === 'start')?.p_country, 'TH');
  fromIp.cloud.dispose();

  const fallback = setup(storage(), async () => { throw new Error('offline'); }, ['en-US'], 'Asia/Bangkok');
  await tick();
  fallback.cloud.setName('Pilot');
  await fallback.cloud.startRun();
  assert.equal(fallback.cloud.countrySource, 'timezone');
  assert.equal(fallback.calls.find(c => c.p_action === 'start')?.p_country, 'TH');
  fallback.cloud.dispose();
});

test('unconfigured or blocked storage never claims an online run', async () => {
  const cloud = new CloudScores(null, null, ['en']);
  assert.equal(cloud.status, 'unconfigured');
  assert.equal(await cloud.startRun(), null);
  assert.equal(cloud.setName('Pilot'), false);
  await cloud.finishRun(null, 99999, 10);
  assert.equal(cloud.best, 0);
});

test('anonymous RPC submits one run and accepts server best/count without auth', async () => {
  const { cloud, calls, respond } = setup(); await tick();
  assert.equal(cloud.setName('Pilot'), true);
  const ticket = await cloud.startRun();
  respond(async () => ({ bestScore: 900, totalPlays: 6 }));
  await cloud.finishRun(ticket, 900.7, 30.5);
  assert.equal(cloud.best, 900); assert.equal(cloud.totalPlays, 6);
  assert.equal(cloud.status, 'saved'); assert.equal(cloud.hasPending, false);
  assert.deepEqual(calls.map(c => c.p_action), ['summary', 'start', 'finish']);
  assert.equal(calls[2].p_score, 900);
  assert.equal(calls[2].p_player_token, cloud.player?.token);
  cloud.dispose();
});

test('network failure retains the same run for retry and blocks new runs until resolved', async () => {
  const { cloud, calls, respond } = setup(); await tick();
  cloud.setName('Pilot'); const ticket = await cloud.startRun();
  respond(async () => { throw new Error('network'); });
  await cloud.finishRun(ticket, 900, 30);
  assert.equal(cloud.status, 'rejected'); assert.equal(cloud.best, 120);
  assert.equal(cloud.hasPending, true);
  assert.equal(await cloud.startRun(), null);
  respond(async () => ({ bestScore: 900, totalPlays: 6 }));
  await cloud.retrySave();
  const finishes = calls.filter(c => c.p_action === 'finish');
  assert.deepEqual(finishes[0], finishes[1]);
  assert.equal(cloud.totalPlays, 6); assert.equal(cloud.hasPending, false);
  cloud.dispose();
});

test('pending result survives reload and is retried with its original identity', async () => {
  const a = setup(); await tick(); a.cloud.setName('Pilot');
  const ticket = await a.cloud.startRun();
  a.respond(async () => { throw new Error('network'); });
  await a.cloud.finishRun(ticket, 30, 2); a.cloud.dispose();
  const b = setup(a.store); await tick();
  assert.equal(b.calls[0].p_action, 'finish');
  assert.equal(b.calls[0].p_run_id, ticket?.runId);
  assert.equal(b.calls[0].p_player_token, a.cloud.player?.token);
  assert.equal(b.cloud.hasPending, false); b.cloud.dispose();
});

test('leaderboard requests public pagination without sending browser secret', async () => {
  const { cloud, calls, respond } = setup(); await tick();
  respond(async () => ({ entries: [{ name: '<img>', bestscore: 50, country: 'ZZ', played_at: '2026-12-18T00:00:00Z' }], totalPlayers: 21 }));
  const page = await cloud.leaderboard(20);
  assert.equal(page.entries[0].name, '<img>');
  assert.deepEqual(calls.at(-1), { p_action: 'leaderboard', p_offset: 20 }); cloud.dispose();
});

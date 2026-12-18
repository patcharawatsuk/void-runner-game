import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';

// Use only a disposable database: the suite resets both application tables.
const database = process.env.FLIGHT_TEST_DATABASE_URL;
const first = 'a'.repeat(64);
const second = 'b'.repeat(64);
const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;
const rpc = (action: string, extras = '', token: string | null = first) =>
  `select public.flight_score(p_action => ${quote(action)}, p_player_token => ${token === null ? 'null' : quote(token)}${extras});`;
const client = (sql: string, role = 'anon') => `set role ${role}; ${sql}`;

function execute(sql: string, success = true): string {
  const result = spawnSync('psql', [database!, '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', sql], { encoding: 'utf8' });
  if (success) assert.equal(result.status, 0, result.stderr);
  else assert.notEqual(result.status, 0, 'Expected SQL to fail');
  return success ? result.stdout.trim() : result.stderr;
}

function concurrent(sql: string): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn('psql', [database!, '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', client(sql)]);
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { output += data; });
    child.on('error', reject);
    child.on('close', code => resolve({ code, output }));
  });
}

const startSql = (token = first, name = 'นักบิน ✨', country = 'TH') =>
  rpc('start', `, p_name => ${quote(name)}, p_country => ${quote(country)}`, token);
function start(token = first, name = 'นักบิน ✨', country = 'TH'): string {
  execute(`update public.player_scores set run_started_at = clock_timestamp() - interval '3 seconds'
    where player_token_hash = extensions.digest(${quote(token)}, 'sha256')`);
  return JSON.parse(execute(client(startSql(token, name, country)))).runId;
}
const finish = (run: string, score = '200', time = '1', token = first) =>
  rpc('finish', `, p_run_id => '${run}', p_score => ${score}, p_active_seconds => ${time}`, token);
const summary = (token: string | null = first) => JSON.parse(execute(client(rpc('summary', '', token))));
const leaderboard = (offset = 0) => JSON.parse(execute(client(rpc('leaderboard', `, p_offset => ${offset}`, null))));
function reset() {
  execute('truncate public.player_scores; update public.game_stats set total_plays = 0;');
}

test('anonymous RPC database integration', { skip: !database }, async t => {
  reset();
  try {
    await t.test('RLS and grants deny all client table access, with public read RPCs only', () => {
      assert.deepEqual(summary(null), { bestScore: 0, totalPlays: 0 });
      assert.deepEqual(leaderboard(), { entries: [], totalPlayers: 0 });
      assert.equal(execute("select count(*) from pg_tables where schemaname = 'public'"), '2');
      assert.equal(execute("select count(*) from pg_class where oid in ('public.player_scores'::regclass, 'public.game_stats'::regclass) and relrowsecurity"), '2');
      assert.equal(execute("select count(*) from pg_policies where schemaname = 'public'"), '0');
      assert.equal(execute("select count(*) from pg_proc p, lateral aclexplode(p.proacl) a where p.oid = 'public.flight_score(text,text,text,text,uuid,bigint,double precision,integer)'::regprocedure and a.grantee = 0"), '0');
      for (const role of ['anon', 'authenticated']) {
        assert.deepEqual(JSON.parse(execute(client(rpc('summary', '', null), role))), summary(null));
        for (const table of ['player_scores', 'game_stats']) {
          const column = table === 'player_scores' ? 'name' : 'total_plays';
          for (const operation of [
            `select * from public.${table}`, `insert into public.${table} default values`,
            `update public.${table} set ${column} = ${column}`, `delete from public.${table}`,
            `truncate public.${table}`,
          ]) assert.match(execute(client(operation, role), false), /permission denied/);
          // Even an accidental future grant must not bypass the no-policy RLS boundary.
          assert.equal(execute(`begin; grant select on public.${table} to ${role}; set local role ${role}; select count(*) from public.${table};`), '0');
        }
      }
    });

    await t.test('validates secrets, Unicode names and ISO country without identifying by name', () => {
      assert.match(execute(client(rpc('unknown')), false), /Invalid action/);
      for (const token of [null, '', 'a'.repeat(63), 'A'.repeat(64), 'g'.repeat(64)]) {
        assert.match(execute(client(rpc('start', ", p_name => 'Pilot'", token)), false), /[Pp]layer token/);
      }
      for (const name of ['', ' \t\n\u00a0 ', 'a'.repeat(25), 'bad\nname']) {
        assert.match(execute(client(startSql(first, name)), false), /Name must contain/);
      }
      for (const country of ['th', 'USA', '00']) {
        assert.match(execute(client(startSql(first, 'Pilot', country)), false), /Invalid country/);
      }
      const firstRun = start(first, '\u00a0 นักบิน ✨ \u3000');
      const secondRun = start(second);
      assert.deepEqual(leaderboard(), { entries: [], totalPlayers: 0 });
      assert.match(execute(client(startSql()), false), /Wait before starting/);
      execute(client(finish(firstRun, '0', '0')));
      execute(client(finish(secondRun, '0', '0', second)));
      const board = leaderboard();
      assert.equal(board.totalPlayers, 2);
      assert.ok(board.entries.every((entry: { name: string }) => entry.name === 'นักบิน ✨'));
      assert.equal(execute('select count(distinct player_token_hash) from public.player_scores'), '2');
      const unknown = 'c'.repeat(64);
      const unknownRun = JSON.parse(execute(client(rpc('start', ", p_name => 'Unknown'", unknown), 'authenticated'))).runId;
      execute(client(finish(unknownRun, '0', '0', unknown)));
      assert.equal(leaderboard().entries.find((entry: { name: string }) => entry.name === 'Unknown').country, 'ZZ');
      const nonIsoRun = start(unknown, 'Non-ISO', 'XK');
      execute(client(finish(nonIsoRun, '0', '0', unknown)));
      assert.equal(leaderboard().entries.find((entry: { name: string }) => entry.name === 'Non-ISO').country, 'ZZ');
    });

    await t.test('foreign run IDs cannot target another player and rejected submissions do not count', () => {
      reset();
      const run = start();
      start(second);
      assert.match(execute(client(finish(run, '200', '1', second)), false), /Run unavailable/);
      assert.match(execute(client(finish(run, '200', '1', 'c'.repeat(64))), false), /Run unavailable/);
      for (const [score, seconds] of [
        ['-1', '1'], ['20001', '1'], ['1', "'NaN'"], ['1', "'Infinity'"], ['1', "'-Infinity'"],
        ['1', '-1'], ['1', '86401'], ['1', '60'], ['null', '1'], ['1', 'null'],
      ]) {
        assert.match(execute(client(finish(run, score, seconds)), false), /Invalid run|Run, score/);
      }
      // PostgREST supplies p_score as bigint; malformed integer strings are rejected on input.
      assert.match(execute(client(finish(run, "'1.5'")), false), /invalid input syntax/);
      assert.deepEqual(summary(), { bestScore: 0, totalPlays: 0 });
      assert.equal(execute(`select active_run_id from public.player_scores where player_token_hash = extensions.digest('${first}', 'sha256')`), run);
      assert.deepEqual(JSON.parse(execute(client(finish(run, '20000', '1')))), { bestScore: 20000, totalPlays: 1 });
      assert.equal(summary(second).bestScore, 0);
    });

    await t.test('duplicate finishes are idempotent, including concurrent retries and altered scores', async () => {
      reset();
      const run = start();
      const results = await Promise.all([concurrent(finish(run)), concurrent(finish(run))]);
      assert.ok(results.every(result => result.code === 0), JSON.stringify(results));
      assert.deepEqual(summary(), { bestScore: 200, totalPlays: 1 });
      assert.deepEqual(JSON.parse(execute(client(finish(run, '10000', '0')))), { bestScore: 200, totalPlays: 1 });
      const next = start();
      execute(client(finish(run, '9999', '0')));
      assert.deepEqual(summary(), { bestScore: 200, totalPlays: 1 });
      execute(client(finish(next, '0', '0')));
      assert.deepEqual(summary(), { bestScore: 200, totalPlays: 2 });
      assert.match(execute(client(finish(run)), false), /Run unavailable/);
    });

    await t.test('simultaneous distinct players increment atomically; best scores never decrease', async () => {
      reset();
      const players = Array.from({ length: 8 }, (_, index) => (index + 1).toString(16).padStart(64, '0'));
      const runs = players.map(token => start(token));
      const results = await Promise.all(players.map((token, index) => concurrent(finish(runs[index]!, `${index * 10}`, '0', token))));
      assert.ok(results.every(result => result.code === 0), JSON.stringify(results));
      assert.equal(summary(null).totalPlays, 8);
      for (let index = 0; index < players.length; index++) assert.equal(summary(players[index]!).bestScore, index * 10);
      const token = players[7]!;
      execute(client(finish(start(token), '1', '0', token)));
      assert.deepEqual(summary(token), { bestScore: 70, totalPlays: 9 });
    });

    await t.test('counter failure rolls back run consumption and best-score changes', () => {
      reset();
      const run = start();
      execute('update public.game_stats set total_plays = 9223372036854775807');
      assert.match(execute(client(finish(run)), false), /bigint out of range/);
      assert.equal(execute(`select bestscore from public.player_scores where active_run_id = '${run}'`), '0');
      execute('update public.game_stats set total_plays = 0');
      assert.deepEqual(JSON.parse(execute(client(finish(run)))), { bestScore: 200, totalPlays: 1 });
    });

    await t.test('new starts invalidate old runs; expiry and wall-clock slack are enforced', () => {
      reset();
      const old = start(), current = start();
      assert.match(execute(client(finish(old)), false), /Run unavailable/);
      execute(`update public.player_scores set run_started_at = clock_timestamp() - interval '25 hours'`);
      assert.match(execute(client(finish(current)), false), /Run unavailable/);
      const recent = start();
      assert.match(execute(client(finish(recent, '1', '3')), false), /Invalid run duration/);
      assert.equal(summary().totalPlays, 0);
      execute(client(finish(recent, '1', '2')));
      assert.equal(summary().totalPlays, 1);
    });

    await t.test('ranking is deterministic, paginated by 20, bounded and contains only public fields', () => {
      reset();
      execute(`insert into public.player_scores (player_token_hash, name, country, bestscore, played_at, last_completed_run_id)
        select extensions.digest(lpad(i::text, 64, '0'), 'sha256'), 'Pilot ' || i, 'ZZ', i % 4,
          '2026-01-01'::timestamptz, gen_random_uuid() from generate_series(1, 25) i`);
      start(first, 'Unfinished');
      const firstPage = leaderboard(), secondPage = leaderboard(20);
      assert.equal(firstPage.totalPlayers, 25);
      assert.equal(firstPage.entries.length, 20);
      assert.equal(secondPage.entries.length, 5);
      const all = [...firstPage.entries, ...secondPage.entries];
      assert.equal(new Set(all.map(entry => entry.name)).size, 25);
      assert.ok(all.every((entry, index) => index === 0 || entry.bestscore <= all[index - 1].bestscore));
      assert.ok(all.every(entry => Object.keys(entry).sort().join(',') === 'bestscore,country,name,played_at'));
      assert.deepEqual(leaderboard(), firstPage);
      assert.match(execute(client(rpc('leaderboard', ', p_offset => -1', null)), false), /Invalid leaderboard offset/);
      assert.match(execute(client(rpc('leaderboard', ', p_offset => null', null)), false), /Invalid leaderboard offset/);
      assert.deepEqual(leaderboard(2147483647).entries, []);
      assert.deepEqual(summary(null), { bestScore: 0, totalPlays: 0 });
    });
  } finally {
    reset();
  }
});

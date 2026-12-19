# Anonymous leaderboard (Supabase SQL RPC)

No sign-in, Supabase Auth user, Edge Function, or server secret is needed. Apply one migration to create exactly two application tables and the `public.flight_score` RPC. The browser uses the project's public publishable key; direct table access is disabled.

## Setup

1. Create a Supabase project. Run `migrations/20261218000000_flight_scores.sql` in its SQL Editor as the database owner. Alternatively, link a configured Supabase CLI project and run `supabase db push`. Review pending migrations first. This is the **initial, not previously deployed** migration; it does not drop unrelated objects. Do not run it again against tables already created by this migration.
2. The migration installs `pgcrypto` into `extensions` when absent. Supabase normally already has it there; if a customized project installed it elsewhere, reconcile its schema before applying the migration. Do not move a shared extension without checking other consumers.
3. Configure the frontend and restart Vite. Set `PORT=5188` for both `npm run dev` and `npm run preview`; the project uses a strict port and exits instead of silently selecting another if it's occupied. Set the Supabase variables shown in the root `.env.example` file. **Never put a Supabase secret/service-role key in the browser.** No Auth provider, redirect URL, function deployment, or Edge origin secret needs configuration.
4. The included frontend automatically creates a browser secret once using 32 cryptographically random bytes encoded as **64 lowercase hexadecimal characters**, and persists it locally. It uses `crypto.getRandomValues`, not `Math.random`. Keep this token out of URLs, leaderboard entries, analytics, console logs, and error reports. Send it only to the configured Supabase RPC over HTTPS.

## RPC contract

```sql
public.flight_score(
  p_action text,
  p_player_token text default null,
  p_name text default null,
  p_country text default null,
  p_run_id uuid default null,
  p_score bigint default null,
  p_active_seconds double precision default null,
  p_offset integer default 0
) returns jsonb
```

Use `supabase.rpc('flight_score', parameters)`, not `.from('player_scores')` or an Edge URL. Supabase JS returns `{ data, error }` around the following JSON results:

| `p_action` | Parameters | `data` |
| --- | --- | --- |
| `summary` | Optional `p_player_token` | `{totalPlays, bestScore}`; best is zero without a token or before a submitted score |
| `leaderboard` | Optional `p_offset` | `{entries: [{name, bestscore, country, played_at}], totalPlayers}` |
| `start` | `p_player_token`, `p_name`, optional `p_country` | `{runId}` |
| `finish` | `p_player_token`, `p_run_id`, `p_score`, `p_active_seconds` | `{bestScore, totalPlays}` |

```typescript
const { data, error } = await supabase.rpc('flight_score', {
  p_action: 'start',
  p_player_token: playerToken,
  p_name: displayName,
  p_country: detectedCountry ?? 'ZZ',
});
```

- Names are Unicode-whitespace-trimmed, 1–24 PostgreSQL characters (code points, not grapheme clusters); control characters are rejected. Names need not be unique. Always render them as text, never HTML.
- Country accepts an uppercase ISO 3166-1 alpha-2 code, or `ZZ` for unknown. Omitted/null country becomes `ZZ`; well-formed uppercase two-letter hints outside ISO (for example `XK`) normalize to `ZZ`. Malformed/lowercase values are rejected. The frontend detects country from IP via `https://api.country.is/` (when Supabase is configured) with fallback to timezone and browser locale. It is still a client-supplied value that can differ behind VPN/proxy; the server cannot verify it.
- Leaderboard pages contain at most **20** rows. Offset must be a nonnegative PostgreSQL integer (0–2,147,483,647); there is no smaller application cap. Sort is best score descending, then server `played_at` ascending, then a hidden deterministic tie-breaker. No private column is returned. Separate pages are live queries, not a frozen snapshot, so concurrent score changes can move rows between pages.
- Leaderboard entries and `totalPlayers` include only tokens with at least one accepted finish; abandoned starts never appear, while completed zero-score runs do. `played_at` initially records registration internally and subsequently the last accepted finish, including a finish below the personal best; renaming/restarting alone does not change it.
- `start` creates or updates the profile and replaces its single active run. Starts for one token must be at least **2 seconds** apart (`PT429` otherwise); the client should wait/retry rather than discard its secret. Starting does **not** increment plays. A replaced unfinished run cannot later finish.
- Call `finish` only on **death or explicit exit**, including a zero-score, zero-active-second exit. Escape is pause, not exit: pausing, backgrounding, resuming, opening the menu, and starting do not count. Active seconds exclude paused/background time; use `Math.floor(score)` for integer scores. Do not upload old local records as new runs.
- Each accepted finish increments the global total **once**, atomically with updating the monotonic best. Validation errors do not consume a run or increment the total. All timestamps are generated on the server.
- A repeated finish of the **last completed run** succeeds without changing its score, timestamp, or count, even if the retry carries a different score. Return values are the current best/global count, not a cached historical response. Replay still needs token, run ID, score and active-seconds fields.
- The last completed ID survives the next `start`, allowing a pending retry while a new run is active at the API level. Once another run finishes, the older ID is no longer retained and returns `PT409`; it still cannot increment again. The frontend persists pending results, retries the same run ID, and blocks new starts until the pending result is resolved. There is no historical runs table.
- One token has one active run across tabs; starting in another tab invalidates the older active run. A lost `start` response cannot be recovered by retrying as the same run: after the two-second cooldown, a new start replaces it.
- Runs expire after **24 hours of server wall time**, including pauses. Active seconds must be finite, nonnegative, at most 86,400, and at most wall elapsed plus **2 seconds**. Instantaneous exits with zero active time are valid.
- RPC errors use standard Supabase/PostgREST error objects, not a custom Edge envelope. Codes are `PT400` for invalid data, `PT409` for missing/foreign/replaced/expired runs, and `PT429` for rapid starts (HTTP 400/409/429). Invalid SQL argument types can also be rejected by PostgreSQL before function execution. Never show raw request arguments or tokens in error UI.

## Data and access rules

`public.player_scores` stores public `name`, `bestscore`, `country`, `played_at`, and internal `player_token_hash` (SHA-256 primary key), `active_run_id`, `run_started_at`, `last_completed_run_id`. `public.game_stats` has one enforced singleton row with `total_plays`. There are exactly two app tables, no Auth references, and no run history.

Both tables have RLS enabled, no client policies, and **all direct privileges revoked from `PUBLIC`, `anon`, and `authenticated`**. This includes reads of even the public columns: use the RPC. `flight_score` is `SECURITY DEFINER`, pins an empty search path, and qualifies table/extension references. Execute is revoked from `PUBLIC` and granted only to the two browser roles (in addition to the owning administrator). Mutations acquire the token-derived player-row lock before updating the singleton counter, so concurrent duplicate finishes and distinct players cannot lose or duplicate increments.

Only the SHA-256 hash is stored, and neither it nor the raw token is ever returned. The raw secret is not a selectable identifier; knowing a name or run UUID does not authorize modifying another row. Possessing the secret does authorize changing that profile and submitting runs. Administrators retain privileged database access; this is isolation from other browser clients, not encryption from the database owner.

### Identity and abuse limitations

- This is **browser-secret continuity, not identity verification**. Identical names are allowed and do not identify a person. Losing/clearing the token loses access to that record; a new token creates another player. There is no password recovery or automatic cross-device identity/synchronization.
- Anyone with access to the browser's storage (including injected script or a shared-device user) can use its token. Do not expose it or add third-party scripts casually. Profile names and country hints are public and unverified.
- Total plays means accepted death/exit submissions, not unique visitors or guaranteed real gameplay. Offline exits, browser crashes, expired/replaced runs, and requests never delivered cannot be guaranteed to count. A client that can call `finish` can fabricate an exit; no server simulation verifies it.
- The per-token cooldown is not global abuse prevention. A caller can mint more tokens, create profiles, and submit fabricated in-ceiling results. Production traffic may require infrastructure rate limiting, monitoring, moderation, and retention policy. The singleton counter intentionally serializes accepted finishes and may become a throughput bottleneck at large scale.

## Conservative score ceiling

SQL enforces:

$$
\mathrm{score} \le \left\lfloor 10{,}000 + 10{,}000\,\mathrm{activeSeconds} \right\rfloor
$$

This preserves the existing v2 allowance: up to roughly 1,260 travel points/second (105 speed, 2.5 warp, multiplier 8, distance factor 0.6), 2,680 field/core points/second, 3,334 hypothetical shot/combo points/second, and a 500-point/second completion allowance total under 7,800. Rounding to 10,000 plus a 10,000-point burst buffer avoids rejecting ordinary scoring spikes. Revisit this bound when scoring rates change.

**This is not anti-cheat.** A modified client can wait plausible wall time and forge a score within the ceiling. Secret ownership, locks, timing, and replay protection prevent cross-player updates and duplicate accounting, not fabricated gameplay. Stronger guarantees require authoritative simulation or validated event replay.

## Leaderboard presentation

The bilingual UI uses an original space-themed layout: three equal rank cards highlight the top three on the first page, followed by the full paginated table. Cards are hidden while loading, on errors, when empty, and on subsequent pages. No sample scores are stored or shown in production. Names are rendered with `textContent`. Main copy is 16–18px, leaderboard headings 28–42px, and highlighted scores 28–38px, with vertically stacked cards on narrow screens.

## Validation

Requires Node with TypeScript stripping, `psql`, and PostgreSQL with `pgcrypto`; no workspace dependency additions are needed. Tests skip unless `FLIGHT_TEST_DATABASE_URL` is set. **Only use an isolated disposable database: the suite truncates player scores, resets totals, and modifies run timestamps. Never run it against a live Supabase project.**

For an empty disposable plain PostgreSQL cluster, the bootstrap creates only `anon`/`authenticated` roles; it must not run on Supabase or a shared cluster:

```bash
psql "$FLIGHT_TEST_DATABASE_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/tests/bootstrap.sql \
  -f supabase/migrations/20261218000000_flight_scores.sql
FLIGHT_TEST_DATABASE_URL="$FLIGHT_TEST_DATABASE_URL" \
  node --experimental-strip-types --test supabase/tests/database.test.ts
```

Coverage includes actual anon/authenticated table denials and no-policy RLS, public RPC permissions, secret/name/country validation, cross-player run rejection, hidden-column filtering, stable 20-row paging, replay and concurrent finishes, atomic counter failure rollback, monotonic best, zero-duration exits, timing slack, expiry, and score ceiling. Deployed smoke testing remains necessary: use two fresh browser secrets, finish/retry one run, verify exactly one count increase, verify the other secret cannot finish it, and inspect leaderboard results for public fields only. These files do not deploy to a project automatically.

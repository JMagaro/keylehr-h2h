'use client';

/**
 * Playoff Machine — pick a winner for each remaining regular-season game and watch the
 * playoff seeding recompute live. No scores needed: `computeConferenceSeeds` accepts a
 * hypothetical result with just a `winnerOwnerSeasonId`, so this reuses the exact same
 * pure, DB-decoupled engine the live Playoff Picture uses — entirely client-side, no
 * round trip per pick. Picks are in-memory only; nothing here is ever saved.
 *
 * Because a hypothetical pick never invents points (`homePoints`/`awayPoints` stay
 * `null`), a tie in the simmed standings is always broken by each owner's REAL Points
 * For to date — never a fabricated score. That's also why `gameProbabilities` and the
 * win%/PF autofill strategies are computed once server-side from `currentStandings`
 * rather than recomputed per pick: neither depends on which picks are made.
 */
import { useMemo, useState } from 'react';
import { ListChecks } from 'lucide-react';

import { EmptyState } from '@/components/empty-state';
import { Badge } from '@/components/badge';
import { TeamLogo } from '@/components/team-logo';
import { Table, THead, TBody, TR, TH, TD } from '@/components/data-table';
import { cn, formatPoints } from '@/lib/utils';
import { computeConferenceSeedsFull } from '@/lib/standings';
import type {
  Conference,
  MatchupResult,
  OwnerEntry,
  RankingOptions,
  SeededOwner,
  StandingRow,
} from '@/lib/standings';
import { buildTieGroups } from '@/lib/standings/tie-groups';
import type { MachineData, MachineGame } from '@/lib/odds/corner-query';

const CONFERENCES: Conference[] = ['AFC', 'NFC'];

/** How many spots past the playoff cutoff to show as "in contention" (e.g. seeds 8-10
 *  when `teamsPerConference` is 7) — enough to see who's lurking without listing the
 *  whole conference. */
const CONTENTION_EXTRA = 3;

function gameKey(week: number, home: number, away: number) {
  return `${week}:${home}:${away}`;
}

type AutofillStrategy = 'winprob' | 'winpct' | 'pf' | 'home' | 'away';

const AUTOFILL_OPTIONS: { value: AutofillStrategy; label: string }[] = [
  { value: 'winprob', label: 'Win probability (favorite)' },
  { value: 'winpct', label: "Current win %" },
  { value: 'pf', label: 'Points For (average)' },
  { value: 'home', label: 'Home team' },
  { value: 'away', label: 'Away team' },
];

/** Resolve one autofill strategy to a winner for one game. Record-based strategies read
 *  `currentStandings` (real, pick-independent); `winprob` reads the precomputed model. */
function autofillWinner(
  strategy: AutofillStrategy,
  g: MachineGame,
  gameProbabilities: MachineData['gameProbabilities'],
  standingsById: Map<number, StandingRow>,
): number {
  const { homeOwnerSeasonId: home, awayOwnerSeasonId: away } = g;
  if (strategy === 'home') return home;
  if (strategy === 'away') return away;

  if (strategy === 'winprob') {
    const homeProb = gameProbabilities[gameKey(g.week, home, away)] ?? 0.5;
    return homeProb >= 0.5 ? home : away;
  }

  const homeRow = standingsById.get(home);
  const awayRow = standingsById.get(away);

  if (strategy === 'winpct') {
    const homePct = homeRow?.winPct ?? 0;
    const awayPct = awayRow?.winPct ?? 0;
    if (homePct !== awayPct) return homePct > awayPct ? home : away;
    // Still tied on win% — fall back to actual Points For to date, then home.
    if ((homeRow?.pointsFor ?? 0) !== (awayRow?.pointsFor ?? 0)) {
      return (homeRow?.pointsFor ?? 0) > (awayRow?.pointsFor ?? 0) ? home : away;
    }
    return home;
  }

  // 'pf' — average points for per game played so far.
  const homeAvg = homeRow && homeRow.gamesPlayed > 0 ? homeRow.pointsFor / homeRow.gamesPlayed : 0;
  const awayAvg = awayRow && awayRow.gamesPlayed > 0 ? awayRow.pointsFor / awayRow.gamesPlayed : 0;
  return homeAvg >= awayAvg ? home : away;
}

export function PlayoffMachine({ data }: { data: MachineData }) {
  const [picks, setPicks] = useState<Record<string, number>>({});

  const rankingOptions = useMemo<RankingOptions>(
    () => ({
      tiebreakers: data.tiebreakers,
      byePointsFor: data.byePointsFor.length ? new Map(data.byePointsFor) : undefined,
    }),
    [data.tiebreakers, data.byePointsFor],
  );

  const hypotheticalResults = useMemo<MatchupResult[]>(() => {
    const picked: MatchupResult[] = [];
    for (const g of data.remainingGames) {
      const winner = picks[gameKey(g.week, g.homeOwnerSeasonId, g.awayOwnerSeasonId)];
      if (winner === undefined) continue;
      picked.push({
        week: g.week,
        isPlayoff: false,
        isFinal: true,
        homeOwnerSeasonId: g.homeOwnerSeasonId,
        awayOwnerSeasonId: g.awayOwnerSeasonId,
        homePoints: null,
        awayPoints: null,
        winnerOwnerSeasonId: winner,
      });
    }
    return data.playedResults.concat(picked);
  }, [data.remainingGames, data.playedResults, picks]);

  // Kept BOTH full (whole conference) and sliced (what's actually rendered): tie groups
  // must be computed from the full list, or a tied teammate who falls just outside the
  // "in contention" window gets silently dropped from its own group's explanation.
  const fullSeeds = useMemo(
    () => computeConferenceSeedsFull(data.entries, hypotheticalResults, data.playoffConfig, rankingOptions),
    [data.entries, hypotheticalResults, data.playoffConfig, rankingOptions],
  );
  const seeds = useMemo(() => {
    const cutoff = data.playoffConfig.teamsPerConference + CONTENTION_EXTRA;
    return {
      AFC: fullSeeds.AFC.slice(0, cutoff),
      NFC: fullSeeds.NFC.slice(0, cutoff),
    };
  }, [fullSeeds, data.playoffConfig]);

  const entryById = useMemo(
    () => new Map(data.entries.map((e) => [e.ownerSeasonId, e])),
    [data.entries],
  );

  const standingsById = useMemo(
    () => new Map(data.currentStandings.map((r) => [r.ownerSeasonId, r])),
    [data.currentStandings],
  );

  const gamesByWeek = useMemo(() => {
    const map = new Map<number, MachineGame[]>();
    for (const g of data.remainingGames) {
      const arr = map.get(g.week);
      if (arr) arr.push(g);
      else map.set(g.week, [g]);
    }
    return map;
  }, [data.remainingGames]);

  const weeks = useMemo(() => [...gamesByWeek.keys()].sort((a, b) => a - b), [gamesByWeek]);
  const [activeWeek, setActiveWeek] = useState<number | null>(null);
  const currentWeek = activeWeek !== null && gamesByWeek.has(activeWeek) ? activeWeek : weeks[0];
  const currentWeekGames = gamesByWeek.get(currentWeek) ?? [];

  const pickedCount = Object.keys(picks).length;

  function applyAutofill(strategy: AutofillStrategy) {
    const next: Record<string, number> = {};
    for (const g of data.remainingGames) {
      next[gameKey(g.week, g.homeOwnerSeasonId, g.awayOwnerSeasonId)] = autofillWinner(
        strategy,
        g,
        data.gameProbabilities,
        standingsById,
      );
    }
    setPicks(next);
  }

  if (!data.hasData) {
    return (
      <EmptyState
        icon={ListChecks}
        title="No playoff machine yet for this season"
        description="This season has no scored games yet. Check back once the season is underway."
      />
    );
  }

  if (data.remainingGames.length === 0) {
    return (
      <EmptyState
        icon={ListChecks}
        title="The regular season is already final"
        description="Every regular-season game has a result, so there's nothing left to pick. See the Playoff Picture for the actual seeding."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {pickedCount} of {data.remainingGames.length} remaining games picked
        </p>
        <div className="flex items-center gap-2">
          <select
            aria-label="Autofill remaining picks"
            defaultValue=""
            onChange={(e) => {
              const strategy = e.target.value as AutofillStrategy | '';
              if (strategy) applyAutofill(strategy);
              e.target.value = '';
            }}
            className="rounded-lg border border-border-strong bg-card px-3 py-1.5 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            <option value="" disabled>
              Autofill all…
            </option>
            {AUTOFILL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setPicks({})}
            disabled={pickedCount === 0}
            className="rounded-lg border border-border-strong px-3 py-1.5 text-sm font-medium text-foreground transition hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
          >
            Reset picks
          </button>
        </div>
      </div>

      <p className="text-xs text-muted">
        Win probabilities and the win%/PF autofills use each owner&apos;s actual scoring
        average to date. Ties in the simmed standings below are broken the same way the
        real seeding is — including by Points For — using REAL points, since a pick never
        invents a score for an unplayed game.
      </p>

      <div className="grid gap-8 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {weeks.map((w) => {
              const games = gamesByWeek.get(w) ?? [];
              const pickedInWeek = games.filter(
                (g) => picks[gameKey(g.week, g.homeOwnerSeasonId, g.awayOwnerSeasonId)] !== undefined,
              ).length;
              const active = w === currentWeek;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => setActiveWeek(w)}
                  className={cn(
                    'rounded-lg border px-3 py-1.5 text-sm font-semibold transition',
                    active
                      ? 'border-accent bg-accent/12 text-accent'
                      : 'border-border-strong text-muted hover:bg-surface',
                  )}
                >
                  Wk {w}
                  <span className="ml-1.5 text-xs font-normal opacity-70">
                    {pickedInWeek}/{games.length}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex max-h-[32rem] flex-col gap-2 overflow-y-auto pr-1">
            {currentWeekGames.map((g) => {
              const home = entryById.get(g.homeOwnerSeasonId)!;
              const away = entryById.get(g.awayOwnerSeasonId)!;
              const key = gameKey(g.week, g.homeOwnerSeasonId, g.awayOwnerSeasonId);
              const selected = picks[key];
              const homeProb = data.gameProbabilities[key];
              return (
                <div
                  key={key}
                  className="grid shrink-0 grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border"
                >
                  {[away, home].map((entry) => {
                    const isHome = entry.ownerSeasonId === g.homeOwnerSeasonId;
                    const isSelected = selected === entry.ownerSeasonId;
                    const pct =
                      homeProb !== undefined ? (isHome ? homeProb : 1 - homeProb) : null;
                    return (
                      <button
                        key={entry.ownerSeasonId}
                        type="button"
                        onClick={() =>
                          setPicks((prev) => {
                            const next = { ...prev };
                            if (next[key] === entry.ownerSeasonId) delete next[key];
                            else next[key] = entry.ownerSeasonId;
                            return next;
                          })
                        }
                        className={cn(
                          'flex items-center gap-2 bg-card px-3 py-1.5 text-left transition',
                          isSelected ? 'bg-accent/12' : 'hover:bg-surface',
                        )}
                      >
                        <TeamLogo
                          src={data.logos[entry.ownerSeasonId]?.logoEspn}
                          alt={`${entry.teamName} logo`}
                          size={20}
                        />
                        <span className="flex items-baseline gap-1.5">
                          <span
                            className={cn(
                              'text-sm font-semibold',
                              isSelected ? 'text-accent' : 'text-foreground',
                            )}
                          >
                            {entry.teamKey}
                          </span>
                          {pct !== null ? (
                            <span className="text-xs text-muted">
                              {Math.round(pct * 100)}%
                            </span>
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          {CONFERENCES.map((conf) => (
            <MachineSeeds
              key={conf}
              conference={conf}
              seeds={seeds[conf]}
              fullSeeds={fullSeeds[conf]}
              entryById={entryById}
              standingsById={standingsById}
              logos={data.logos}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function TieLetters({ letters }: { letters?: string[] }) {
  if (!letters || letters.length === 0) return null;
  return (
    <>
      {letters.map((letter) => (
        <span
          key={letter}
          className="inline-flex size-3.5 items-center justify-center rounded-full border border-border-strong text-[9px] font-bold text-muted"
          aria-label={`Tiebreaker group ${letter}`}
        >
          {letter}
        </span>
      ))}
    </>
  );
}

function MachineSeeds({
  conference,
  seeds,
  fullSeeds,
  entryById,
  standingsById,
  logos,
}: {
  conference: Conference;
  seeds: SeededOwner[];
  fullSeeds: SeededOwner[];
  entryById: Map<number, OwnerEntry>;
  standingsById: Map<number, StandingRow>;
  logos: MachineData['logos'];
}) {
  // Tie groups are computed from the FULL conference so a tied teammate who falls just
  // outside the "in contention" window still gets correctly described — but the legend
  // below only lists groups with at least one VISIBLE member, since a tie entirely beyond
  // what's shown has no row here to explain.
  const { letterByOwner, groups } = useMemo(
    () => buildTieGroups(fullSeeds, (r) => entryById.get(r.ownerSeasonId)!.teamKey),
    [fullSeeds, entryById],
  );
  const visibleGroups = useMemo(() => {
    const visibleIds = new Set(seeds.map((s) => s.ownerSeasonId));
    const visibleLetters = new Set<string>();
    for (const [ownerId, letters] of letterByOwner) {
      if (visibleIds.has(ownerId)) for (const l of letters) visibleLetters.add(l);
    }
    return groups.filter((g) => visibleLetters.has(g.letter));
  }, [seeds, letterByOwner, groups]);

  return (
    <section aria-label={`${conference} playoff seeding`} className="flex flex-col gap-3">
      <h4 className="text-sm font-bold tracking-tight text-foreground">{conference}</h4>
      <Table>
        <caption className="sr-only">{conference} hypothetical playoff seeding</caption>
        <THead>
          <TR>
            <TH align="center" className="w-8 px-2 py-2 sm:px-2">
              Seed
            </TH>
            <TH className="px-2 py-2 sm:px-2">Team</TH>
            <TH align="right" className="px-2 py-2 sm:px-2">
              Record
            </TH>
            <TH align="right" className="px-2 py-2 sm:px-2">
              PF
            </TH>
            <TH align="center" className="px-2 py-2 sm:px-2">
              Status
            </TH>
          </TR>
        </THead>
        <TBody>
          {seeds.map((row, i) => {
            const entry = entryById.get(row.ownerSeasonId)!;
            const current = standingsById.get(row.ownerSeasonId);
            const currentRecord = current
              ? `${current.wins}-${current.losses}${current.ties ? `-${current.ties}` : ''}`
              : '—';
            const simmedRecord = `${row.wins}-${row.losses}${row.ties ? `-${row.ties}` : ''}`;
            const changed = !!current && currentRecord !== simmedRecord;
            const outOfField = row.kind === 'out_of_field';
            // The first out-of-field row starts the "in contention" tail — mark the
            // cutoff with a divider rather than a separate collapsible section, since
            // these extra rows are meant to stay visible while picking.
            const startsContention = outOfField && seeds[i - 1]?.kind !== 'out_of_field';
            return (
              <TR
                key={row.ownerSeasonId}
                className={cn(
                  row.isBye && 'bg-accent/5',
                  outOfField && 'text-muted',
                  startsContention && 'border-t-2 border-t-border-strong',
                )}
              >
                <TD align="center" className="px-2 py-1 text-sm font-bold tabular-nums text-accent sm:px-2">
                  {row.seed}
                </TD>
                <TD className="px-2 py-1 sm:px-2">
                  <span className="flex items-center gap-1.5">
                    <TeamLogo src={logos[row.ownerSeasonId]?.logoEspn} alt={`${entry.teamName} logo`} size={18} />
                    <span className="flex flex-col leading-tight">
                      <span className={cn('text-sm font-semibold', outOfField ? 'text-muted' : 'text-foreground')}>
                        {entry.teamKey}
                      </span>
                      <span className="text-[11px] text-muted">{entry.ownerName}</span>
                    </span>
                  </span>
                </TD>
                <TD align="right" className="px-2 py-1 text-sm tabular-nums sm:px-2">
                  <span className="inline-flex items-center justify-end gap-1">
                    <TieLetters letters={letterByOwner.get(row.ownerSeasonId)} />
                    {changed ? (
                      <span className="whitespace-nowrap">
                        <span className="text-muted">{currentRecord}</span>
                        <span className="text-muted"> → </span>
                        <span className="font-semibold text-accent">{simmedRecord}</span>
                      </span>
                    ) : (
                      <span className="text-muted">{simmedRecord}</span>
                    )}
                  </span>
                </TD>
                <TD align="right" className="px-2 py-1 text-sm tabular-nums text-muted sm:px-2">
                  {formatPoints(row.pointsFor)}
                </TD>
                <TD align="center" className="px-2 py-1 sm:px-2">
                  {row.isBye ? (
                    <Badge variant="bye">Bye</Badge>
                  ) : row.kind === 'division_winner' ? (
                    <Badge variant="div">Div</Badge>
                  ) : row.kind === 'wild_card' ? (
                    <Badge variant="wc">WC</Badge>
                  ) : (
                    <span className="text-xs text-muted">—</span>
                  )}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </Table>
      {visibleGroups.length > 0 && (
        <p className="text-xs text-muted">
          {visibleGroups.map(({ letter, legend }, i) => (
            <span key={letter}>
              {i > 0 && '  ·  '}
              <span className="font-semibold">{letter}</span> — {legend}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

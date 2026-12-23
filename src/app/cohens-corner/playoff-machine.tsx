'use client';

/**
 * Playoff Machine — pick a winner for each remaining regular-season game and watch the
 * playoff seeding recompute live. No scores needed: `computeConferenceSeeds` accepts a
 * hypothetical result with just a `winnerOwnerSeasonId`, so this reuses the exact same
 * pure, DB-decoupled engine the live Playoff Picture uses — entirely client-side, no
 * round trip per pick. Picks are in-memory only; nothing here is ever saved.
 */
import { useMemo, useState } from 'react';
import { ListChecks } from 'lucide-react';

import { EmptyState } from '@/components/empty-state';
import { Badge } from '@/components/badge';
import { TeamLogo } from '@/components/team-logo';
import { Table, THead, TBody, TR, TH, TD } from '@/components/data-table';
import { cn } from '@/lib/utils';
import { computeConferenceSeeds } from '@/lib/standings';
import type { Conference, MatchupResult, OwnerEntry, RankingOptions, SeededOwner } from '@/lib/standings';
import type { MachineData, MachineGame } from '@/lib/odds/corner-query';

const CONFERENCES: Conference[] = ['AFC', 'NFC'];

function gameKey(week: number, home: number, away: number) {
  return `${week}:${home}:${away}`;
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

  const seeds = useMemo(
    () => computeConferenceSeeds(data.entries, hypotheticalResults, data.playoffConfig, rankingOptions),
    [data.entries, hypotheticalResults, data.playoffConfig, rankingOptions],
  );

  const entryById = useMemo(
    () => new Map(data.entries.map((e) => [e.ownerSeasonId, e])),
    [data.entries],
  );

  const gamesByWeek = useMemo(() => {
    const map = new Map<number, MachineGame[]>();
    for (const g of data.remainingGames) {
      const arr = map.get(g.week);
      if (arr) arr.push(g);
      else map.set(g.week, [g]);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [data.remainingGames]);

  const pickedCount = Object.keys(picks).length;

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
        <button
          type="button"
          onClick={() => setPicks({})}
          disabled={pickedCount === 0}
          className="rounded-lg border border-border-strong px-3 py-1.5 text-sm font-medium text-foreground transition hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
        >
          Reset picks
        </button>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="flex max-h-[36rem] flex-col gap-5 overflow-y-auto pr-1">
          {gamesByWeek.map(([week, games]) => (
            <div key={week} className="flex flex-col gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-muted">Week {week}</h4>
              <div className="flex flex-col gap-2">
                {games.map((g) => {
                  const home = entryById.get(g.homeOwnerSeasonId)!;
                  const away = entryById.get(g.awayOwnerSeasonId)!;
                  const key = gameKey(g.week, g.homeOwnerSeasonId, g.awayOwnerSeasonId);
                  const selected = picks[key];
                  return (
                    <div
                      key={key}
                      className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border"
                    >
                      {[away, home].map((entry) => {
                        const isSelected = selected === entry.ownerSeasonId;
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
                              'flex items-center gap-2 bg-card px-3 py-2 text-left transition',
                              isSelected ? 'bg-accent/12' : 'hover:bg-surface',
                            )}
                          >
                            <TeamLogo
                              src={data.logos[entry.ownerSeasonId]?.logoEspn}
                              alt={`${entry.teamName} logo`}
                              size={20}
                            />
                            <span
                              className={cn(
                                'text-sm font-semibold',
                                isSelected ? 'text-accent' : 'text-foreground',
                              )}
                            >
                              {entry.teamKey}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          {CONFERENCES.map((conf) => (
            <MachineSeeds key={conf} conference={conf} seeds={seeds[conf]} entryById={entryById} />
          ))}
        </div>
      </div>
    </div>
  );
}

function MachineSeeds({
  conference,
  seeds,
  entryById,
}: {
  conference: Conference;
  seeds: SeededOwner[];
  entryById: Map<number, OwnerEntry>;
}) {
  return (
    <section aria-label={`${conference} playoff seeding`} className="flex flex-col gap-3">
      <h4 className="text-sm font-bold tracking-tight text-foreground">{conference}</h4>
      <Table>
        <caption className="sr-only">{conference} hypothetical playoff seeding</caption>
        <THead>
          <TR>
            <TH align="center" className="w-10">
              Seed
            </TH>
            <TH>Team</TH>
            <TH align="right">Record</TH>
            <TH align="center">Status</TH>
          </TR>
        </THead>
        <TBody>
          {seeds.map((row) => {
            const entry = entryById.get(row.ownerSeasonId)!;
            return (
            <TR key={row.ownerSeasonId} className={row.isBye ? 'bg-accent/5' : undefined}>
              <TD align="center" className="text-base font-bold tabular-nums text-accent">
                {row.seed}
              </TD>
              <TD>
                <span className="font-semibold text-foreground">{entry.teamKey}</span>
                <span className="ml-1.5 text-xs text-muted">{entry.ownerName}</span>
              </TD>
              <TD align="right" className="tabular-nums">
                {row.wins}-{row.losses}
                {row.ties ? `-${row.ties}` : ''}
              </TD>
              <TD align="center">
                {row.isBye ? (
                  <Badge variant="bye">Bye</Badge>
                ) : row.kind === 'division_winner' ? (
                  <Badge variant="div">Div</Badge>
                ) : (
                  <Badge variant="wc">WC</Badge>
                )}
              </TD>
            </TR>
            );
          })}
        </TBody>
      </Table>
    </section>
  );
}

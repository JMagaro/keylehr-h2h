import { computeConferenceSeeds } from '@/lib/standings';
import type { SeasonStandingsData } from '@/lib/standings/query';
import { Lcg } from './random';

type Season = Pick<
  SeasonStandingsData,
  | 'entries'
  | 'results'
  | 'regularSeasonWeeks'
  | 'rankingOptions'
  | 'playoffConfig'
>;
export const iterations = 50_000;

export function cornerForecast(data: Season, count = iterations) {
  const {
    entries,
    results,
    regularSeasonWeeks,
    rankingOptions,
    playoffConfig,
  } = data;
  const games = results
    .filter(
      (g) =>
        !g.isExhibition &&
        !g.isPlayoff &&
        g.week >= 1 &&
        g.week <= regularSeasonWeeks,
    )
    .sort(
      (a, b) => a.week - b.week || a.homeOwnerSeasonId - b.homeOwnerSeasonId,
    );
  // Each owner has one bye in the league's NFL schedule.
  if (
    !entries.length ||
    entries.some((e) => {
      const weeks = games
        .filter((g) =>
          [g.homeOwnerSeasonId, g.awayOwnerSeasonId].includes(e.ownerSeasonId),
        )
        .map((g) => g.week);
      return (
        weeks.length !== regularSeasonWeeks - 1 ||
        new Set(weeks).size !== weeks.length
      );
    })
  )
    return null;
  let week = 0;
  for (let w = 1; w <= regularSeasonWeeks; w++) {
    const slate = games.filter((g) => g.week === w);
    if (!slate.length || slate.some((g) => !g.isFinal)) break;
    week = w;
  }
  if (!week) return null;

  function bucket() {
    return {
      total: 0,
      hits: {} as Record<string, number>,
      seeds: {} as Record<string, number[]>,
    };
  }
  const matchups: {
    week: number;
    a: string;
    b: string;
    winsA: ReturnType<typeof bucket>;
    winsB: ReturnType<typeof bucket>;
  }[] = [];
  function forecast(cutoff: number) {
    const played = games.filter((g) => g.week <= cutoff);
    // Stable draw order even when an export lists opponents in reverse order.
    const keys = new Map(entries.map((e) => [e.ownerSeasonId, e.teamKey]));
    const future = games
      .filter((g) => g.week > cutoff)
      .map((g) => {
        const { week, homeOwnerSeasonId: a, awayOwnerSeasonId: b } = g;
        return keys.get(a)! < keys.get(b)!
          ? { week, homeOwnerSeasonId: a, awayOwnerSeasonId: b }
          : { week, homeOwnerSeasonId: b, awayOwnerSeasonId: a };
      })
      .sort(
        (a, b) => a.week - b.week || a.homeOwnerSeasonId - b.homeOwnerSeasonId,
      );
    if (cutoff === week) {
      for (const g of future) {
        matchups.push({
          week: g.week,
          a: keys.get(g.homeOwnerSeasonId)!,
          b: keys.get(g.awayOwnerSeasonId)!,
          winsA: bucket(),
          winsB: bucket(),
        });
      }
    }
    const rng = new Lcg(1);
    const samples = new Map(
      entries.map((e) => [e.ownerSeasonId, [] as number[]]),
    );
    for (const g of played) {
      if (g.forfeitBy === 'both') continue;
      if (g.forfeitBy !== 'home' && g.homePoints !== null)
        samples.get(g.homeOwnerSeasonId)!.push(g.homePoints);
      if (g.forfeitBy !== 'away' && g.awayPoints !== null)
        samples.get(g.awayOwnerSeasonId)!.push(g.awayPoints);
    }
    const all = [...samples.values()].flat();
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const models = new Map(
      entries.map((e) => {
        const xs = samples.get(e.ownerSeasonId)!;
        const avg = mean(xs.length ? xs : all);
        const sd =
          xs.length < 2
            ? 35
            : Math.sqrt(
                xs.reduce((n, x) => n + (x - avg) ** 2, 0) / (xs.length - 1),
              );
        return [
          e.ownerSeasonId,
          {
            avg,
            sd,
            seeds: Array<number>(playoffConfig.teamsPerConference).fill(0),
            hits: 0,
          },
        ];
      }),
    );
    function draw(id: number) {
      const { avg, sd } = models.get(id)!;
      return Math.round((avg + sd * rng.normal()) * 100) / 100;
    }
    const runs = future.length ? count : 1;
    for (let i = 0; i < runs; i++) {
      const simulated = future.map(
        ({ week, homeOwnerSeasonId, awayOwnerSeasonId }) => ({
          week,
          homeOwnerSeasonId,
          awayOwnerSeasonId,
          isFinal: true,
          isPlayoff: false,
          homePoints: draw(homeOwnerSeasonId),
          awayPoints: draw(awayOwnerSeasonId),
        }),
      );
      const seeds = computeConferenceSeeds(
        entries,
        played.concat(simulated),
        playoffConfig,
        rankingOptions,
      );
      const field = [...seeds.AFC, ...seeds.NFC];
      if (cutoff === week) {
        simulated.forEach((game, index) => {
          if (game.homePoints === game.awayPoints) return;
          const matchup = matchups[index];
          const outcome =
            game.homePoints > game.awayPoints ? matchup.winsA : matchup.winsB;
          outcome.total++;
          for (const row of field) {
            const team = keys.get(row.ownerSeasonId)!;
            outcome.hits[team] = (outcome.hits[team] ?? 0) + 1;
            if (team === matchup.a || team === matchup.b) {
              const counts = (outcome.seeds[team] ??= Array<number>(
                playoffConfig.teamsPerConference,
              ).fill(0));
              counts[row.seed - 1]++;
            }
          }
        });
      }
      for (const row of field) {
        const m = models.get(row.ownerSeasonId)!;
        m.seeds[row.seed - 1]++;
        m.hits++;
      }
    }
    return new Map(
      [...models].map(([id, m]) => [
        id,
        { odds: m.hits / runs, seeds: m.seeds.map((n) => n / runs) },
      ]),
    );
  }
  const current = forecast(week);
  const prior = week > 1 ? forecast(week - 1) : null;
  const rows = entries
    .map((e) => ({
      ...e,
      ...current.get(e.ownerSeasonId)!,
      previous: prior?.get(e.ownerSeasonId)?.odds,
    }))
    .sort((a, b) => b.odds - a.odds || a.teamKey.localeCompare(b.teamKey));
  return { week, rows, matchups };
}

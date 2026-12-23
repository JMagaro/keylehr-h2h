import { unstable_cache } from 'next/cache';
import {
  getDefaultStandingsSeasonId,
  getSeasonStandingsData,
  getSeasonOptions,
} from '@/lib/standings/query';
import {
  computeStandings,
  type MatchupResult,
  type OwnerEntry,
  type PlayoffConfig,
  type StandingRow,
  type TiebreakerKey,
} from '@/lib/standings';
import { cornerForecast } from './corner';
import { buildModels } from './simulate';
import { winProbability } from './probability';

// Key the simulation by the actual inputs so late score corrections refresh both charts.
const cachedForecast = unstable_cache(cornerForecastAsync, ['corner-v3'], {
  revalidate: 604_800,
});
async function cornerForecastAsync(
  input: Parameters<typeof cornerForecast>[0],
) {
  return cornerForecast(input);
}

export async function loadCorner() {
  const id = await getDefaultStandingsSeasonId();
  if (id === null) return null;
  const [data, seasons] = await Promise.all([
    getSeasonStandingsData(id),
    getSeasonOptions(),
  ]);
  const {
    entries,
    results,
    regularSeasonWeeks,
    rankingOptions,
    playoffConfig,
  } = data;
  const input = {
    entries,
    results,
    regularSeasonWeeks,
    rankingOptions,
    playoffConfig,
  };
  // Maps are not JSON cache keys.
  const forecast = rankingOptions.byePointsFor
    ? cornerForecast(input)
    : await cachedForecast(input);
  return (
    forecast && {
      ...forecast,
      season: seasons.find((s) => s.id === id)?.name,
      final: forecast.week === regularSeasonWeeks,
    }
  );
}

export interface MachineGame {
  week: number;
  homeOwnerSeasonId: number;
  awayOwnerSeasonId: number;
}

export interface MachineData {
  entries: OwnerEntry[];
  /** Final, regular-season, non-exhibition results only — the real-world baseline. */
  playedResults: MatchupResult[];
  /** Unplayed regular-season games, sorted by week — what the picker lets you decide. */
  remainingGames: MachineGame[];
  /** Every owner's ACTUAL record/PF/PA through today — unaffected by picks, since a
   *  hypothetical pick never invents points (see `winProbability` note below). Used for
   *  the "Current" record column and the win%/PF autofill strategies. */
  currentStandings: StandingRow[];
  /** Each remaining game's home-side win probability (0..1), from each owner's scoring
   *  model through today — independent of picks, so computed once here rather than
   *  recomputed client-side on every click. Keyed `${week}:${home}:${away}`. */
  gameProbabilities: Record<string, number>;
  playoffConfig: PlayoffConfig;
  tiebreakers?: readonly TiebreakerKey[];
  /** `rankingOptions.byePointsFor` flattened — a Map isn't a safe prop shape to pass as-is. */
  byePointsFor: [number, number][];
  logos: Record<number, { logoEspn: string | null; primaryColor: string | null }>;
  season: string | undefined;
  /** False until at least one regular-season week has a final result — mirrors the
   *  Playoff Picture's own gate, since an all-0-0 field has no meaningful seeding yet. */
  hasData: boolean;
}

/** Live (uncached) data for the interactive what-if machine — always the real current state. */
export async function loadMachineData(): Promise<MachineData | null> {
  const id = await getDefaultStandingsSeasonId();
  if (id === null) return null;
  const [data, seasons] = await Promise.all([
    getSeasonStandingsData(id),
    getSeasonOptions(),
  ]);
  const { entries, results, regularSeasonWeeks, rankingOptions, playoffConfig, brandingById } =
    data;

  const regularSeason = results.filter(
    (g) => !g.isExhibition && !g.isPlayoff && g.week >= 1 && g.week <= regularSeasonWeeks,
  );
  const playedResults = regularSeason.filter((g) => g.isFinal);
  const remainingGames = regularSeason
    .filter((g) => !g.isFinal)
    .map((g) => ({
      week: g.week,
      homeOwnerSeasonId: g.homeOwnerSeasonId,
      awayOwnerSeasonId: g.awayOwnerSeasonId,
    }))
    .sort((a, b) => a.week - b.week || a.homeOwnerSeasonId - b.homeOwnerSeasonId);

  const logos: MachineData['logos'] = {};
  for (const e of entries) {
    const b = brandingById.get(e.ownerSeasonId);
    logos[e.ownerSeasonId] = { logoEspn: b?.logoEspn ?? null, primaryColor: b?.primaryColor ?? null };
  }

  const weeksPlayed = new Set(playedResults.map((r) => r.week)).size;

  const currentStandings = computeStandings(entries, playedResults, rankingOptions.byePointsFor);

  const models = buildModels(entries, playedResults);
  const gameProbabilities: MachineData['gameProbabilities'] = {};
  for (const g of remainingGames) {
    const home = models.get(g.homeOwnerSeasonId);
    const away = models.get(g.awayOwnerSeasonId);
    if (!home || !away) continue;
    gameProbabilities[`${g.week}:${g.homeOwnerSeasonId}:${g.awayOwnerSeasonId}`] = winProbability(
      home,
      away,
    );
  }

  return {
    entries,
    playedResults,
    remainingGames,
    currentStandings,
    gameProbabilities,
    playoffConfig,
    tiebreakers: rankingOptions.tiebreakers,
    byePointsFor: rankingOptions.byePointsFor ? [...rankingOptions.byePointsFor.entries()] : [],
    logos,
    season: seasons.find((s) => s.id === id)?.name,
    hasData: entries.length > 0 && weeksPlayed > 0,
  };
}

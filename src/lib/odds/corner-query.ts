import { unstable_cache } from 'next/cache';
import {
  getDefaultStandingsSeasonId,
  getSeasonStandingsData,
  getSeasonOptions,
} from '@/lib/standings/query';
import { cornerForecast } from './corner';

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

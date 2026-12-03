import { expect, it } from 'vitest';
import { DEFAULT_PLAYOFF_CONFIG, type OwnerEntry } from '@/lib/standings';
import { cornerForecast } from './corner';

it('ignores provisional scores and assigns each seed once in each conference', () => {
  const entries: OwnerEntry[] = Array.from({ length: 32 }, (_, i) => ({
    ownerSeasonId: i,
    ownerName: String(i),
    teamName: String(i),
    teamKey: String(i),
    conference: i < 16 ? 'AFC' : 'NFC',
    division: (['North', 'South', 'East', 'West'] as const)[i % 4],
  }));
  const results = [1, 2, 3].flatMap((week) =>
    Array.from({ length: 16 }, (_, i) => ({
      week,
      isPlayoff: false,
      isFinal: week < 3,
      homeOwnerSeasonId: i,
      awayOwnerSeasonId: 16 + i,
      homePoints: 100 + i + week,
      awayPoints: 120 - i - week,
    })),
  );
  const data = {
    entries,
    results,
    regularSeasonWeeks: 4,
    rankingOptions: {},
    playoffConfig: DEFAULT_PLAYOFF_CONFIG,
  };
  const forecast = cornerForecast(data, 2_000)!;
  expect(forecast.week).toBe(2);
  expect(forecast.matchups).toHaveLength(16);
  for (const game of forecast.matchups) {
    expect(game.week).toBe(3);
    for (const outcome of [game.winsA, game.winsB]) {
      expect(Object.values(outcome.hits).reduce((a, b) => a + b, 0)).toBe(
        14 * outcome.total,
      );
      for (const team of [game.a, game.b]) {
        expect((outcome.seeds[team] ?? []).reduce((a, b) => a + b, 0)).toBe(
          outcome.hits[team] ?? 0,
        );
      }
    }
  }
  results[32].homePoints = 900;
  expect(cornerForecast(data, 2_000)).toEqual(forecast);
  for (const conf of ['AFC', 'NFC']) {
    const rows = forecast.rows.filter((r) => r.conference === conf);
    for (let i = 0; i < 7; i++)
      expect(rows.reduce((s, r) => s + r.seeds[i], 0)).toBeCloseTo(1);
  }
}, 15000);

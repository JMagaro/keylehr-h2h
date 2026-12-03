'use client';
import { useState } from 'react';
import type { cornerForecast } from '@/lib/odds/corner';

type Forecast = NonNullable<ReturnType<typeof cornerForecast>>;
const colors = { AFC: '#df4953', NFC: '#357be2' };
function pct(p: number) {
  return (Math.round(p * 1000) / 10).toFixed(1) + '%';
}

function seedPercent(p: number) {
  if (p === 0) return '-';
  if (p < 0.01) return '<1%';
  return Math.round(p * 100) + '%';
}

export function ForecastCharts({
  rows,
  week,
  final,
  matchups,
}: Forecast & { final: boolean }) {
  const [filter, setFilter] = useState('All');
  const [moves, setMoves] = useState(false);
  const change = (r: Forecast['rows'][number]) =>
    r.odds - (r.previous ?? r.odds);
  const visible = rows.filter(
    (r) => filter === 'All' || filter === r.conference,
  );
  if (moves) visible.sort((a, b) => Math.abs(change(b)) - Math.abs(change(a)));
  const grid =
    'grid grid-cols-[3rem_1fr_4rem_4rem] items-center gap-2 md:grid-cols-[12rem_1fr_5rem_5rem]';
  return (
    <div className="min-w-0 space-y-6 tabular-nums">
      {matchups.length > 0 && (
        <RootingGuide rows={rows} matchups={matchups} key={week} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-lg border border-border bg-card p-1">
          {['All', 'AFC', 'NFC'].map((c) => (
            <button
              key={c}
              aria-pressed={filter === c}
              onClick={() => setFilter(c)}
              className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-semibold aria-pressed:bg-accent/10 aria-pressed:text-accent-strong"
            >
              {c !== 'All' && (
                <span
                  className="size-2 rounded-full"
                  style={{ background: colors[c as keyof typeof colors] }}
                />
              )}
              {c}
            </button>
          ))}
        </div>
        {week > 1 && (
          <select
            aria-label="Sort playoff chart"
            className="rounded-lg border border-border bg-card p-2 text-sm"
            value={moves ? 'moves' : 'odds'}
            onChange={(e) => setMoves(e.target.value === 'moves')}
          >
            <option value="odds">Highest odds</option>
            <option value="moves">Biggest changes</option>
          </select>
        )}
      </div>
      <section className="rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-6">
        <h2 className="text-lg font-bold">
          {final ? 'Final playoff field' : 'Playoff probability'}
        </h2>
        <div className="my-3 flex flex-wrap items-center gap-3 text-xs text-muted">
          {week > 1 && <span>○ Week {week - 1}</span>}
          <span>● Week {week}</span>
          {week > 1 && <span>Change in percentage points</span>}
        </div>
        <div
          className={grid + ' border-b border-border py-2 text-xs text-muted'}
        >
          <span>Team</span>
          <div className="flex justify-between">
            <span>0%</span>
            <span>50%</span>
            <span>100%</span>
          </div>
          <span className="text-right">Odds</span>
          <span className="text-right">Change</span>
        </div>
        {visible.map((r) => {
          const prior = r.previous ?? r.odds;
          const diff = Math.round(1000 * change(r)) / 10;
          const label =
            r.ownerName +
            ' · ' +
            r.teamKey +
            ' · ' +
            (r.previous === undefined ? '' : pct(prior) + ' → ') +
            pct(r.odds);
          return (
            <details
              key={r.teamKey}
              className="border-b border-border/60 last:border-0 open:bg-accent/5"
            >
              <summary
                title={label}
                className={
                  grid +
                  ' cursor-pointer list-none py-2 text-xs hover:bg-surface sm:text-sm [&::-webkit-details-marker]:hidden'
                }
              >
                <span className="flex items-center gap-1 truncate font-semibold">
                  <span
                    className="h-3 w-1 shrink-0 rounded"
                    style={{ background: colors[r.conference] }}
                  />
                  {r.teamKey}
                  <span className="ml-2 hidden truncate text-xs font-normal text-muted md:inline">
                    {r.ownerName}
                  </span>
                </span>
                <span
                  aria-hidden
                  className="relative mx-1 h-0.5 bg-border"
                  style={{ color: colors[r.conference] }}
                >
                  <span
                    className="absolute inset-y-0 bg-current"
                    style={{
                      left: 100 * Math.min(prior, r.odds) + '%',
                      width: 100 * Math.abs(change(r)) + '%',
                    }}
                  />
                  {r.previous !== undefined && (
                    <span
                      className="absolute top-1/2 size-3 -translate-1/2 rounded-full border-2 bg-card"
                      style={{ left: prior * 100 + '%' }}
                    />
                  )}
                  <span
                    className="absolute top-1/2 size-2 -translate-1/2 rounded-full bg-current"
                    style={{ left: r.odds * 100 + '%' }}
                  />
                </span>
                <strong className="text-right">{pct(r.odds)}</strong>
                <span
                  className={
                    'text-right ' +
                    (diff > 0
                      ? 'text-win'
                      : diff < 0
                        ? 'text-loss'
                        : 'text-muted')
                  }
                >
                  {week === 1 ? 'N/A' : (diff > 0 ? '+' : '') + diff.toFixed(1)}
                </span>
              </summary>
              <p className="pb-3 text-sm text-muted">
                {label} · {r.conference} {r.division}
              </p>
            </details>
          );
        })}
      </section>
      <h2 className="text-xl font-bold">
        {final ? 'Final seeds' : 'Seed probabilities'}
      </h2>
      <div className={filter === 'All' ? 'grid gap-5 xl:grid-cols-2' : ''}>
        {(['AFC', 'NFC'] as const)
          .filter((c) => filter === 'All' || filter === c)
          .map((c) => (
            <section
              key={c}
              className="min-w-0 rounded-2xl border border-border bg-card p-2 shadow-sm sm:p-4"
            >
              <h3 className="flex items-center gap-2 p-2 font-bold">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: colors[c] }}
                />
                {c}
              </h3>
              <div className="overflow-x-auto">
                <table
                  aria-label={c + ' seed probabilities'}
                  className="w-full table-fixed border-separate border-spacing-0.5 text-center text-[10px] sm:text-sm"
                >
                  <thead>
                    <tr className="h-8 text-muted">
                      <th className="w-10 text-left">Team</th>
                      {rows[0].seeds.map((_, i) => (
                        <th key={i}>#{i + 1}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows
                      .filter((r) => r.conference === c)
                      .map((r) => (
                        <tr key={r.teamKey}>
                          <th
                            scope="row"
                            title={r.ownerName}
                            className="text-left"
                          >
                            {r.teamKey}
                          </th>
                          {r.seeds.map((p, i) => (
                            <td
                              key={i}
                              className="h-8 rounded font-medium"
                              title={
                                r.teamKey +
                                ' · Seed ' +
                                (i + 1) +
                                ' · ' +
                                (p === 0 ? '0%' : seedPercent(p))
                              }
                              style={{
                                backgroundColor:
                                  'color-mix(in srgb, ' +
                                  colors[c] +
                                  ' ' +
                                  (p ? 8 + 45 * Math.sqrt(p) : 0) +
                                  '%, var(--surface))',
                              }}
                            >
                              <span aria-hidden>{seedPercent(p)}</span>
                              <span className="sr-only">
                                {p === 0 ? '0%' : seedPercent(p)}
                              </span>
                            </td>
                          ))}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
      </div>
      <p className="text-xs text-muted">
        Darker cells indicate higher probabilities. A dash means the team did
        not finish in that seed in any simulation.
      </p>
    </div>
  );
}

function RootingGuide({ rows, matchups }: Pick<Forecast, 'rows' | 'matchups'>) {
  const teams = [...rows].sort((a, b) => a.teamKey.localeCompare(b.teamKey));
  const [key, setKey] = useState(teams[0].teamKey);
  const [week, setWeek] = useState(matchups[0].week);
  const team = teams.find((t) => t.teamKey === key)!;
  const games = matchups.filter((g) => g.week === week);
  const own = games.find((g) => g.a === key || g.b === key);
  type Bucket = (typeof games)[number]['winsA'];
  const odds = (bucket: Bucket) => (bucket.hits[key] ?? 0) / bucket.total;
  const swing = (a: Bucket, b: Bucket) =>
    (100 * Math.abs(odds(a) - odds(b))).toFixed(1);
  const others = games
    .filter((g) => g !== own && g.winsA.total && g.winsB.total)
    .map((g) => {
      const delta = odds(g.winsA) - odds(g.winsB);
      return {
        winner: delta > 0 ? g.a : g.b,
        loser: delta > 0 ? g.b : g.a,
        high: delta > 0 ? g.winsA : g.winsB,
        low: delta > 0 ? g.winsB : g.winsA,
        size: Math.abs(delta),
      };
    })
    .filter((g) => g.size >= 0.0005)
    .sort((a, b) => b.size - a.size)
    .slice(0, 5);
  const win = own?.a === key ? own.winsA : own?.winsB;
  const loss = own?.a === key ? own.winsB : own?.winsA;
  const selectStyle =
    'min-w-0 rounded-lg border border-border bg-card p-2 text-sm';
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <h2 className="text-lg font-bold">Leverage &amp; rooting interests</h2>
      <div className="flex gap-2">
        <select
          aria-label="Your team"
          className={selectStyle + ' flex-1'}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        >
          {teams.map((t) => (
            <option key={t.teamKey} value={t.teamKey}>
              {t.teamKey} · {t.ownerName}
            </option>
          ))}
        </select>
        <select
          aria-label="Matchup week"
          className={selectStyle}
          value={week}
          onChange={(e) => setWeek(Number(e.target.value))}
        >
          {[...new Set(matchups.map((g) => g.week))].map((w) => (
            <option key={w} value={w}>
              Week {w}
            </option>
          ))}
        </select>
      </div>
      <h3 className="font-semibold">
        {key} · {pct(team.odds)} playoff chance
      </h3>
      {own && win && loss ? (
        <>
          <p className="text-sm">
            Against {own.a === key ? own.b : own.a}
            {win.total && loss.total
              ? ' · ' + swing(win, loss) + ' percentage points of leverage'
              : ' · Limited simulations'}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-right text-xs sm:text-sm [&_td]:p-2 [&_th]:p-2">
              <thead className="text-muted">
                <tr>
                  <th className="text-left">Result</th>
                  <th>Playoffs</th>
                  {team.seeds.map((_, i) => (
                    <th key={i}>#{i + 1}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[win, loss].map((b, i) => (
                  <tr key={i} className="border-t border-border">
                    <th className="text-left">
                      {i ? 'Loss' : 'Win'} ({b.total})
                    </th>
                    <td className="font-bold">
                      {b.total ? pct(odds(b)) : 'N/A'}
                    </td>
                    {team.seeds.map((_, j) => (
                      <td key={j}>
                        {b.total
                          ? seedPercent((b.seeds[key]?.[j] ?? 0) / b.total)
                          : 'N/A'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p>Bye week</p>
      )}
      <h3 className="font-semibold">Who to root for</h3>
      {others.length === 0 && (
        <p className="text-sm text-muted">
          No measurable difference in the other games this week.
        </p>
      )}
      {others.map((g) => (
        <div
          key={g.winner}
          className="flex items-center justify-between gap-2 border-t border-border pt-3 text-sm"
        >
          <div>
            <strong className="text-accent-strong">{g.winner}</strong> over{' '}
            {g.loser}
            <p className="text-xs text-muted">
              {key} playoff odds if {g.winner} wins {pct(odds(g.high))} · If{' '}
              {g.loser} wins {pct(odds(g.low))}
            </p>
          </div>
          <strong className="whitespace-nowrap">
            +{swing(g.high, g.low)} pp
          </strong>
        </div>
      ))}
      <p className="text-xs leading-relaxed text-muted">
        Leverage is the gap in playoff odds between the two outcomes, in
        percentage points (pp). The five largest outside swings are ranked
        separately. Ties are excluded from each comparison. Small differences
        can reflect simulation noise. Swings do not add together.
      </p>
    </section>
  );
}

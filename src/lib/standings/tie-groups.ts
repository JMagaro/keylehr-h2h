/**
 * Tiebreaker-group explanations — shared by the live Playoff Picture (`/playoffs`) and
 * the Playoff Machine (Cohen's Corner), so a seed tied with another owner gets the same
 * "why" explanation in both places. Pure and DB-decoupled like the rest of `lib/standings`;
 * the only non-engine import is `formatPoints` for display formatting.
 *
 * Letters tied owners (A, B, C…) and, for each group, explains the actual matchup or numbers
 * that decided it. A row can carry more than one letter (see below), so the result maps each
 * owner to a LIST.
 *
 * Three separate things get explained, lettered in the order they are actually decided —
 * conflating any two would letter owners together who were never actually compared:
 *
 *  1. WITHIN one division, who wins it at all — lettered FIRST, because this is logically
 *     upstream of everything else (you cannot rank the division winners against each other,
 *     or seed the wild-card pool, until you know who each division's winner even is). Found
 *     by (division, win%) since the two owners end up far apart once seeded: e.g. two 4-0
 *     owners in the same division, one seeded 1st, the other not guaranteed a spot at all.
 *  2. The four division winners, ranked against EACH OTHER for seeds 1-4.
 *  3. Everyone else (wild cards + out-of-field), ranked against each other for seeds 5+.
 *
 * (2) and (3) only compare within their own competition — a division winner and a wild card
 * are never tiebroken against each other just because they share a record, since the division
 * winner outseeds every wild card by rule regardless of record. A tie spanning the seed
 * cutline WITHIN one competition (e.g. the last wild card vs. the first team out) still gets
 * one letter across both — that's a real tie, and usually the single most-asked-about one.
 * A group entirely outside the playoff field (nobody in it made it) gets no letter at all —
 * there's no "why them and not you" story when neither did.
 */
import { formatPoints } from '@/lib/utils';
import type { Division, SeedKind, TieH2hRecord, TiebreakerReason } from './types';

export const TIEBREAKER_REASON_LABEL: Record<Exclude<TiebreakerReason, 'none'>, string> = {
  h2h: 'Head-to-head record',
  pf: 'Points For',
  pa: 'Points Against',
};

export interface TieGroup {
  letter: string;
  legend: string;
}

export interface TieGroupsResult {
  letterByOwner: Map<number, string[]>;
  groups: TieGroup[];
}

/** The minimal shape `buildTieGroups` needs — both `PlayoffSeedRow` and `SeededOwner`
 *  satisfy this structurally, so either can be passed without adapting the row itself. */
export interface TieGroupRow {
  ownerSeasonId: number;
  division: Division;
  winPct: number;
  kind: SeedKind;
  divisionTieReason: TiebreakerReason;
  divisionTieH2h: TieH2hRecord | null;
  tieReason: TiebreakerReason;
  tieH2h: TieH2hRecord | null;
  pointsFor: number;
  pointsAgainst: number;
}

/**
 * The legend text for one tied group. For a straightforward 2-owner tie — the common case,
 * and the only one precise enough to state plainly — names the actual matchup or numbers:
 * the head-to-head record, or both owners' real Points For/Against. A larger group falls back
 * to the bare rule name(s) that applied anywhere in its recursive resolution (`fallbackReasons`
 * — see `rankCohortWithReasons` in tiebreakers.ts for why a 3+ group can involve more than one
 * rule) plus the actual resolved order, since no single sentence states a multi-step
 * resolution precisely but the order itself is always true.
 */
function describeTie<T extends TieGroupRow>(
  group: T[],
  winner: T,
  reason: TiebreakerReason,
  h2h: TieH2hRecord | null,
  fallbackReasons: TiebreakerReason[],
  labelFor: (row: T) => string,
): string {
  const other = group.length === 2 ? group.find((r) => r.ownerSeasonId !== winner.ownerSeasonId) : undefined;

  if (other && reason === 'h2h' && h2h) {
    const record = `${h2h.wins}-${h2h.losses}${h2h.ties ? `-${h2h.ties}` : ''}`;
    return `${TIEBREAKER_REASON_LABEL.h2h}: ${labelFor(winner)} ${record} over ${labelFor(other)}`;
  }
  if (other && reason === 'pf') {
    return `${TIEBREAKER_REASON_LABEL.pf}: ${labelFor(winner)} ${formatPoints(winner.pointsFor)} vs ${labelFor(other)} ${formatPoints(other.pointsFor)}`;
  }
  if (other && reason === 'pa') {
    return `${TIEBREAKER_REASON_LABEL.pa}: ${labelFor(winner)} ${formatPoints(winner.pointsAgainst)} vs ${labelFor(other)} ${formatPoints(other.pointsAgainst)}`;
  }

  // 3+ group (or a 2-group that fell through above, e.g. an unresolved tie): no single
  // pairwise comparison states a multi-step resolution precisely, so name the rule(s)
  // invoked anywhere in the chain AND spell out where each owner actually landed —
  // the names alone, in the order already decided, are the one thing always true.
  const order: Exclude<TiebreakerReason, 'none'>[] = ['h2h', 'pf', 'pa'];
  const present = order.filter((r) => fallbackReasons.includes(r));
  const ruleText = present.length
    ? present.map((r) => TIEBREAKER_REASON_LABEL[r]).join(', then ')
    : 'Seeding tiebreaker';
  const resolvedOrder = group.map((r) => labelFor(r)).join(' over ');
  return present.length ? `${ruleText}: ${resolvedOrder}` : `${ruleText} — ${resolvedOrder}`;
}

export function buildTieGroups<T extends TieGroupRow>(
  rows: T[],
  labelFor: (row: T) => string,
): TieGroupsResult {
  const letterByOwner = new Map<number, string[]>();
  const groups: TieGroup[] = [];

  function addLetter(ownerSeasonId: number, letter: string) {
    const existing = letterByOwner.get(ownerSeasonId);
    if (existing) existing.push(letter);
    else letterByOwner.set(ownerSeasonId, [letter]);
  }

  // (1): division-title ties, decided before anything else. `divisionTieReason` is only ever
  // set on the winner, which is exactly the signal that this division's title was contested.
  const winnersWithDivisionTie = rows.filter(
    (r) => r.kind === 'division_winner' && r.divisionTieReason !== 'none',
  );
  for (const winner of winnersWithDivisionTie) {
    const group = rows.filter((r) => r.division === winner.division && r.winPct === winner.winPct);
    const letter = String.fromCharCode(65 + groups.length);
    const legend = `Won the division — ${describeTie(group, winner, winner.divisionTieReason, winner.divisionTieH2h, [winner.divisionTieReason], labelFor)}`;
    groups.push({ letter, legend });
    for (const row of group) addLetter(row.ownerSeasonId, letter);
  }

  // (2) and (3): consecutive runs within each competition's own seed order.
  function scanPool(segment: T[]) {
    let i = 0;
    while (i < segment.length) {
      let j = i + 1;
      while (j < segment.length && segment[j].winPct === segment[i].winPct) j++;
      const group = segment.slice(i, j);
      if (group.length > 1 && group.some((r) => r.kind !== 'out_of_field')) {
        const letter = String.fromCharCode(65 + groups.length);
        const winner = group[0]; // segment is already best-first
        const legend = describeTie(
          group,
          winner,
          winner.tieReason,
          winner.tieH2h,
          group.map((r) => r.tieReason),
          labelFor,
        );
        groups.push({ letter, legend });
        for (const row of group) addLetter(row.ownerSeasonId, letter);
      }
      i = j;
    }
  }
  scanPool(rows.filter((r) => r.kind === 'division_winner'));
  scanPool(rows.filter((r) => r.kind !== 'division_winner'));

  return { letterByOwner, groups };
}

import { Container } from '@/components/container';
import { PageHeader } from '@/components/page-header';
import { loadCorner, loadMachineData } from '@/lib/odds/corner-query';
import { ForecastCharts } from './forecast-charts';
import { PlayoffMachine } from './playoff-machine';
import { iterations } from '@/lib/odds/corner';
export const metadata = {
  title: "Cohen's Corner",
  description: 'Weekly playoff and seed probabilities by Scott Cohen.',
};
export const revalidate = 900;
export const maxDuration = 120;

export default async function CohensCornerPage() {
  const [forecast, machine] = await Promise.all([loadCorner(), loadMachineData()]);
  return (
    <Container width="wide" as="div" className="flex flex-col gap-8 py-10">
      <PageHeader
        eyebrow={
          forecast
            ? forecast.season + ' · Through Week ' + forecast.week
            : 'In-season analytics'
        }
        title="Cohen's Corner"
        description="Playoff projections by Scott Cohen · Updated Tuesday afternoons ET"
      />
      {machine ? (
        <section aria-label="Playoff machine" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-bold tracking-tight text-foreground">
              Playoff Machine
            </h2>
            <p className="max-w-2xl text-sm text-muted">
              Pick a winner for each remaining game and see the playoff picture
              recompute live, using the same tiebreakers as the real seeding.
              Nothing here is saved.
            </p>
          </div>
          <PlayoffMachine data={machine} />
        </section>
      ) : null}
      {!forecast ? (
        <p>
          Projections will appear after the schedule is complete and the first
          week is settled.
        </p>
      ) : (
        <>
          <ForecastCharts {...forecast} />
          <details className="text-sm text-muted">
            <summary className="cursor-pointer font-semibold">
              How the projections work
            </summary>
            <p className="text-sm text-muted">
              Each forecast uses {iterations.toLocaleString('en-US')}{' '}
              simulations of the remaining schedule and the league’s
              tiebreakers. Scores are independent normal draws using each
              owner’s mean and sample SD through that week. Byes and missed
              entries are excluded from those estimates. With fewer than two
              scores, SD defaults to 35 points. Owners without scores use the
              league mean. A simulated 0% or 100% alone does not establish
              elimination or a clinch. Once all games are final, the table shows
              actual seeds.
            </p>
          </details>
        </>
      )}
    </Container>
  );
}

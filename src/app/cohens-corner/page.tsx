import { Container } from '@/components/container';
import { PageHeader } from '@/components/page-header';
import { loadCorner } from '@/lib/odds/corner-query';
import { ForecastCharts } from './forecast-charts';
import { iterations } from '@/lib/odds/corner';
export const metadata = {
  title: "Cohen's Corner",
  description: 'Weekly playoff and seed probabilities by Scott Cohen.',
};
export const revalidate = 900;
export const maxDuration = 120;

export default async function CohensCornerPage() {
  const forecast = await loadCorner();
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

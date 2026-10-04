// TREAT AS IMMUTABLE
import { useNavigate, useSearchParams } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import ReportsPanelContent from '@/components/ReportsPanelContent';

export default function ReportsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialReport = searchParams.get('report') ?? undefined;

  return (
    <>
      <Helmet>
        <title>Reports — ShopTrack 360</title>
        <meta name="description" content="ShopTrack 360 operational reports: timesheets, QA, NCR, receiving, compliance, and forms — filterable by S/N, task, WO, and date." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      {/* Visually hidden h1 for SEO/accessibility — the page header renders its own label */}
      <h1 className="sr-only">Reports — ShopTrack 360</h1>
      <ReportsPanelContent
        initialReport={initialReport}
        onClose={() => navigate('/')}
      />
    </>
  );
}

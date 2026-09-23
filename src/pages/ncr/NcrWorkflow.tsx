// Sub-component of /ncr — SEO owned by parent page (noindex)
import { Helmet } from '@dr.pogodin/react-helmet';
export { default } from '../../components/ncr/NcrWorkflow';
export function NcrWorkflowSeo() {
  return (
    <>
      <Helmet>
        <title>NCR Workflow — Live-ShopTrack</title>
        <meta name="description" content="NCR 6-step workflow — internal use only." />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      <h1 className="sr-only">NCR Workflow</h1>
    </>
  );
}

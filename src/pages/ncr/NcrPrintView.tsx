// Sub-component of /ncr — SEO owned by parent page (noindex)
import { Helmet } from '@dr.pogodin/react-helmet';
export { openPrintView } from '../../components/ncr/NcrPrintView';
export function NcrPrintViewSeo() {
  return (
    <>
      <Helmet>
        <title>NCR Print — Live-ShopTrack</title>
        <meta name="description" content="NCR Print view — internal use only." />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      <h1 className="sr-only">NCR Print</h1>
    </>
  );
}

// Sub-component of /ncr — SEO owned by parent page (noindex)
import { Helmet } from '@dr.pogodin/react-helmet';
export { default } from '../../components/ncr/NcrLog';
export function NcrLogSeo() {
  return (
    <>
      <Helmet>
        <title>NCR Log — Live-ShopTrack</title>
        <meta name="description" content="NCR Log — internal use only." />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      <h1 className="sr-only">NCR Log</h1>
    </>
  );
}

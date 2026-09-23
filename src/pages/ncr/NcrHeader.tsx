// Sub-component of /ncr — SEO owned by parent page (noindex)
import { Helmet } from '@dr.pogodin/react-helmet';
export { default } from '../../components/ncr/NcrHeader';
export function NcrHeaderSeo() {
  return (
    <>
      <Helmet>
        <title>NCR Header — Live-ShopTrack</title>
        <meta name="description" content="NCR Workflow header — internal use only." />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      <h1 className="sr-only">NCR Header</h1>
    </>
  );
}

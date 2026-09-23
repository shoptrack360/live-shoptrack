// Sub-component of /ncr — SEO owned by parent page (noindex)
import { Helmet } from '@dr.pogodin/react-helmet';
export { default } from '../../components/ncr/NcrSupersede';
export function NcrSupersedeSeo() {
  return (
    <>
      <Helmet>
        <title>Supersede NCR — Live-ShopTrack</title>
        <meta name="description" content="NCR supersession flow — internal use only." />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      <h1 className="sr-only">Supersede NCR</h1>
    </>
  );
}

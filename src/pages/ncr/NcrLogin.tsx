// Sub-component of /ncr — SEO owned by parent page (noindex)
import { Helmet } from '@dr.pogodin/react-helmet';
export { default } from '../../components/ncr/NcrLogin';
export function NcrLoginSeo() {
  return (
    <>
      <Helmet>
        <title>NCR Login — Live-ShopTrack</title>
        <meta name="description" content="NCR Workflow login — internal use only." />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      <h1 className="sr-only">NCR Login</h1>
    </>
  );
}

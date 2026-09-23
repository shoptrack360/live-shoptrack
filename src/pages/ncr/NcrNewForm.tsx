// Sub-component of /ncr — SEO owned by parent page (noindex)
import { Helmet } from '@dr.pogodin/react-helmet';
export { default } from '../../components/ncr/NcrNewForm';
export function NcrNewFormSeo() {
  return (
    <>
      <Helmet>
        <title>New NCR — Live-ShopTrack</title>
        <meta name="description" content="Initiate a new NCR — internal use only." />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      <h1 className="sr-only">New NCR</h1>
    </>
  );
}

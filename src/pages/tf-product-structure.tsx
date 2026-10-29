/**
 * /planning/tf-product-structure — TF-200 Product Structure
 */
import { Helmet } from '@dr.pogodin/react-helmet';
import ProductStructurePage from './product-structure';

export default function TfProductStructurePage() {
  return (
    <>
      <Helmet>
        <title>TF-200 Product Structure — ShopTrack 360</title>
        <meta name="description" content="TF-200 product structure management — S/N assignment, Rev control, and baseline records." />
      </Helmet>
      <h1 className="sr-only">TF-200 Product Structure</h1>
      <ProductStructurePage
        productLine="TF-200"
        pageTitle="TF-200 Product Structure"
        accentColor="--primary"
      />
    </>
  );
}

/**
 * /planning/qd-product-structure — QD-400 Product Structure
 */
import { Helmet } from '@dr.pogodin/react-helmet';
import ProductStructurePage from './product-structure';

export default function QdProductStructurePage() {
  return (
    <>
      <Helmet>
        <title>QD-400 Product Structure — ShopTrack 360</title>
        <meta name="description" content="QD-400 product structure management — S/N assignment, Rev control, and baseline records." />
      </Helmet>
      <h1 className="sr-only">QD-400 Product Structure</h1>
      <ProductStructurePage
        productLine="QD-400"
        pageTitle="QD-400 Product Structure"
        accentColor="--portal-status-purple"
      />
    </>
  );
}

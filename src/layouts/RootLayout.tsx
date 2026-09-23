import { Helmet } from '@dr.pogodin/react-helmet';
import { type ReactElement } from 'react';
import { ScrollRestoration, useLocation } from 'react-router';

import HomepageSameAsJsonLd from '@/components/HomepageSameAsJsonLd';
import Website from '@/layouts/Website';
import Header from '@/layouts/parts/Header';
import Footer from '@/layouts/parts/Footer';

interface RootLayoutProps {
  children: ReactElement;
}

/** Pages that manage their own full-screen chrome — no shared header/footer. */
const STANDALONE_PATHS = ['/ncr'];

export default function RootLayout({ children }: RootLayoutProps) {
  const location = useLocation();
  const standalone = STANDALONE_PATHS.includes(location.pathname);

  return (
    <Website>
      <Helmet>
        <title>ShopTrack Live — Secure Portal</title>
        <meta name="description" content="ShopTrack Live corporate access portal. Authorized personnel only." />
      </Helmet>
      <HomepageSameAsJsonLd />
      <ScrollRestoration />
      {!standalone && <Header />}
      {children}
      {!standalone && <Footer />}
    </Website>
  );
}

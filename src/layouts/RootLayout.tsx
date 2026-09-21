import { Helmet } from '@dr.pogodin/react-helmet';
import { type ReactElement } from 'react';
import { ScrollRestoration } from 'react-router';

import HomepageSameAsJsonLd from '@/components/HomepageSameAsJsonLd';
import Website from '@/layouts/Website';

/**
 * Root layout — fullscreen portal mode.
 * Header and footer are intentionally omitted; the portal UI is self-contained.
 */
interface RootLayoutProps {
  children: ReactElement;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <Website>
      <Helmet>
        <title>ShopTrack Live — Secure Portal</title>
        <meta name="description" content="ShopTrack Live corporate access portal. Authorized personnel only." />
      </Helmet>
      <HomepageSameAsJsonLd />
      <ScrollRestoration />
      {children}
    </Website>
  );
}

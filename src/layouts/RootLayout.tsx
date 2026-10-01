import { Helmet } from '@dr.pogodin/react-helmet';
import { type ReactElement } from 'react';
import { ScrollRestoration } from 'react-router';

import HomepageSameAsJsonLd from '@/components/HomepageSameAsJsonLd';
import Website from '@/layouts/Website';
import FooterController from '@/layouts/parts/FooterController';

interface RootLayoutProps {
  children: ReactElement;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <Website>
      <Helmet>
        <title>ShopTrack 360 — Secure Portal</title>
        <meta name="description" content="ShopTrack 360 corporate access portal. Authorized personnel only." />
        <link rel="preconnect" href="https://datastudio.google.com" />
        <link rel="preconnect" href="https://lookerstudio.google.com" />
      </Helmet>
      <HomepageSameAsJsonLd />
      <ScrollRestoration />
      <FooterController />
      {children}
    </Website>
  );
}

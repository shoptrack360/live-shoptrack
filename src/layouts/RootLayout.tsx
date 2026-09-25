import { Helmet } from '@dr.pogodin/react-helmet';
import { type ReactElement } from 'react';
import { ScrollRestoration } from 'react-router';

import HomepageSameAsJsonLd from '@/components/HomepageSameAsJsonLd';
import Website from '@/layouts/Website';

interface RootLayoutProps {
  children: ReactElement;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <Website>
      <Helmet>
        <title>ShopTrack Live — Secure Portal</title>
        <meta name="description" content="ShopTrack Live corporate access portal. Authorized personnel only." />
        <link rel="preconnect" href="https://datastudio.google.com" />
        <link rel="preconnect" href="https://lookerstudio.google.com" />
      </Helmet>
      <HomepageSameAsJsonLd />
      <ScrollRestoration />
      {children}
    </Website>
  );
}

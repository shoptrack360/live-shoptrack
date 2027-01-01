import { Helmet } from '@dr.pogodin/react-helmet';
import { type ReactElement } from 'react';
import { ScrollRestoration } from 'react-router';

import HomepageSameAsJsonLd from '@/components/HomepageSameAsJsonLd';
import Website from '@/layouts/Website';

interface RootLayoutProps {
  children: ReactElement;
}

export default function RootLayout({ children }: RootLayoutProps) {
  const isAiDomain = typeof window !== "undefined" && window.location.hostname.endsWith("shoptrack360.ai");
  const faviconHref = isAiDomain ? "/New-favican-ai.png" : "/airo-assets/images/logo/favicon";
  return (
    <Website>
      <Helmet>
        <title>ShopTrack 360 — Secure Portal</title>
        <meta name="description" content="ShopTrack 360 corporate access portal. Authorized personnel only." />
        <link rel="preconnect" href="https://datastudio.google.com" />
        <link rel="preconnect" href="https://lookerstudio.google.com" />
        <link id="app-favicon" rel="icon" type="image/png" href={faviconHref} />
      </Helmet>
      <HomepageSameAsJsonLd />
      <ScrollRestoration />
      {children}
    </Website>
  );
}

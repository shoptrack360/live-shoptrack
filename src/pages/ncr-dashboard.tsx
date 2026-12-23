import React from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { NcrProcessDashboard } from '@/components/ReportsSection';

export default function NcrDashboardPage() {
  const navigate = useNavigate();
  return (
    <>
      <Helmet>
        <title>NCR Process Dashboard — ShopTrack 360</title>
        <meta name="description" content="NCR process KPIs, workflow pipeline, and data grid for ShopTrack 360 quality operations." />
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className="flex flex-col h-screen overflow-hidden" style={{ background: 'hsl(var(--background))' }}>
        <h1 className="sr-only">NCR Process Dashboard</h1>
        {/* NcrProcessDashboard owns its own header with back button */}
        <div className="flex-1 overflow-hidden">
          <NcrProcessDashboard onBack={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }} />
        </div>
      </div>
    </>
  );
}

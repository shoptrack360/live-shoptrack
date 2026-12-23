// Routes — last updated 2026-09-22
import { RouteObject } from 'react-router';
import 'react';
import HomePage from './pages/index';
import TimesheetPage from './pages/timesheet';
import AdminPage from './pages/admin';
// Eager import so renderToString doesn't hit a Suspense boundary on 404 routes
// and abort to client rendering. The prod 404 page is tiny; the dev-tools
// variant stays lazy because it pulls in dev-only code we don't want in
// production bundles.
import ProdNotFoundPage from './pages/_404';
import PlanningPage from './pages/planning';
import TfProductStructurePage from './pages/tf-product-structure';
import QdProductStructurePage from './pages/qd-product-structure';
import NcrPage from './pages/ncr';
import WoTrackerPage from './pages/wo-tracker';
import QaTrackerPage from './pages/qa-tracker';
import ReceivingPage from './pages/receiving';
import EmployeeTrainingPage from './pages/employee-training';
import ToolingCertPage from './pages/tooling-cert';
import WoTemplatePage from './pages/wo-template';
import TenantAdminPage from './pages/tenant-admin';
import Owner360Page from './pages/owner-360';
import OnboardingPage from './pages/onboarding';
import QrLoginPage from './pages/qr-login';
import QrGeneratePage from './pages/qr-generate';
import SystemStatusPage from './pages/system-status';
import MetricsPage from './pages/metrics';
import GDashPage from './pages/gdash';
import KpisDashPage from './pages/kpis-dash';
import InventoryPage from './pages/inventory';
import StockroomPage from './pages/stockroom';
import StockroomMovementReportPage from './pages/reports/stockroom-movement';
import RecInspectionReportPage from './pages/reports/rec-inspection';
import RecNcrReportPage from './pages/reports/rec-ncr';
import InventoryReportPage from './pages/reports/inventory';
import SupportKbPage from './pages/support-kb';
import PlatformGuidePage from './pages/platform-guide';
import ReportsPage from './pages/reports';
import SystemOverviewPage from './pages/system-overview';
import MroDashboardPage from './pages/mro-dashboard';
import WoLibraryPage from './pages/wo-library';
import InstructionsPage from './pages/instructions';
import TeamHoursReportPage from './pages/team-hours-report';
import TimesheetDashboardPage from './pages/timesheet-dashboard';
import NcrDashboardPage from './pages/ncr-dashboard';
import DeliveryReadinessPage from './pages/delivery-readiness';
import HubPrototype from './pages/hub-prototype';
import PirBookPage from './pages/pir-book';

const NotFoundPage = /* Airo standalone 404 */ ProdNotFoundPage;

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <HomePage />,
  },
  {
    path: '/timesheet',
    element: <TimesheetPage />,
  },
  {
    path: '/wo-tracker',
    element: <WoTrackerPage />,
  },
  {
    path: '/admin',
    element: <AdminPage />,
  },
  {
    path: '/planning',
    element: <PlanningPage />,
  },
  {
    path: '/planning/tf-product-structure',
    element: <TfProductStructurePage />,
  },
  {
    path: '/planning/qd-product-structure',
    element: <QdProductStructurePage />,
  },
  {
    path: '/ncr',
    element: <NcrPage />,
  },
  {
    path: '/qa-tracker',
    element: <QaTrackerPage />,
  },
  {
    path: '/receiving',
    element: <ReceivingPage />,
  },
  {
    path: '/employee-training',
    element: <EmployeeTrainingPage />,
  },
  {
    path: '/tooling-cert',
    element: <ToolingCertPage />,
  },
  {
    path: '/wo-template',
    element: <WoTemplatePage />,
  },
  {
    path: '/tenant-admin',
    element: <TenantAdminPage />,
  },
  {
    path: '/owner-360',
    element: <Owner360Page />,
  },
  {
    path: '/onboarding',
    element: <OnboardingPage />,
  },
  {
    path: '/qr-login',
    element: <QrLoginPage />,
  },
  {
    path: '/qr-generate',
    element: <QrGeneratePage />,
  },
  {
    path: '/system-status',
    element: <SystemStatusPage />,
  },
  {
    path: '/metrics',
    element: <MetricsPage />,
  },
  {
    path: '/gdash',
    element: <GDashPage />,
  },
  {
    path: '/kpis-dash',
    element: <KpisDashPage />,
  },
  {
    path: '/inventory',
    element: <InventoryPage />,
  },
  {
    path: '/stockroom',
    element: <StockroomPage />,
  },
  {
    path: '/reports/rec-inspection',
    element: <RecInspectionReportPage />,
  },
  {
    path: '/reports/stockroom-movement',
    element: <StockroomMovementReportPage />,
  },
  {
    path: '/reports/rec-ncr',
    element: <RecNcrReportPage />,
  },
  {
    path: '/reports/inventory',
    element: <InventoryReportPage />,
  },
  {
    path: '/team-hours-report',
    element: <TeamHoursReportPage />,
  },
  {
    path: '/timesheet-dashboard',
    element: <TimesheetDashboardPage />,
  },
  {
    path: '/ncr-dashboard',
    element: <NcrDashboardPage />,
  },
  {
    path: '/support-kb',
    element: <SupportKbPage />,
  },
  {
    path: '/platform-guide',
    element: <PlatformGuidePage />,
  },
  {
    path: '/reports',
    element: <ReportsPage />,
  },
  {
    path: '/pir-book',
    element: <PirBookPage />,
  },
  {
    path: '/delivery-readiness',
    element: <DeliveryReadinessPage />,
  },
  {
    path: '/system-overview',
    element: <SystemOverviewPage />,
  },
  {
    path: '/instructions',
    element: <InstructionsPage />,
  },
  {
    path: '/hub-prototype',
    element: <HubPrototype />,
  },
  {
    path: '/mro-dashboard',
    element: <MroDashboardPage />,
  },
  {
    path: '/wo-library',
    element: <WoLibraryPage />,
  },
  {
    id: 'airo-not-found',
    path: '*',
    element: <NotFoundPage />,
  },
];

// Types for type-safe navigation
export type Path = '/' | '/timesheet' | '/wo-tracker' | '/admin' | '/planning';

export type Params = Record<string, string | undefined>;

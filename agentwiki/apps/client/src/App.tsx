import { AgentSessionRegistryProvider } from './features/agent-session/AgentSessionRegistry';
import React, { lazy, Suspense, useState } from 'react';
import { RouterProvider, Routes, Route, Navigate, createBrowserRouter, createMemoryRouter, useLocation, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RouteSeo } from './components/RouteSeo';
import { SignInProgress } from './features/auth/SignInProgress';
import { safeUniHubReturnTo, workspaceSignInCallback } from './features/auth/unihubNavigation';
const GuideLayout = lazy(() => import('./features/guide/GuideLayout').then((module) => ({ default: module.GuideLayout })));
import {
  SpaceWorkspaceProvider,
  type SpaceWorkspaceMode,
} from './features/space-workspace/SpaceWorkspaceContext';
import { NavigationGuardProvider } from './features/space-workspace/workspaceNavigation';
import { BillingProvider } from './features/billing/BillingContext';

const Layout = lazy(() => import('./components/Layout').then((module) => ({ default: module.Layout })));
const ProductPage = lazy(() => import('./features/about/ProductPage').then((module) => ({ default: module.ProductPage })));
const BrandPage = lazy(() => import('./features/about/BrandPage').then((module) => ({ default: module.BrandPage })));
const UniHubPage = lazy(() => import('./features/auth/UniHubPage'));
const Dashboard = lazy(() => import('./features/dashboard/Dashboard').then((module) => ({ default: module.Dashboard })));
const NotesPage = lazy(() => import('./features/page-notes/NotesPage').then((module) => ({ default: module.NotesPage })));
const SearchResults = lazy(() => import('./features/search/SearchResults').then((module) => ({ default: module.SearchResults })));
const Profile = lazy(() => import('./features/profile/Profile').then((module) => ({ default: module.Profile })));
const ForcePasswordChange = lazy(() => import('./features/auth/ForcePasswordChange').then((module) => ({ default: module.ForcePasswordChange })));
const SpaceMembers = lazy(() => import('./features/space/SpaceMembers').then((module) => ({ default: module.SpaceMembers })));
const UsageGuide = lazy(() => import('./features/about/UsageGuide').then((module) => ({ default: module.UsageGuide })));
const OnboardPage = lazy(() => import('./features/about/OnboardPage').then((module) => ({ default: module.OnboardPage })));
const OnboardDevicePage = lazy(() => import('./features/about/OnboardDevicePage').then((module) => ({ default: module.OnboardDevicePage })));
const ObsidianGuide = lazy(() => import('./features/guide/ObsidianGuide').then((module) => ({ default: module.ObsidianGuide })));
const DocsOverview = lazy(() => import('./features/docs/DocsOverview').then((module) => ({ default: module.DocsOverview })));
const DocsArchitecture = lazy(() => import('./features/docs/DocsArchitecture').then((module) => ({ default: module.DocsArchitecture })));
const DocsFeatures = lazy(() => import('./features/docs/DocsFeatures').then((module) => ({ default: module.DocsFeatures })));
const DocsSecurity = lazy(() => import('./features/docs/DocsSecurity').then((module) => ({ default: module.DocsSecurity })));
const DocsSync = lazy(() => import('./features/docs/DocsSync').then((module) => ({ default: module.DocsSync })));
const SpaceSettings = lazy(() => import('./features/space/SpaceSettings').then((module) => ({ default: module.SpaceSettings })));
const AdminPage = lazy(() => import('./features/admin/AdminPage').then((module) => ({ default: module.AdminPage })));
const SpaceWorkspace = lazy(() => import('./features/space-workspace/SpaceWorkspace').then((module) => ({ default: module.SpaceWorkspace })));

const AgentList = lazy(() => import('./features/agent/AgentList').then((module) => ({ default: module.AgentList })));
const AgentDetail = lazy(() => import('./features/agent/AgentDetail').then((module) => ({ default: module.AgentDetail })));
const SourcesPage = lazy(() => import('./features/source/SourcesPage').then((module) => ({ default: module.SourcesPage })));
const LegacyRunsRoute = lazy(() => import('./features/source/SourcesPage').then((module) => ({ default: module.LegacyRunsRoute })));
const ReviewPage = lazy(() => import('./features/review/ReviewPage').then((module) => ({ default: module.ReviewPage })));
const NotificationsPage = lazy(() => import('./features/notifications/Notifications').then((module) => ({ default: module.NotificationsPage })));
const PageEditor = lazy(() => import('./features/page/PageEditor').then((module) => ({ default: module.PageEditor })));
const PageVersionHistory = lazy(() => import('./features/page/PageVersionHistory').then((module) => ({ default: module.PageVersionHistory })));
const PagePreview = lazy(() => import('./features/page/PagePreview').then((module) => ({ default: module.PagePreview })));
const KnowledgeGraph = lazy(() => import('./features/knowledge/KnowledgeGraph').then((module) => ({ default: module.KnowledgeGraph })));
const CollaborationWorkspace = lazy(() => import('./features/collaboration/CollaborationWorkspace').then((module) => ({ default: module.CollaborationWorkspace })));
const TemplateEditor = lazy(() => import('./features/collaboration/TemplateEditor').then((module) => ({ default: module.TemplateEditor })));
const RunStartWizard = lazy(() => import('./features/collaboration/RunStartWizard').then((module) => ({ default: module.RunStartWizard })));
const RunDashboard = lazy(() => import('./features/collaboration/RunDashboard').then((module) => ({ default: module.RunDashboard })));
const TaskboardPage = lazy(() => import('./features/taskboard/TaskboardPage').then((module) => ({ default: module.TaskboardPage })));
const PageTemplateManager = lazy(() => import('./features/page-templates/PageTemplateManager')
  .then((module) => ({ default: module.PageTemplateManager })));

const NewContentPage = lazy(() => import('./features/page-templates/NewContentPage').then((module) => ({ default: module.NewContentPage })));

const RouteLoading: React.FC = () => {
  const { t } = useLanguage();
  return <div className="py-8 text-center text-gray-500">{t('common.loading')}</div>;
};

const WorkspaceRoute: React.FC<{
  mode: SpaceWorkspaceMode;
  pageRoute?: boolean;
  children: React.ReactNode;
}> = ({ mode, pageRoute = false, children }) => {
  const location = useLocation();
  const { id, spaceId } = useParams<{ id?: string; spaceId?: string }>();
  // Directory navigation already knows the owning Space. Carry that identity
  // through the in-app route transition so the shared workspace shell can
  // hydrate and start its Space request immediately. Direct/deep links still
  // resolve the Space from the loaded page as before.
  const routedSpaceId = pageRoute && location.state && typeof location.state === 'object'
    && 'workspaceSpaceId' in location.state && typeof location.state.workspaceSpaceId === 'string'
    ? location.state.workspaceSpaceId
    : undefined;
  return (
    <Suspense fallback={<RouteLoading />}><SpaceWorkspace
      mode={mode}
      spaceId={pageRoute ? routedSpaceId : (spaceId ?? id)}
      pageId={pageRoute ? id : undefined}
      showDirectory={mode !== 'section'}
    >
      {children}
    </SpaceWorkspace></Suspense>
  );
};

// Reuse section loading chrome so additional lazy sections keep startup bytes bounded.
const SectionRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <WorkspaceRoute mode="section"><Suspense fallback={<RouteLoading />}>{children}</Suspense></WorkspaceRoute>
);

export const safeNativeReturnTo = safeUniHubReturnTo;

export const ProtectedRoute: React.FC<{ children: React.ReactNode; allowSignedOut?: boolean }> = ({ children, allowSignedOut }) => {
  const { token, user, fromAnotherTab } = useAuth();
  const location = useLocation();
  const workspaceReturnTo = location.pathname + location.search + location.hash;
  if (!token && !allowSignedOut) {
    return <Navigate to="/?intent=workspace#login" replace state={{ workspaceReturnTo }} />;
  }
  if (token && user?.mustChangePassword && location.pathname !== '/change-password') {
    const state = fromAnotherTab ? null : { passwordUserId: user.id, passwordReturnTo: workspaceReturnTo };
    return <Navigate to="/change-password" replace state={state} />;
  }
  return <>{children}</>;
};

const AppRoutes: React.FC = () => {
  const callback = workspaceSignInCallback(useLocation());
  const { user } = useAuth();
  if (callback) {
    return <Suspense fallback={<SignInProgress />}><UniHubPage workspaceCallback={callback} /></Suspense>;
  }
  const workspaceUserId = typeof user?.id === 'string' && user.id ? user.id : 'authenticated';
  return (
    <AgentSessionRegistryProvider key={workspaceUserId} userId={workspaceUserId}>
    <SpaceWorkspaceProvider userId={workspaceUserId}>
    <RouteSeo />
    <Routes>
      <Route element={<ProtectedRoute><Suspense fallback={<RouteLoading />}><Layout /></Suspense></ProtectedRoute>}>
        <Route path="/dashboard" element={<Suspense fallback={<RouteLoading />}><Dashboard /></Suspense>} />
        <Route path="/spaces/:id/new" element={<SectionRoute><NewContentPage /></SectionRoute>} />
        <Route path="/spaces/:id" element={<WorkspaceRoute mode="directory"><></></WorkspaceRoute>} />
        <Route path="/pages/:id" element={<WorkspaceRoute mode="read" pageRoute><Suspense fallback={<RouteLoading />}><PagePreview /></Suspense></WorkspaceRoute>} />
        <Route path="/pages/:id/edit" element={<WorkspaceRoute mode="edit" pageRoute><Suspense fallback={<RouteLoading />}><PageEditor /></Suspense></WorkspaceRoute>} />
        <Route path="/pages/:id/versions" element={<WorkspaceRoute mode="versions" pageRoute><Suspense fallback={<RouteLoading />}><PageVersionHistory /></Suspense></WorkspaceRoute>} />
        <Route path="/search" element={<Suspense fallback={<RouteLoading />}><SearchResults /></Suspense>} />
        <Route path="/spaces/:spaceId/graph" element={<SectionRoute><KnowledgeGraph /></SectionRoute>} />
        <Route path="/spaces/:id/members" element={<SectionRoute><SpaceMembers /></SectionRoute>} />
        <Route path="/spaces/:id/settings" element={<SectionRoute><SpaceSettings /></SectionRoute>} />
        <Route path="/spaces/:id/settings/page-templates" element={<SectionRoute><PageTemplateManager /></SectionRoute>} />
        <Route path="/spaces/:id/docs" element={<WorkspaceRoute mode="section"><Navigate to="../sources" relative="path" replace /></WorkspaceRoute>} />
        <Route path="/change-password" element={<Suspense fallback={<RouteLoading />}><ForcePasswordChange /></Suspense>} />
        <Route path="/profile" element={<Suspense fallback={<RouteLoading />}><Profile /></Suspense>} />
        <Route path="/agents" element={<Suspense fallback={<RouteLoading />}><AgentList /></Suspense>} />
        <Route path="/agents/:id" element={<Suspense fallback={<RouteLoading />}><AgentDetail /></Suspense>} />
        <Route path="/spaces/:id/sources" element={<SectionRoute><SourcesPage /></SectionRoute>} />
        <Route path="/spaces/:id/runs/:runId" element={<SectionRoute><LegacyRunsRoute /></SectionRoute>} />
        <Route path="/spaces/:id/runs" element={<SectionRoute><LegacyRunsRoute /></SectionRoute>} />
        <Route path="/spaces/:id/collaboration" element={<SectionRoute><CollaborationWorkspace /></SectionRoute>} />
        <Route path="/spaces/:id/collaboration/templates/new" element={<SectionRoute><TemplateEditor mode="create" /></SectionRoute>} />
        <Route path="/spaces/:id/collaboration/templates/:templateId" element={<SectionRoute><TemplateEditor mode="edit" /></SectionRoute>} />
        <Route path="/spaces/:id/collaboration/templates/:templateId/start" element={<SectionRoute><RunStartWizard /></SectionRoute>} />
        <Route path="/spaces/:id/collaboration/runs/:runId" element={<SectionRoute><RunDashboard /></SectionRoute>} />
        <Route path="/spaces/:id/taskboard" element={<SectionRoute><TaskboardPage /></SectionRoute>} />
        <Route path="/spaces/:id/notes" element={<SectionRoute><NotesPage /></SectionRoute>} />
        <Route path="/review" element={<Suspense fallback={<RouteLoading />}><ReviewPage /></Suspense>} />
        <Route path="/notifications" element={<Suspense fallback={<RouteLoading />}><NotificationsPage /></Suspense>} />
        <Route path="/admin" element={<Suspense fallback={<RouteLoading />}><AdminPage /></Suspense>} />
      </Route>
      <Route path="/" element={<Suspense fallback={<RouteLoading />}><ProductPage /></Suspense>} />
      <Route path="/brand" element={<Suspense fallback={<RouteLoading />}><BrandPage /></Suspense>} />
      <Route path="/en/brand" element={<Suspense fallback={<RouteLoading />}><BrandPage routeLocale="en" /></Suspense>} />
      <Route path="/unihub" element={<Suspense fallback={<RouteLoading />}><UniHubPage /></Suspense>} />
      <Route path="/guide" element={<Suspense fallback={<RouteLoading />}><GuideLayout><UsageGuide /></GuideLayout></Suspense>} />
      <Route path="/guide/agent-onboard" element={<Suspense fallback={<RouteLoading />}><GuideLayout><OnboardPage /></GuideLayout></Suspense>} />
      <Route path="/guide/obsidian" element={<Suspense fallback={<RouteLoading />}><GuideLayout><ObsidianGuide /></GuideLayout></Suspense>} />
      <Route path="/settings/integrations" element={<Navigate to="/guide/obsidian" replace />} />
      <Route path="/guide/docs" element={<Suspense fallback={<RouteLoading />}><GuideLayout><DocsOverview /></GuideLayout></Suspense>} />
      <Route path="/guide/docs/architecture" element={<Suspense fallback={<RouteLoading />}><GuideLayout><DocsArchitecture /></GuideLayout></Suspense>} />
      <Route path="/guide/docs/features" element={<Suspense fallback={<RouteLoading />}><GuideLayout><DocsFeatures /></GuideLayout></Suspense>} />
      <Route path="/guide/docs/security" element={<Suspense fallback={<RouteLoading />}><GuideLayout><DocsSecurity /></GuideLayout></Suspense>} />
      <Route path="/guide/docs/sync" element={<Suspense fallback={<RouteLoading />}><GuideLayout><DocsSync /></GuideLayout></Suspense>} />
      <Route path="/onboard" element={<Navigate to="/guide/agent-onboard" replace />} />
      <Route path="/onboard/device" element={<ProtectedRoute allowSignedOut><Suspense fallback={<RouteLoading />}><OnboardDevicePage /></Suspense></ProtectedRoute>} />
      <Route path="/docs" element={<Navigate to="/guide/docs" replace />} />
      <Route path="/docs/architecture" element={<Navigate to="/guide/docs/architecture" replace />} />
      <Route path="/docs/features" element={<Navigate to="/guide/docs/features" replace />} />
      <Route path="/docs/security" element={<Navigate to="/guide/docs/security" replace />} />
      <Route path="/docs/sync" element={<Navigate to="/guide/docs/sync" replace />} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
    </SpaceWorkspaceProvider>
    </AgentSessionRegistryProvider>
  );
};

const AppProviders: React.FC = () => (
  <LanguageProvider>
    <ErrorBoundary>
      <AuthProvider>
        <BillingProvider>
          <NavigationGuardProvider>
            <AppRoutes />
          </NavigationGuardProvider>
        </BillingProvider>
      </AuthProvider>
    </ErrorBoundary>
  </LanguageProvider>
);

const appShellRoutes = [{
  path: '*',
  element: <AppProviders />,
}];

export const createAppRouter = () => createBrowserRouter(appShellRoutes);
export const createAppMemoryRouter = (initialEntry: string) => createMemoryRouter(
  appShellRoutes,
  { initialEntries: [initialEntry] },
);

function App({ router: suppliedRouter }: { router?: ReturnType<typeof createAppRouter> } = {}) {
  const [router] = useState(() => suppliedRouter ?? createAppRouter());
  return (
    <RouterProvider router={router} />
  );
}

export default App;

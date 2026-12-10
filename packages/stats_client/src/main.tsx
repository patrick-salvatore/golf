import { Router, Route, Navigate } from '@solidjs/router';
import { lazy, type JSX } from 'solid-js';
import { AuthProvider } from './context/auth_provider';
import { OnboardingProvider } from './context/onboarding_provider';
import { AppProvider } from './context/app_provider';
import Header from './components/header';
import InstallPrompt from './pwa/install_prompt';
import UpdatePrompt from './pwa/update_prompt';
import { Dialog } from './components/dialog';
import Login from './pages/login';

// ── Clubhouse Harness Hub ─────────────────────────────────────────────────────
const ClubhouseHome = lazy(() => import('./pages/clubhouse_home'));
const Settings = lazy(() => import('./pages/settings'));
const SettingsTracking = lazy(() => import('./pages/settings_tracking'));

// ── Money Games Sub-App (/bets/*) ─────────────────────────────────────────────
const BetsHome = lazy(() => import('./pages/bets/bets_home'));
const NewMatch = lazy(() => import('./pages/bets/new_match'));
const JoinMatch = lazy(() => import('./pages/bets/join_match'));
const LiveMatch = lazy(() => import('./pages/bets/live_match'));
const MatchSummary = lazy(() => import('./pages/bets/match_summary'));
const BetsHistory = lazy(() => import('./pages/bets/bets_history'));
const SeriesList = lazy(() => import('./pages/bets/series_list'));
const RulesPlaybook = lazy(() => import('./pages/bets/rules_playbook'));

// ── Golf Stats Sub-App (/stats/*) ─────────────────────────────────────────────
const StatsHome = lazy(() => import('./pages/home'));
const RoundTracker = lazy(() => import('./pages/round_tracker/round_tracker'));
const History = lazy(() => import('./pages/history'));
const Dashboard = lazy(() => import('./pages/dashboard'));
const Compare = lazy(() => import('./pages/compare'));
const Bag = lazy(() => import('./pages/bag'));
const Onboarding = lazy(() => import('./pages/onboarding'));

// ── Course builder ────────────────────────────────────────────────────────────
const CourseManager = lazy(() => import('./pages/course_manager'));
const CreateCourseForm = lazy(() =>
  import('./pages/course_creator/create_course_form').then((m) => ({
    default: m.default,
  })),
);
const CourseCreator = lazy(() =>
  import('./pages/course_creator/course_creator').then((m) => ({
    default: m.default,
  })),
);

// ── GPS Caddy ─────────────────────────────────────────────────────────────────
const CaddyHome = lazy(() =>
  import('./pages/caddy/caddy_home').then((m) => ({ default: m.default })),
);
const Caddy = lazy(() =>
  import('./pages/caddy/caddy').then((m) => ({ default: m.default })),
);

// ── Layouts ───────────────────────────────────────────────────────────────────
// HarnessLayout: Shared Clubhouse shell (no bag onboarding gate so Money Games
// friends can jump straight into a match!)
const HarnessLayout = (props: { children?: JSX.Element }) => (
  <AppProvider>
    <Header />
    {props.children}
    <InstallPrompt />
    <UpdatePrompt />
    <Dialog />
  </AppProvider>
);

// StatsLayout: Wraps Stats sub-app routes with Golf Bag OnboardingProvider
const StatsLayout = (props: { children?: JSX.Element }) => (
  <AppProvider>
    <OnboardingProvider fallback={<Onboarding />}>
      <Header />
      {props.children}
      <InstallPrompt />
      <UpdatePrompt />
      <Dialog />
    </OnboardingProvider>
  </AppProvider>
);

// Caddy is full-screen — no header
const FullscreenLayout = (props: { children?: JSX.Element }) => (
  <AppProvider>
    {props.children}
    <Dialog />
  </AppProvider>
);

// ── Routes ────────────────────────────────────────────────────────────────────
const AuthenticatedApp = () => (
  <Router>
    {/* Clubhouse Harness + Money Games + Shared Settings/Tools */}
    <Route path="/" component={HarnessLayout}>
      <Route path="/" component={ClubhouseHome} />
      <Route path="/settings" component={Settings} />
      <Route path="/settings/tracking" component={SettingsTracking} />

      {/* Money Games Sub-App */}
      <Route path="/bets" component={BetsHome} />
      <Route path="/bets/new" component={NewMatch} />
      <Route path="/bets/join" component={JoinMatch} />
      <Route path="/bets/join/:code" component={JoinMatch} />
      <Route path="/bets/history" component={BetsHistory} />
      <Route path="/bets/series" component={SeriesList} />
      <Route path="/bets/guide" component={RulesPlaybook} />
      <Route path="/bets/:id" component={LiveMatch} />
      <Route path="/bets/:id/summary" component={MatchSummary} />

      {/* GPS Caddy & Course Builder */}
      <Route path="/caddy" component={CaddyHome} />
      <Route path="/courses" component={CourseManager} />
      <Route path="/courses/new" component={CreateCourseForm} />
      <Route path="/courses/:id/edit" component={CourseCreator} />
    </Route>

    {/* Golf Stats Sub-App (scoped bag onboarding) */}
    <Route path="/stats" component={StatsLayout}>
      <Route path="/" component={StatsHome} />
      <Route path="/analytics" component={Dashboard} />
      <Route path="/compare" component={Compare} />
      <Route path="/track" component={RoundTracker} />
      <Route path="/track/:id" component={RoundTracker} />
      <Route path="/history" component={History} />
      <Route path="/bag" component={Bag} />
    </Route>

    {/* Legacy Stats Route Redirects (preserve bookmarks & existing links) */}
    <Route path="/track" component={() => <Navigate href="/stats/track" />} />
    <Route path="/track/:id" component={() => <Navigate href="/stats/history" />} />
    <Route path="/history" component={() => <Navigate href="/stats/history" />} />
    <Route path="/bag" component={() => <Navigate href="/stats/bag" />} />

    {/* Full-screen layout — GPS caddy view */}
    <Route path="/caddy" component={FullscreenLayout}>
      <Route path="/:courseId" component={Caddy} />
    </Route>

    <Route path="*param" component={() => <Navigate href="/" />} />
  </Router>
);

function App() {
  return (
    <AuthProvider unauthenticated={<Login />}>
      <AuthenticatedApp />
    </AuthProvider>
  );
}

export default App;

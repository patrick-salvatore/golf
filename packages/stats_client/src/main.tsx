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
// import { CourseCreator } from './pages/course_creator';

const Home = lazy(() => import('./pages/home'));
const RoundTracker = lazy(() => import('./pages/round_tracker/round_tracker'));
const History = lazy(() => import('./pages/history'));
const Dashboard = lazy(() => import('./pages/dashboard'));
const Compare = lazy(() => import('./pages/compare'));
const Bag = lazy(() => import('./pages/bag'));
const Onboarding = lazy(() => import('./pages/onboarding'));

// Layout for authenticated users
const AuthenticatedLayout = (props: { children?: JSX.Element }) => {
  return (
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
};

// Authenticated app routes
const AuthenticatedApp = () => {
  return (
    <Router root={AuthenticatedLayout}>
      <Route path="/" component={Home} />
      <Route path="/bag" component={Bag} />
      <Route path="/track" component={RoundTracker} />
      <Route path="/track/:id" component={RoundTracker} />
      <Route path="/history" component={History} />
      <Route path="/stats" component={Dashboard} />
      <Route path="/stats/compare" component={Compare} />
      <Route path="*param" component={() => <Navigate href="/" />} />
    </Router>
  );
};

function App() {
  return (
    <AuthProvider unauthenticated={<Login />}>
      <AuthenticatedApp />
    </AuthProvider>
  );
}

export default App;

import { createBrowserRouter, RouterProvider } from 'react-router';
import { AppShell } from './components/AppShell';
import { Home } from './screens/Home';
import { NotFound, RouteError } from './screens/RouteError';
import * as onboarding from './screens/onboarding/routes';
import * as practice from './screens/practice/routes';
import * as cards from './screens/cards/routes';
import * as records from './screens/records/routes';
import * as me from './screens/me/routes';
import * as lab from './screens/lab/routes';
import './state/settings';
import { AppMotionConfig } from './components/me/AppMotionConfig';

// Each area owns its routes file: `shell` routes render inside AppShell, `full` routes are full-screen.
const areas = [onboarding, practice, cards, records, me, lab];

const router = createBrowserRouter([
  {
    // Pathless root: one calm error screen for every route (chunk load failures offline/after deploy, render errors).
    errorElement: <RouteError />,
    children: [
      {
        element: <AppShell />,
        children: [{ index: true, element: <Home /> }, ...areas.flatMap((a) => a.shell)],
      },
      ...areas.flatMap((a) => a.full),
      // Home stays in the entry chunk (first paint); every other screen loads on demand.
      { path: '/session/:id', lazy: async () => ({ Component: (await import('./screens/Session')).Session }) },
      { path: '/session/:id/done', lazy: async () => ({ Component: (await import('./screens/Done')).Done }) },
      { path: '/reallife', lazy: async () => ({ Component: (await import('./screens/reallife/RealLife')).RealLife }) },
      { path: '/design', lazy: async () => ({ Component: (await import('./screens/DesignBoard')).DesignBoard }) },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export default function App() {
  return (
    <AppMotionConfig>
      <RouterProvider router={router} />
    </AppMotionConfig>
  );
}

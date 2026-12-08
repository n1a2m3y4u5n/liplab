import { createBrowserRouter, RouterProvider } from 'react-router';
import { AppShell } from './components/AppShell';
import { Home } from './screens/Home';
import { DesignBoard } from './screens/DesignBoard';
import { NotFound, RouteError } from './screens/RouteError';
import { Session } from './screens/Session';
import { Done } from './screens/Done';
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
      { path: '/session/:id', element: <Session /> },
      { path: '/session/:id/done', element: <Done /> },
      { path: '/reallife', lazy: async () => ({ Component: (await import('./screens/reallife/RealLife')).RealLife }) },
      { path: '/design', element: <DesignBoard /> },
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

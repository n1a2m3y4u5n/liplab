import { createBrowserRouter, RouterProvider } from 'react-router';
import { AppShell } from './components/AppShell';
import { Home } from './screens/Home';
import { DesignBoard } from './screens/DesignBoard';
import { Placeholder } from './screens/Placeholder';
import { Session } from './screens/Session';
import { Done } from './screens/Done';
import * as onboarding from './screens/onboarding/routes';
import * as practice from './screens/practice/routes';
import * as cards from './screens/cards/routes';
import * as records from './screens/records/routes';
import * as me from './screens/me/routes';
import * as lab from './screens/lab/routes';
import './state/settings';

// Each area owns its routes file: `shell` routes render inside AppShell, `full` routes are full-screen.
const areas = [onboarding, practice, cards, records, me, lab];

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [{ index: true, element: <Home /> }, ...areas.flatMap((a) => a.shell)],
  },
  ...areas.flatMap((a) => a.full),
  { path: '/session/:id', element: <Session /> },
  { path: '/session/:id/done', element: <Done /> },
  { path: '/reallife', lazy: async () => ({ Component: (await import('./screens/reallife/RealLife')).RealLife }) },
  { path: '/design', element: <DesignBoard /> },
  { path: '*', element: <Placeholder title="없는 페이지" /> },
]);

export default function App() {
  return <RouterProvider router={router} />;
}

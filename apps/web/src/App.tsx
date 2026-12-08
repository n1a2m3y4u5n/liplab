import { createBrowserRouter, RouterProvider } from 'react-router';
import { AppShell } from './components/AppShell';
import { Home } from './screens/Home';
import { DesignBoard } from './screens/DesignBoard';
import { Placeholder } from './screens/Placeholder';
import { Session } from './screens/Session';
import { Done } from './screens/Done';

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Home /> },
      { path: 'practice/*', element: <Placeholder title="연습" /> },
      { path: 'cards/*', element: <Placeholder title="카드" /> },
      { path: 'records/*', element: <Placeholder title="기록" /> },
      { path: 'me/*', element: <Placeholder title="나" /> },
    ],
  },
  { path: '/session/:id', element: <Session /> },
  { path: '/session/:id/done', element: <Done /> },
  { path: '/design', element: <DesignBoard /> },
  { path: '*', element: <Placeholder title="없는 페이지" /> },
]);

export default function App() {
  return <RouterProvider router={router} />;
}

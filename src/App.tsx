import { createBrowserRouter, createMemoryRouter, RouterProvider, type RouteObject } from 'react-router-dom';
import { MainLayout } from './layouts/MainLayout';
import { AuctionRoomPage } from './pages/AuctionRoomPage';
import { CreditsPage } from './pages/CreditsPage';
import { HomePage } from './pages/HomePage';
import { JoinRoomPage } from './pages/JoinRoomPage';
import { NotFoundPage } from './pages/NotFoundPage';

const routes: RouteObject[] = [
  {
    element: <MainLayout />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/join', element: <JoinRoomPage /> },
      { path: '/create', element: <JoinRoomPage /> },
      { path: '/room/:code', element: <AuctionRoomPage /> },
      { path: '/credits', element: <CreditsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

/**
 * Normal builds use real URLs. The hosted (claude.ai artifact) build sets
 * VITE_ROUTER=memory because that host can't serve deep paths.
 */
const router =
  import.meta.env.VITE_ROUTER === 'memory'
    ? createMemoryRouter(routes, { initialEntries: ['/'] })
    : createBrowserRouter(routes);

export function App() {
  return <RouterProvider router={router} future={{ v7_startTransition: true }} />;
}

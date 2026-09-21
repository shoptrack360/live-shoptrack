import { useEffect, type ComponentProps, type ReactElement } from 'react';
import { RouterProvider } from 'react-router/dom';

import { registerMountedAiroRouter, type AiroBrowserRouter } from './router-contract';

type AiroRouterProviderProps = Omit<ComponentProps<typeof RouterProvider>, 'router'> & {
  router: AiroBrowserRouter;
};

export function AiroRouterProvider({
  router,
  ...providerProps
}: AiroRouterProviderProps): ReactElement {
  useEffect((): (() => void) => registerMountedAiroRouter(router), [router]);
  return <RouterProvider router={router} {...providerProps} />;
}

/**
 * FooterController
 *
 * Mounts once inside RootLayout. Watches the current route and toggles
 * `data-no-sticky-footer` on <body> for full-screen no-chrome pages so
 * the sticky status bar hides itself on those routes without unmounting.
 *
 * Opt-out routes: /gdash, /metrics, /explore
 */

import { useEffect } from 'react';
import { useLocation } from 'react-router';

const NO_FOOTER_ROUTES = new Set(['/gdash', '/metrics', '/explore']);

export default function FooterController() {
  const { pathname } = useLocation();

  useEffect(() => {
    const hide = NO_FOOTER_ROUTES.has(pathname);
    if (hide) {
      document.body.setAttribute('data-no-sticky-footer', 'true');
    } else {
      document.body.removeAttribute('data-no-sticky-footer');
    }
    return () => {
      document.body.removeAttribute('data-no-sticky-footer');
    };
  }, [pathname]);

  return null;
}

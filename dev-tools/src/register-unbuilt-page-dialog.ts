import { isExternalHref, normalizeHref, parseHrefTarget, type HrefTarget } from './unbuilt-link-rule';
import type { UnbuiltPageClickDetail } from './unbuilt-page-click-detail';
import type { BusDevContext } from './utils/eventBus';
import { isFramedByBuilder } from './utils/postMessage';

const CONTAINER_ID = 'airo-build-page-dialog';

const NOOP_CLEANUP = (): void => {};

interface MountedDialog {
  root: import('react-dom/client').Root;
  container: HTMLDivElement;
}

function isRootDocumentFragmentHref(href: string): boolean {
  if (isExternalHref(href)) return false;
  const target: HrefTarget = parseHrefTarget(href);
  return (target.path === '' || target.path === '/') && target.fragment !== '';
}

/**
 * Listens for the `unbuilt-page-click` CustomEvent dispatched by
 * `registerUnbuiltLinkInterceptListener` and mounts `BuildPageDialog` on the fly, mirroring the dynamic-import
 * injection pattern `index.ts` already uses for `DevelopmentMode`/`PreviewHeader`.
 * Returns a cleanup function that removes the listener and unmounts.
 *
 * Builder-only, same gate as the intercept that feeds it: the dialog posts
 * `build-page-request` to the builder, so there is nothing to talk to outside
 * the preview iframe.
 */
export function registerUnbuiltPageDialogListener(): () => void {
  if (!isFramedByBuilder()) return NOOP_CLEANUP;

  let generation: number = 0;
  let mounted: MountedDialog | null = null;

  const unmount = (): void => {
    if (!mounted) return;
    const dialog: MountedDialog = mounted;
    mounted = null;
    dialog.root.unmount();
    dialog.container.remove();
  };

  // The click that opened the dialog was prevented, so dismissing has to do
  // what the link would have done: scroll to a teaser section on this page, or
  // follow a fragment link into the root document. Without this, a nav link
  // becomes unusable in preview. A route link names a non-root path, so an
  // unbuilt `/menu` stays put rather than landing on the 404 route.
  const dismiss = (scrollToId: string | undefined, sourceHref: string | undefined): void => {
    unmount();
    if (scrollToId !== undefined) {
      const target: Element | null =
        document.getElementById(scrollToId) ?? document.getElementsByName(scrollToId)[0] ?? null;
      target?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (sourceHref !== undefined && isRootDocumentFragmentHref(sourceHref)) {
      window.location.assign(normalizeHref(sourceHref));
    }
  };

  const handleUnbuiltPageClick = (event: Event): void => {
    const detail: UnbuiltPageClickDetail | undefined = (event as CustomEvent<UnbuiltPageClickDetail>).detail;
    const path: string | undefined = detail?.path;
    if (typeof path !== 'string') return;
    const scrollToId: string | undefined = typeof detail?.scrollToId === 'string' ? detail.scrollToId : undefined;
    const sourceHref: string | undefined = typeof detail?.sourceHref === 'string' ? detail.sourceHref : undefined;
    const sourceDevContext: BusDevContext | undefined =
      detail?.sourceDevContext && typeof detail.sourceDevContext === 'object' ? detail.sourceDevContext : undefined;
    const requestGeneration: number = ++generation;

    let didSubmit: boolean = false;

    Promise.all([
      import('react'),
      import('react-dom/client'),
      import('./BuildPageDialog'),
    ]).then(([React, ReactDOM, BuildPageDialogModule]) => {
      if (requestGeneration !== generation) return;
      unmount();
      const container: HTMLDivElement = document.createElement('div');
      container.id = CONTAINER_ID;
      document.body.appendChild(container);
      const root: import('react-dom/client').Root = ReactDOM.createRoot(container);
      const BuildPageDialogComponent = BuildPageDialogModule.default;
      root.render(
        React.createElement(BuildPageDialogComponent, {
          path,
          sourceHref,
          sourceDevContext,
          onDismiss: (): void => {
            if (didSubmit) {
              unmount();
            } else {
              dismiss(scrollToId, sourceHref);
            }
          },
          onAccept: (): void => {
            didSubmit = true;
          },
        }),
      );
      mounted = { root, container };
    }).catch((error: unknown) => {
      if (requestGeneration !== generation) return;
      setTimeout((): void => { throw error; }, 0);
    });
  };

  window.addEventListener('unbuilt-page-click', handleUnbuiltPageClick);

  return (): void => {
    generation += 1;
    window.removeEventListener('unbuilt-page-click', handleUnbuiltPageClick);
    unmount();
  };
}

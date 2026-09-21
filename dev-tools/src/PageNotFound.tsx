import React, { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { requestBuildPage, type BuildPageRequestOutcome } from './build-page-request';
import Button from './components/Button';
import MessageOverlay from './components/MessageOverlay';
import {
  PAGE_NOT_FOUND_TITLE,
  type PageNotFoundCtaState,
  formatPageNameFromPathname,
  getPageNotFoundMessage,
} from './page-not-found-copy';
import { send } from './utils/eventBus';
import { injectDevToolsStyles } from './utils/injectDevToolsStyles';
import { isOriginAllowed } from './utils/postMessage';

function builderEntryUrl(
  parentOrigin: string | undefined,
  siteId: string | undefined
): string | null {
  const origin = parentOrigin?.trim();
  if (!origin) {
    return null;
  }
  const base = origin.replace(/\/$/, '');
  const id = siteId?.trim();
  if (id) {
    return `${base}/develop/${encodeURIComponent(id)}?siteId=${encodeURIComponent(id)}`;
  }
  return base;
}

/**
 * 404 for Vite development / preview container only.
 *
 * - Development (embedded in builder iframe): “Build this page” + postMessage to parent.
 * - Preview (standalone tab): explains incomplete preview and points to builder chat.
 *
 * Publish / production builds do not load this module; see `src/routes.tsx` → `pages/_404`.
 */
export default function PageNotFound() {
  const location = useLocation();
  const navigate = useNavigate();

  const isEmbeddedInBuilder: boolean = window !== window.top;
  const [isAgentProcessing, setIsAgentProcessing] = React.useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = React.useState<boolean>(false);
  const [isUnconfirmed, setIsUnconfirmed] = React.useState<boolean>(false);
  const [submitted, setSubmitted] = React.useState<boolean>(false);
  const submittedPathRef = React.useRef<string | null>(null);
  const cancelRequestRef = React.useRef<(() => void) | null>(null);

  React.useEffect((): (() => void) => {
    cancelRequestRef.current?.();
    cancelRequestRef.current = null;
    setIsSubmitting(false);
    setIsUnconfirmed(false);
    if (submittedPathRef.current !== location.pathname) {
      submittedPathRef.current = null;
      setSubmitted(false);
    }
    return (): void => cancelRequestRef.current?.();
  }, [location.pathname]);

  useEffect((): void => {
    injectDevToolsStyles();
  }, []);

  useEffect((): (() => void) | undefined => {
    if (!isEmbeddedInBuilder) return;
    function handleMessage(event: MessageEvent): void {
      if (!event.origin || !isOriginAllowed(event)) return;
      if (event.data?.type === 'AGENT_PROCESSING_STATE') {
        setIsAgentProcessing(Boolean(event.data.isProcessing));
      }
    }
    window.addEventListener('message', handleMessage);
    send({ type: 'request-processing-state' });
    return (): void => window.removeEventListener('message', handleMessage);
  }, [isEmbeddedInBuilder]);

  const handleBuildPage = (): void => {
    if (isAgentProcessing || isSubmitting || submitted) return;
    setIsSubmitting(true);
    cancelRequestRef.current = requestBuildPage(
      { pathToBuild: location.pathname },
      (outcome: BuildPageRequestOutcome): void => {
        if (outcome === 'unconfirmed') {
          setIsUnconfirmed(true);
          return;
        }
        cancelRequestRef.current = null;
        setIsSubmitting(false);
        setIsUnconfirmed(false);
        if (outcome === 'rejected') return;
        submittedPathRef.current = location.pathname;
        setSubmitted(true);
      },
    );
  };

  const builderUrl = builderEntryUrl(
    import.meta.env.VITE_PARENT_ORIGIN,
    import.meta.env.SITE_ID
  );

  const hasAppDeepLink = Boolean(import.meta.env.SITE_ID?.trim());

  const pageName = formatPageNameFromPathname(location.pathname);
  // This surface is a route, not an overlay — there is nothing behind it to
  // return to, so it stays mounted and reports where the exchange moved to.
  const ctaState: PageNotFoundCtaState = submitted
    ? 'submitted'
    : isUnconfirmed ? 'unconfirmed' : isAgentProcessing ? 'agent-busy' : 'ready';

  const goBackOrHome = function goBackOrHome() {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate('/');
  };

  return (
    <MessageOverlay
      announceMessage
      title={PAGE_NOT_FOUND_TITLE}
      message={getPageNotFoundMessage(pageName, isEmbeddedInBuilder ? ctaState : 'ready')}
      button={ isEmbeddedInBuilder ? (
        <>
          <Button
            text="Go Back"
            onClick={goBackOrHome}
            variant="secondary"
          />
          {!submitted && !isUnconfirmed && (
            <Button
              text={isAgentProcessing || isSubmitting ? 'Processing...' : 'Build this page'}
              onClick={handleBuildPage}
              loading={isAgentProcessing || isSubmitting}
            />
          )}
        </>
      ) : (
        builderUrl ? (
          <>
            <Button
              text="Go Back"
              onClick={goBackOrHome}
              variant="secondary"
            />
            <Button
              text={hasAppDeepLink ? 'Open app in builder' : 'Open builder'}
              onClick={() => window.open(builderUrl, '_blank', 'noopener,noreferrer')}
            />
          </>
        ) : (
          <span style={{ color: 'var(--color-text-tertiary)', fontSize: '0.875rem' }}>
            Open the builder and use chat to ask Airo to build this page.
          </span>
        )
      )
      }
    />
  );
}

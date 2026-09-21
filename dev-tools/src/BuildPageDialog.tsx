import { useEffect, useRef, useState } from 'react';

import { requestBuildPage, type BuildPageRequestOutcome } from './build-page-request';
import Button from './components/Button';
import MessageOverlay from './components/MessageOverlay';
import {
  PAGE_NOT_FOUND_TITLE,
  formatPageNameFromPathname,
  getPageNotFoundMessage,
} from './page-not-found-copy';
import { send, type BusDevContext } from './utils/eventBus';
import { injectDevToolsStyles } from './utils/injectDevToolsStyles';
import { isOriginAllowed } from './utils/postMessage';

interface BuildPageDialogProps {
  path: string;
  onDismiss: () => void;
  onAccept?: () => void;
  sourceHref?: string;
  sourceDevContext?: BusDevContext;
}

export default function BuildPageDialog({ path, onDismiss, onAccept, sourceHref, sourceDevContext }: BuildPageDialogProps) {
  const [isAgentProcessing, setIsAgentProcessing] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isUnconfirmed, setIsUnconfirmed] = useState<boolean>(false);
  const cancelRequestRef = useRef<(() => void) | null>(null);

  useEffect((): void => {
    injectDevToolsStyles();
  }, []);

  useEffect((): (() => void) => {
    function handleMessage(event: MessageEvent): void {
      if (!event.origin || !isOriginAllowed(event)) return;
      if (event.data?.type === 'AGENT_PROCESSING_STATE') {
        setIsAgentProcessing(Boolean(event.data.isProcessing));
      }
    }
    window.addEventListener('message', handleMessage);
    send({ type: 'request-processing-state' });
    return (): void => window.removeEventListener('message', handleMessage);
  }, []);

  useEffect((): (() => void) => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onDismiss();
    }
    window.addEventListener('keydown', handleKeyDown);
    return (): void => window.removeEventListener('keydown', handleKeyDown);
  }, [onDismiss]);

  useEffect((): (() => void) => {
    return (): void => cancelRequestRef.current?.();
  }, []);

  // Only a confirmed rejection permits retry. Older Builders never acknowledge
  // requests, so a timeout must not offer to send the same work again.
  const handleBuildPage = (): void => {
    if (isAgentProcessing || isSubmitting) return;
    setIsSubmitting(true);
    cancelRequestRef.current = requestBuildPage(
      { pathToBuild: path, sourceHref, sourceDevContext },
      (outcome: BuildPageRequestOutcome): void => {
        if (outcome === 'unconfirmed') {
          setIsUnconfirmed(true);
          return;
        }
        cancelRequestRef.current = null;
        setIsSubmitting(false);
        setIsUnconfirmed(false);
        if (outcome === 'rejected') return;
        onAccept?.();
        onDismiss();
      },
    );
  };

  const pageName: string = formatPageNameFromPathname(path);

  return (
    <MessageOverlay
      announceMessage
      title={PAGE_NOT_FOUND_TITLE}
      message={getPageNotFoundMessage(pageName, isUnconfirmed ? 'unconfirmed' : isAgentProcessing ? 'agent-busy' : 'ready')}
      button={
        <>
          <Button text="Close" onClick={onDismiss} variant="secondary" />
          {!isUnconfirmed && (
            <Button
              text={isAgentProcessing || isSubmitting ? 'Processing...' : 'Build this page'}
              onClick={handleBuildPage}
              loading={isAgentProcessing || isSubmitting}
            />
          )}
        </>
      }
    />
  );
}

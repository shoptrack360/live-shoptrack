import { useEffect, useState, useSyncExternalStore } from 'react';

import { FeaturePromptDelivery, type FeaturePromptSubmission } from './build-page-request';
import Button from './components/Button';
import MessageOverlay from './components/MessageOverlay';
import { send } from './utils/eventBus';
import { injectDevToolsStyles } from './utils/injectDevToolsStyles';
import { isOriginAllowed } from './utils/postMessage';

interface FeaturePromptDialogProps {
  route: string;
  featureName: string;
  prompt: string;
  submission: FeaturePromptSubmission;
  onDismiss: () => void;
}

export function featurePromptTitle(featureName: string): string {
  return `${featureName} isn't built yet`;
}

export type FeaturePromptState = 'ready' | 'agent-busy' | 'unconfirmed' | 'accepted';

export function featurePromptStatus(state: FeaturePromptState): string {
  if (state === FeaturePromptDelivery.Accepted) {
    return 'This request was sent to Airo. Check the chat for progress.';
  }
  if (state === 'unconfirmed') {
    return "We couldn't confirm whether Airo received your request. Check the chat before trying again.";
  }
  if (state === 'agent-busy') {
    return "Airo's finishing another task. Check back when it's done to build this.";
  }
  return 'This link is a preview. Choose Build this to send Airo the request below.';
}

/**
 * Shows the route's request from docs/feature-prompts.json and sends it as the
 * next chat message. Only a confirmed rejection permits retry: an older Builder never
 * acknowledges the request, so a timeout must not offer to send it again.
 */
export default function FeaturePromptDialog({
  route,
  featureName,
  prompt,
  submission,
  onDismiss,
}: FeaturePromptDialogProps) {
  const [isAgentProcessing, setIsAgentProcessing] = useState<boolean>(false);
  const delivery = useSyncExternalStore(submission.subscribe, submission.getSnapshot);
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null
  );
  const isSubmitting = delivery === FeaturePromptDelivery.Pending;
  const isUnconfirmed = delivery === FeaturePromptDelivery.Unconfirmed;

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

  useEffect(
    (): (() => void) =>
      submission.subscribe((): void => {
        if (submission.getSnapshot() === FeaturePromptDelivery.Accepted) onDismiss();
      }),
    [submission, onDismiss]
  );

  const handleBuild = (): void => {
    if (isAgentProcessing || isSubmitting) return;
    submission.submit({ route, featureName, prompt });
  };

  const state: FeaturePromptState =
    delivery === FeaturePromptDelivery.Accepted
      ? FeaturePromptDelivery.Accepted
      : isUnconfirmed
        ? 'unconfirmed'
        : isAgentProcessing
          ? 'agent-busy'
          : 'ready';

  return (
    <div className="fs-mask">
      <MessageOverlay
        modal={{ onDismiss, returnFocusTo: opener }}
        announceMessage
        title={featurePromptTitle(featureName)}
        message={featurePromptStatus(state)}
        detail={prompt}
        button={
          <>
            <Button text="Close" onClick={onDismiss} variant="secondary" />
            {!isUnconfirmed && delivery !== FeaturePromptDelivery.Accepted && (
              <Button
                text={isAgentProcessing || isSubmitting ? 'Processing...' : 'Build this'}
                onClick={handleBuild}
                loading={isAgentProcessing || isSubmitting}
              />
            )}
          </>
        }
      />
    </div>
  );
}

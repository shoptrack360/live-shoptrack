import React, { useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';

import { SR_ONLY_STYLE } from '../utils/srOnly';

interface MessageOverlayProps {
  title: string;
  message?: string;
  detail?: string;
  announceMessage?: boolean;
  statusAnnouncement?: string;
  button: React.ReactNode;
  modal?: { onDismiss: () => void; returnFocusTo: HTMLElement | null };
}

function MessageOverlay({
  title,
  message,
  detail,
  announceMessage = false,
  statusAnnouncement,
  button,
  modal,
}: MessageOverlayProps) {
  const Title = modal ? Dialog.Title : 'h1';
  const Description = modal ? Dialog.Description : 'p';
  const titleRef = useRef<HTMLHeadingElement>(null);
  const panel = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        maxWidth: '40rem',
        maxHeight: 'calc(100dvh - 2rem)',
        overflowY: 'auto',
        overflowWrap: 'anywhere',
        boxSizing: 'border-box',
        textAlign: 'left',
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        backgroundColor: 'var(--color-surface)',
        padding: '2rem',
        borderRadius: '1rem',
        boxShadow: '0 0 10px 0 rgba(0, 0, 0, 0.1)',
        width: 'calc(100vw - 2em)',
      }}
    >
      <Title
        ref={titleRef}
        tabIndex={modal ? -1 : undefined}
        style={{
          fontSize: '1.5rem',
          fontWeight: '600',
          color: 'var(--color-text-primary)',
        }}
      >
        {title}
      </Title>

      {message ? (
        <Description
          role={announceMessage ? 'status' : undefined}
          style={{
            color: 'var(--color-text-tertiary)',
            fontSize: '0.875rem',
            margin: 0,
            lineHeight: '1.4',
          }}
        >
          {message}
        </Description>
      ) : null}

      {detail ? (
        <pre
          data-airo-error-detail
          style={{
            color: 'var(--color-text-secondary)',
            backgroundColor: 'var(--color-surface-hover)',
            fontSize: '0.75rem',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
            margin: 0,
            padding: '0.5rem 0.75rem',
            borderRadius: '0.375rem',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            lineHeight: '1.4',
          }}
        >
          {detail}
        </pre>
      ) : null}

      {statusAnnouncement !== undefined ? (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-airo-copy-status
          style={SR_ONLY_STYLE}
        >
          {statusAnnouncement}
        </div>
      ) : null}

      <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {button}
      </div>
    </div>
  );
  const overlay = (
    <div
      data-airo-dev-tools
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.15)',
        backdropFilter: 'blur(2px)',
        zIndex: 9999998,
      }}
    >
      {modal ? (
        <Dialog.Content
          asChild
          aria-modal="true"
          onOpenAutoFocus={(event): void => {
            // Start at the title so a long prompt does not open scrolled past its context.
            event.preventDefault();
            titleRef.current?.focus();
          }}
          onCloseAutoFocus={(event): void => {
            event.preventDefault();
            if (modal.returnFocusTo?.isConnected) modal.returnFocusTo.focus();
          }}
          onInteractOutside={(event): void => event.preventDefault()}
        >
          {panel}
        </Dialog.Content>
      ) : (
        panel
      )}
    </div>
  );
  return modal ? (
    <Dialog.Root
      open
      onOpenChange={(open): void => {
        if (!open) modal.onDismiss();
      }}
    >
      {overlay}
    </Dialog.Root>
  ) : (
    overlay
  );
}

export default MessageOverlay;

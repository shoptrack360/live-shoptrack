import React from 'react';

import { SR_ONLY_STYLE } from '../utils/srOnly';

interface MessageOverlayProps {
  title: string;
  message?: string;
  detail?: string;
  announceMessage?: boolean;
  statusAnnouncement?: string;
  button: React.ReactNode;
}

function MessageOverlay({
  title,
  message,
  detail,
  announceMessage = false,
  statusAnnouncement,
  button
}: MessageOverlayProps) {
  return (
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
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          maxWidth: '40rem',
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
        <h1
          style={{
            fontSize: '1.5rem',
            fontWeight: '600',
            color: 'var(--color-text-primary)',
          }}
        >
          {title}
        </h1>

        {message ? (
          <p
            role={announceMessage ? 'status' : undefined}
            style={{
              color: 'var(--color-text-tertiary)',
              fontSize: '0.875rem',
              margin: 0,
              lineHeight: '1.4',
            }}
          >
            {message}
          </p>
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
    </div>
  )
}

export default MessageOverlay;

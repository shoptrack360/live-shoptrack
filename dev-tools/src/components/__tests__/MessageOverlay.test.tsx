/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import MessageOverlay from '../MessageOverlay';

describe('MessageOverlay', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders the soft message body as a paragraph when no detail is provided', () => {
    render(
      <MessageOverlay
        title="This page isn't built yet"
        message="Hours is planned for your project. Ready to build it now?"
        button={<button type="button">Build this page</button>}
      />,
    );

    const body = screen.getByText('Hours is planned for your project. Ready to build it now?');
    expect(body.tagName).toBe('P');
    expect(document.querySelector('[data-airo-error-detail]')).toBeNull();
  });

  it('renders technical detail as a mono pre and keeps the intro as a paragraph', () => {
    render(
      <MessageOverlay
        title="Airo caught an issue"
        message="Copy the error message and use the chat to find a fix."
        detail="undefined is not an object (evaluating 'home.scene01.subtitle')"
        button={<button type="button">Copy message</button>}
      />,
    );

    const intro = screen.getByText('Copy the error message and use the chat to find a fix.');
    expect(intro.tagName).toBe('P');
    const detail = screen.getByText(
      "undefined is not an object (evaluating 'home.scene01.subtitle')",
    );
    expect(detail.tagName).toBe('PRE');
    expect(detail.getAttribute('data-airo-error-detail')).not.toBeNull();
  });

  it('announces the concise message without announcing technical detail', () => {
    render(
      <MessageOverlay
        title="Airo caught an issue"
        announceMessage
        message="Airo caught an issue and is ready to help."
        detail="full technical error detail"
        button={<button type="button">Fix this issue</button>}
      />,
    );

    expect(screen.getByText('Airo caught an issue and is ready to help.').getAttribute('role')).toBe('status');
    expect(screen.getByText('full technical error detail').getAttribute('role')).toBeNull();
  });

  it('omits the soft message when only detail is provided', () => {
    render(
      <MessageOverlay
        title="Airo caught an issue"
        detail="runtime-detail"
        button={<button type="button">Fix this issue</button>}
      />,
    );

    expect(document.querySelector('[data-airo-dev-tools] p')).toBeNull();
    expect(screen.getByText('runtime-detail').tagName).toBe('PRE');
  });

  it('exposes status announcements in an aria-live region', () => {
    render(
      <MessageOverlay
        title="Airo caught an issue"
        detail="runtime-detail"
        statusAnnouncement="Copied"
        button={<button type="button">Copied</button>}
      />,
    );

    const liveRegion = document.querySelector('[data-airo-copy-status]');
    expect(liveRegion).not.toBeNull();
    expect(liveRegion!.getAttribute('aria-live')).toBe('polite');
    expect(liveRegion!.textContent).toBe('Copied');
  });
});

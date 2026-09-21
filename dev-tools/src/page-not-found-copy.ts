export const PAGE_NOT_FOUND_TITLE = "This page isn't built yet";

export function formatPageNameFromPathname(pathname: string): string {
  const rawLastSegment = pathname.split('/').filter(Boolean).pop();
  if (!rawLastSegment) {
    return 'This page';
  }

  let lastSegment = rawLastSegment;
  try {
    lastSegment = decodeURIComponent(rawLastSegment);
  } catch {
    // Ignore malformed URI sequences and fall back to the raw segment.
  }

  return lastSegment
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

/**
 * `agent-busy` is Airo mid-turn on unrelated work, so the build cannot start.
 * `submitted` is this request already sent — Airo asks for details in chat
 * before it writes anything, so the next move is the customer's.
 */
export type PageNotFoundCtaState = 'ready' | 'agent-busy' | 'submitted' | 'unconfirmed';

export function getPageNotFoundMessage(pageName: string, state: PageNotFoundCtaState): string {
  if (state === 'unconfirmed') {
    return 'Your build request was sent, but we could not confirm it. Check the chat before trying again.';
  }

  if (state === 'ready') {
    return `${pageName} is planned for your project. Ready to build it now?`;
  }

  const pageLabel = pageName === 'This page' ? 'this page' : pageName;
  if (state === 'agent-busy') {
    return `Airo's finishing another task. Check back when it's done to build ${pageLabel}.`;
  }
  return `Airo is on it. Check the chat — it'll confirm a few details before building ${pageLabel}.`;
}

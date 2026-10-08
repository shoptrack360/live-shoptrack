import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import {
  computeEditHoverElementTagPlacement,
  type EditHoverElementTagPlacement,
} from '../utils/edit-hover-element-tag-placement';

const DEV_TOOLS_ROOT_ID = 'airo-dev-tools-injected';
const ACCENT = '#6d28d9';

export interface EditHoverElementTagProps {
  x: number;
  y: number;
  label: string;
}

function getPortalTarget(): HTMLElement {
  return document.getElementById(DEV_TOOLS_ROOT_ID) ?? document.body;
}

/**
 * Cursor-following type label for Edit Mode hover. Non-interactive; sits
 * below-right of the pointer when space allows, otherwise flips so the full
 * label stays in the viewport.
 */
export function EditHoverElementTag(props: EditHoverElementTagProps): ReactElement | null {
  const { x, y, label } = props;
  const tagRef = useRef<HTMLDivElement | null>(null);
  const [placement, setPlacement] = useState<EditHoverElementTagPlacement>(() =>
    computeEditHoverElementTagPlacement({
      pointerX: x,
      pointerY: y,
      tagWidth: 0,
      tagHeight: 0,
      viewportWidth: typeof window === 'undefined' ? 0 : window.innerWidth,
      viewportHeight: typeof window === 'undefined' ? 0 : window.innerHeight,
    }),
  );

  useLayoutEffect(() => {
    const el: HTMLDivElement | null = tagRef.current;
    if (!el) return;
    const rect: DOMRect = el.getBoundingClientRect();
    setPlacement(
      computeEditHoverElementTagPlacement({
        pointerX: x,
        pointerY: y,
        tagWidth: rect.width,
        tagHeight: rect.height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      }),
    );
  }, [x, y, label]);

  if (typeof document === 'undefined') return null;
  if (!label) return null;

  const style: CSSProperties = {
    position: 'fixed',
    left: placement.left,
    top: placement.top,
    zIndex: 10000,
    pointerEvents: 'none',
    background: ACCENT,
    color: '#ffffff',
    fontSize: 11,
    fontWeight: 600,
    lineHeight: 1.2,
    padding: '3px 8px',
    borderRadius: 6,
    whiteSpace: 'nowrap',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.18)',
    fontFamily: 'system-ui, -apple-system, sans-serif',
  };

  return createPortal(
    <div
      ref={tagRef}
      data-airo-dev-tools=""
      data-testid="edit-hover-element-tag"
      aria-hidden="true"
      style={style}
    >
      {label}
    </div>,
    getPortalTarget(),
  );
}

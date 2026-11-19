import { useEffect, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import {
  resolveSelectionAnchorAtPoint,
  type HoveredElement,
} from '../hooks/useImageHoverDetection';
import { clipBoundsToParent, OUTLINE_PAD } from '../utils/hover-bar-placement';
import { getHoverElementLabel } from '../utils/hover-element-label';
import { nativeRequestAnimationFrame, nativeCancelAnimationFrame } from '../utils/raf-gate';
import { EditHoverElementTag } from './EditHoverElementTag';

interface HoverPreview {
  anchor: HoveredElement;
  x: number;
  y: number;
}

/** Shows another selectable target without changing the click-anchored toolbar. */
export function SelectionHoverPreview({
  selectedElement,
}: {
  selectedElement: HTMLElement;
}): ReactElement | null {
  const [preview, setPreview] = useState<HoverPreview | null>(null);

  useEffect(() => {
    const pending: { frame: number | null; event: MouseEvent | null } = {
      frame: null,
      event: null,
    };
    const clear = (): void => {
      if (pending.frame !== null) nativeCancelAnimationFrame(pending.frame);
      pending.frame = null;
      pending.event = null;
      setPreview(null);
    };
    const handleMove = (event: MouseEvent): void => {
      pending.event = event;
      if (pending.frame !== null) return;
      pending.frame = nativeRequestAnimationFrame(() => {
        pending.frame = null;
        const pointer = pending.event;
        const target = pointer?.target;
        if (!pointer || !(target instanceof HTMLElement)) {
          setPreview(null);
          return;
        }
        const anchor = resolveSelectionAnchorAtPoint(target, pointer.clientX, pointer.clientY);
        setPreview((previous) => {
          if (!anchor || anchor.element === selectedElement) return null;
          if (
            previous?.anchor.element === anchor.element &&
            previous.anchor.type === anchor.type &&
            previous.x === pointer.clientX &&
            previous.y === pointer.clientY
          )
            return previous;
          return { anchor, x: pointer.clientX, y: pointer.clientY };
        });
      });
    };
    clear();
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseleave', clear);
    document.addEventListener('mousedown', clear, true);
    window.addEventListener('scroll', clear, true);
    window.addEventListener('resize', clear);
    return () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseleave', clear);
      document.removeEventListener('mousedown', clear, true);
      window.removeEventListener('scroll', clear, true);
      window.removeEventListener('resize', clear);
      if (pending.frame !== null) nativeCancelAnimationFrame(pending.frame);
    };
  }, [selectedElement]);

  if (!preview) return null;
  const bounds = clipBoundsToParent(preview.anchor.element);
  return createPortal(
    <>
      <div
        data-airo-dev-tools=""
        data-testid="selection-hover-preview"
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: bounds.top - OUTLINE_PAD,
          left: bounds.left - OUTLINE_PAD,
          width: bounds.width + OUTLINE_PAD * 2,
          height: Math.max(0, bounds.bottom - bounds.top) + OUTLINE_PAD * 2,
          border: '1px dashed #a78bfa',
          background: 'rgba(139, 92, 246, 0.04)',
          pointerEvents: 'none',
          zIndex: 9998,
        }}
      />
      <EditHoverElementTag
        x={preview.x}
        y={preview.y}
        label={getHoverElementLabel(preview.anchor)}
      />
    </>,
    document.body
  );
}

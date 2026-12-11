import { Component, useEffect, useState, useCallback, useRef, useMemo, forwardRef } from 'react';
import type { CSSProperties, MutableRefObject, ReactNode } from 'react';
import { AlignLeft, AlignCenter, AlignRight, List, ListOrdered } from 'lucide-react';
import { useTrackElement } from '../hooks/useTrackElement';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { AutoFocusPlugin } from '@lexical/react/LexicalAutoFocusPlugin';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $generateHtmlFromNodes, $generateNodesFromDOM } from '@lexical/html';
import {
  $getRoot,
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  FORMAT_ELEMENT_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  COMMAND_PRIORITY_HIGH,
  getStaticNodeConfig,
} from 'lexical';
import type { DOMConversionProp, ElementFormatType } from 'lexical';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import {
  ListNode,
  ListItemNode,
  $isListNode,
  $isListItemNode,
  INSERT_UNORDERED_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND,
  REMOVE_LIST_COMMAND,
} from '@lexical/list';
import { changesFormatting, formattingSignature, showIndicator, extractEditableText } from '../utils/text-editing-helpers';
// --- Types ---

export interface InlineLexicalEditorProps {
  initialHtml: string;
  computedStyles: Record<string, string>;
  singleLine?: boolean;
  /** When true, show alignment + list buttons and allow <p> → <ul>/<ol> root changes. */
  allowBlockFormatting?: boolean;
  /** False hides the alignment/list buttons only; root changes made by other means are still detected and reported. */
  showBlockTools?: boolean;
  onCommit: (newText: string, newHtml: string | null, rootChanged: boolean, draftHtml?: string) => void | false;
  onCancel: () => void;
  targetElement: HTMLElement;
  externalCommitRef?: MutableRefObject<(() => void) | null>;
}

// --- Error boundary ---

class EditorErrorBoundary extends Component<
  { children: ReactNode; onError: (error: Error) => void },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error: Error) { this.props.onError(error); }
  render() { return this.state.hasError ? null : this.props.children; }
}

// --- Plugins ---

const BLOCK_HTML_START = /^\s*<(ul|ol|div|blockquote)\b/i;

const defaultListItemImport = getStaticNodeConfig(ListItemNode).ownNodeConfig?.importDOM?.li;
const importAlignedListItem: DOMConversionProp<HTMLElement> = (element) => {
  const align = element.style.textAlign;
  if (align !== 'left' && align !== 'right' && align !== 'center' && align !== 'start' && align !== 'end' && align !== 'justify') return null;
  const rule = defaultListItemImport?.(element);
  if (!rule) return null;
  return {
    ...rule,
    conversion: (source) => {
      const output = rule.conversion(source);
      const node = output?.node;
      if (!Array.isArray(node) && $isListItemNode(node)) node.setFormat(align);
      return output;
    },
  };
};

function InitPlugin({ html, onReady }: { html: string; onReady: () => void }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    editor.update(() => {
      const root = $getRoot();
      root.clear();
      const parser = new DOMParser();
      const doc = parser.parseFromString(BLOCK_HTML_START.test(html) ? html : '<p>' + html + '</p>', 'text/html');
      // The editor container already inherits the list's alignment. Import only item overrides.
      doc.body.querySelector<HTMLElement>(':scope > ul, :scope > ol')?.style.removeProperty('text-align');

      const styledOffsets: Array<{ start: number; style: string }> = [];
      let charPos = 0;
      function walkDom(node: Node) {
        if (node.nodeType === Node.TEXT_NODE) {
          const parent = node.parentElement;
          if (parent?.tagName === 'SPAN' && parent.getAttribute('style')) {
            styledOffsets.push({ start: charPos, style: parent.getAttribute('style')! });
          }
          charPos += (node.textContent || '').length;
        } else {
          for (const child of node.childNodes) walkDom(child);
        }
      }
      for (const el of doc.querySelectorAll('[style]')) {
        const htmlEl = el as HTMLElement;
        htmlEl.style.removeProperty('white-space');
        if (!el.getAttribute('style')?.trim()) el.removeAttribute('style');
      }
      const pEl = doc.body.querySelector('p') || doc.body;
      walkDom(pEl);

      const nodes = $generateNodesFromDOM(editor, doc);
      root.append(...nodes);

      let lexCharPos = 0;
      let offsetIdx = 0;
      for (const textNode of root.getAllTextNodes()) {
        const len = textNode.getTextContentSize();
        if (offsetIdx < styledOffsets.length && styledOffsets[offsetIdx].start === lexCharPos && !textNode.getStyle()) {
          textNode.setStyle(styledOffsets[offsetIdx].style);
          offsetIdx++;
        }
        lexCharPos += len;
      }
    }, { discrete: true, onUpdate: onReady });
  }, [editor, html, onReady]);
  return null;
}

function DirtyPlugin({ dirtyRef, readyRef }: {
  dirtyRef: MutableRefObject<boolean>;
  readyRef: MutableRefObject<boolean>;
}) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    return editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
      if (readyRef.current && (dirtyElements.size > 0 || dirtyLeaves.size > 0)) {
        dirtyRef.current = true;
      }
    });
  }, [editor, dirtyRef, readyRef]);
  return null;
}

function CommitPlugin({ onCommit, onCancel, commitRef, externalCommitRef }: {
  onCommit: (html: string) => void | false;
  onCancel: () => void;
  commitRef: MutableRefObject<(() => boolean) | null>;
  externalCommitRef?: MutableRefObject<(() => void) | null>;
}) {
  const [editor] = useLexicalComposerContext();
  const committedRef = useRef(false);

  // Returns false only when onCommit refused the draft, so callers may keep their trigger armed.
  const doCommit = useCallback((): boolean => {
    if (committedRef.current) return true;
    committedRef.current = true;
    const accepted = editor.read(() => onCommit($generateHtmlFromNodes(editor)) !== false);
    if (!accepted) committedRef.current = false;
    return accepted;
  }, [editor, onCommit]);

  useEffect(() => {
    commitRef.current = doCommit;
    if (externalCommitRef) externalCommitRef.current = doCommit;
    return () => {
      // Only clear refs that still point at THIS editor. `root.unmount()` can run after the
      // next editing session has already published its own commit — nulling unconditionally
      // would strip the new session's commit and force stopEditing(true) onto the error/cancel path.
      if (commitRef.current === doCommit) commitRef.current = null;
      if (externalCommitRef && externalCommitRef.current === doCommit) externalCommitRef.current = null;
    };
  }, [doCommit, commitRef, externalCommitRef]);

  useEffect(() => {
    const removeEnter = editor.registerCommand(KEY_ENTER_COMMAND, (event) => {
      if (event && !event.shiftKey) {
        // Inside a list item, let Lexical's default handler create a new <li>.
        // Empty-item → exit list is Lexical's built-in behavior. The user can
        // blur or click outside to commit.
        let inListItem = false;
        editor.getEditorState().read(() => {
          const sel = $getSelection();
          if ($isRangeSelection(sel)) {
            let node = sel.anchor.getNode();
            while (node) {
              if ($isListItemNode(node)) { inListItem = true; break; }
              const parent = node.getParent();
              if (!parent) break;
              node = parent;
            }
          }
        });
        if (inListItem) return false;

        event.preventDefault();
        doCommit();
        return true;
      }
      return false;
    }, COMMAND_PRIORITY_HIGH);

    const removeEscape = editor.registerCommand(KEY_ESCAPE_COMMAND, () => {
      onCancel();
      return true;
    }, COMMAND_PRIORITY_HIGH);

    return () => { removeEnter(); removeEscape(); };
  }, [editor, doCommit, onCancel]);
  return null;
}

// --- Toolbar ---

const FormatToolbar = forwardRef<HTMLDivElement, { disableBold?: boolean; allowBlockFormatting?: boolean; showBlockTools?: boolean }>(
function FormatToolbar({ disableBold, allowBlockFormatting, showBlockTools = true }, ref) {
  const [editor] = useLexicalComposerContext();
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [align, setAlign] = useState<ElementFormatType>('');
  const [listType, setListType] = useState<'bullet' | 'number' | null>(null);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const sel = $getSelection();
        if ($isRangeSelection(sel)) {
          setIsBold(sel.hasFormat('bold'));
          setIsItalic(sel.hasFormat('italic'));

          if (allowBlockFormatting) {
            const anchor = sel.anchor.getNode();
            const top = anchor.getTopLevelElement();
            setAlign(top?.getFormatType() ?? '');

            let found: 'bullet' | 'number' | null = null;
            let node = anchor;
            while (node) {
              if ($isListNode(node)) {
                found = node.getListType() === 'number' ? 'number' : 'bullet';
                break;
              }
              const parent = node.getParent();
              if (!parent) break;
              node = parent;
            }
            setListType(found);
          }
        }
      });
    });
  }, [editor, allowBlockFormatting]);

  const btnStyle = (active: boolean): CSSProperties => ({
    padding: '4px 8px',
    border: '1px solid ' + (active ? '#3b82f6' : '#d1d5db'),
    borderRadius: '4px',
    background: active ? '#dbeafe' : '#fff',
    color: active ? '#1d4ed8' : '#374151',
    cursor: 'pointer',
    fontWeight: active ? 700 : 400,
    fontSize: '13px',
    lineHeight: '1',
  });

  return (
    <div ref={ref} style={{
      position: 'fixed',
      display: 'flex',
      gap: '4px',
      padding: '4px',
      background: '#fff',
      borderRadius: '6px',
      boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
      zIndex: 100001,
      pointerEvents: 'auto',
    }}>
      <button
        aria-label="Bold"
        aria-pressed={isBold}
        disabled={disableBold}
        title={disableBold ? 'Element is already bold' : undefined}
        style={{...btnStyle(isBold), ...(disableBold ? { opacity: 0.4, cursor: 'not-allowed' } : {})}}
        onMouseDown={(e) => { e.preventDefault(); if (!disableBold) editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold'); }}
      >B</button>
      <button
        aria-label="Italic"
        aria-pressed={isItalic}
        style={{...btnStyle(isItalic), fontStyle: 'italic'}}
        onMouseDown={(e) => { e.preventDefault(); editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic'); }}
      >I</button>
      {allowBlockFormatting && showBlockTools && <>
        <div style={{ width: '1px', background: '#e5e7eb', margin: '2px 0' }} />
        <AlignButton label="Align left" value="left" active={align === 'left' || align === 'start' || align === ''} editor={editor} current={align} btnStyle={btnStyle}><AlignLeft size={14} /></AlignButton>
        <AlignButton label="Align center" value="center" active={align === 'center'} editor={editor} current={align} btnStyle={btnStyle}><AlignCenter size={14} /></AlignButton>
        <AlignButton label="Align right" value="right" active={align === 'right' || align === 'end'} editor={editor} current={align} btnStyle={btnStyle}><AlignRight size={14} /></AlignButton>
        <div style={{ width: '1px', background: '#e5e7eb', margin: '2px 0' }} />
        <button
          aria-label="Bulleted list"
          aria-pressed={listType === 'bullet'}
          style={btnStyle(listType === 'bullet')}
          onMouseDown={(e) => {
            e.preventDefault();
            editor.dispatchCommand(
              listType === 'bullet' ? REMOVE_LIST_COMMAND : INSERT_UNORDERED_LIST_COMMAND,
              undefined,
            );
          }}
        ><List size={14} /></button>
        <button
          aria-label="Numbered list"
          aria-pressed={listType === 'number'}
          style={btnStyle(listType === 'number')}
          onMouseDown={(e) => {
            e.preventDefault();
            editor.dispatchCommand(
              listType === 'number' ? REMOVE_LIST_COMMAND : INSERT_ORDERED_LIST_COMMAND,
              undefined,
            );
          }}
        ><ListOrdered size={14} /></button>
      </>}
    </div>
  );
});

function AlignButton({ label, value, active, editor, current, btnStyle, children }: {
  label: string;
  value: Exclude<ElementFormatType, '' | 'start' | 'end' | 'justify'>;
  active: boolean;
  editor: ReturnType<typeof useLexicalComposerContext>[0];
  current: ElementFormatType;
  btnStyle: (active: boolean) => CSSProperties;
  children: ReactNode;
}) {
  return (
    <button
      aria-label={label}
      aria-pressed={active && current === value}
      style={btnStyle(active && current === value)}
      onMouseDown={(e) => {
        e.preventDefault();
        // Toggle: if already set to this alignment, clear it (back to default).
        editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, current === value ? '' : value);
      }}
    >{children}</button>
  );
}

// --- Helpers ---

function hasRootChange(container: HTMLElement, initialRoot: HTMLElement | null): boolean {
  const tag = container.tagName.toLowerCase();
  return tag !== (initialRoot?.tagName.toLowerCase() ?? 'p')
    // Lexical edits alignment on list items, not on the list root.
    || ((tag !== 'ul' && tag !== 'ol') && container.style.textAlign !== (initialRoot?.style.textAlign ?? ''))
    || (tag === 'ol' && (container.getAttribute('start') ?? '1') !== (initialRoot?.getAttribute('start') ?? '1'));
}

// Strip Lexical-specific attributes that leak into exported HTML for lists.
function stripListArtifacts(container: Element): void {
  for (const li of [container, ...container.querySelectorAll('li')]) {
    if (li.tagName.toLowerCase() === 'li' && li.hasAttribute('value')) {
      li.removeAttribute('value');
    }
  }
}

// --- Main component ---

export default function InlineLexicalEditor({
  initialHtml,
  computedStyles,
  singleLine,
  allowBlockFormatting,
  showBlockTools = true,
  onCommit,
  onCancel,
  targetElement,
  externalCommitRef,
}: InlineLexicalEditorProps) {
  const editorConfig = useMemo(() => ({
    namespace: 'airo-inline-rte',
    theme: {
      paragraph: singleLine ? 'airo-rte-p airo-rte-single-line' : 'airo-rte-p',
      root: 'airo-rte-root',
      text: { italic: 'airo-rte-italic' },
      list: {
        ul: 'airo-rte-ul',
        ol: 'airo-rte-ol',
        listitem: 'airo-rte-li',
      },
    },
    nodes: allowBlockFormatting ? [ListNode, ListItemNode] : [],
    html: allowBlockFormatting ? { import: { li: importAlignedListItem } } : undefined,
    onError: (error: Error) => {
      console.error('[InlineLexicalEditor]', error);
      showIndicator(targetElement, 'error');
      onCancel();
    },
  }), [singleLine, allowBlockFormatting, onCancel]);
  const containerRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const commitRef = useRef<(() => boolean) | null>(null);
  const dirtyRef = useRef(false);
  const readyRef = useRef(false);

  const handleOffScreen = useCallback(() => {
    if (commitRef.current) commitRef.current();
    else onCancel();
  }, [onCancel]);

  useTrackElement(targetElement, toolbarRef, editorRef, handleOffScreen);

  // One accepted outside-mousedown per editor instance. `settledRef` makes the listener inert the
  // moment it has fired (or the effect cleaned up) so a deferred `root.unmount()` can't let a
  // stale listener commit/cancel again on the click that opens the NEXT editing session. A refused
  // commit re-arms it so the user can retry from the same mounted editor.
  const settledRef = useRef(false);
  useEffect(() => {
    settledRef.current = false;
    const lifecycle = { disposed: false };
    const handleMouseDown = (e: MouseEvent) => {
      if (settledRef.current) return;
      const root = containerRef.current;
      if (root && !root.contains(e.target as Node)) {
        settledRef.current = true;
        document.removeEventListener('mousedown', handleMouseDown);
        // Hide editor before Lexical processes blur (prevents re-render flash).
        // Don't show the original element here — the commit callback handles it
        // synchronously (silentCleanup or overlay creation).
        if (editorRef.current) editorRef.current.style.visibility = 'hidden';
        if (commitRef.current) {
          if (commitRef.current() === false && !lifecycle.disposed) {
            if (editorRef.current) editorRef.current.style.visibility = 'visible';
            settledRef.current = false;
            document.addEventListener('mousedown', handleMouseDown);
          }
        } else onCancel();
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      lifecycle.disposed = true;
      settledRef.current = true;
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [onCancel, targetElement]);

  const handleCommit = useCallback((html: string) => {
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const container = (parsed.body.firstElementChild || parsed.body) as HTMLElement;
    const plainText = extractEditableText(container);

    if (!dirtyRef.current) {
      return onCommit(plainText, null, false, initialHtml);
    }

    // Clean Lexical artifacts from all elements including the container itself
    for (const el of [container, ...container.querySelectorAll('[style]')]) {
      const htmlEl = el as HTMLElement;
      htmlEl.style.removeProperty('white-space');
      htmlEl.style.removeProperty('outline');
      htmlEl.style.removeProperty('outline-offset');
      if (!el.getAttribute('style')?.trim()) el.removeAttribute('style');
    }
    for (const el of [container, ...container.querySelectorAll('[class]')]) {
      if (!el.getAttribute('class')) continue;
      const keep = Array.from(el.classList).filter(c => !c.startsWith('airo-rte-'));
      if (keep.length === 0) el.removeAttribute('class');
      else el.className = keep.join(' ');
    }
    stripListArtifacts(container);

    // Check rootChanged AFTER cleanup so Lexical classes don't trigger false positives.
    // When block formatting is disabled, the <p> wrapper is Lexical's artifact — skip.
    const firstElement = new DOMParser().parseFromString(initialHtml, 'text/html').body.firstElementChild as HTMLElement | null;
    const initialRoot = BLOCK_HTML_START.test(initialHtml) ? firstElement : null;
    // Control compares against the first element as before, so a draft opening with <strong>/<a> saves as markup; treatment stays words-only.
    const rootChanged: boolean = allowBlockFormatting === true && hasRootChange(container, showBlockTools ? firstElement : initialRoot);

    // Tag-only signatures miss same-tag emphasis moving between words; the run comparison catches it.
    // Root tag changes are `rootChanged`'s job, so compare inner runs against the container's own tag.
    const initialInner = initialRoot?.innerHTML ?? initialHtml;
    const draftHtml = container.innerHTML;
    const formattingChanged = formattingSignature(draftHtml) !== formattingSignature(initialInner)
      || changesFormatting(initialInner, container.outerHTML, container.tagName);

    const rootTag: string = container.tagName.toLowerCase();
    if (formattingChanged || rootChanged) {
      // Tailwind resets list markers; add these classes only to the markup save.
      if (rootTag === 'ul') container.classList.add('list-disc', 'pl-6');
      if (rootTag === 'ol') container.classList.add('list-decimal', 'pl-6');
      const markup = container.outerHTML;
      return onCommit(plainText, markup, rootChanged, rootTag === 'ul' || rootTag === 'ol' ? markup : draftHtml);
    }
    return onCommit(plainText, null, false, rootTag === 'ul' || rootTag === 'ol' ? container.outerHTML : draftHtml);
  }, [onCommit, initialHtml, allowBlockFormatting, showBlockTools]);

  return (
    <div ref={containerRef} style={{ position: 'fixed', inset: '0', zIndex: 99999, pointerEvents: 'none' }}>
      <LexicalComposer initialConfig={editorConfig}>
        <FormatToolbar
          ref={toolbarRef}
          disableBold={parseInt(computedStyles.fontWeight || '400', 10) >= 600}
          allowBlockFormatting={allowBlockFormatting}
          showBlockTools={showBlockTools}
        />
        <div ref={editorRef} data-airo-editor-content style={{
          ...computedStyles,
          position: 'fixed',
          boxSizing: 'border-box',
          overflow: 'hidden',
          zIndex: 100000,
          pointerEvents: 'auto',
          outline: '2px solid #3b82f6',
          outlineOffset: '2px',
        }}>
          <RichTextPlugin
            contentEditable={<ContentEditable style={{ width: '100%', outline: 'none' }} />}
            ErrorBoundary={EditorErrorBoundary}
          />
          {allowBlockFormatting && <ListPlugin />}
          <HistoryPlugin />
          <DirtyPlugin dirtyRef={dirtyRef} readyRef={readyRef} />
          <InitPlugin html={initialHtml} onReady={() => { readyRef.current = true; }} />
          <AutoFocusPlugin />
          <CommitPlugin onCommit={handleCommit} onCancel={onCancel} commitRef={commitRef} externalCommitRef={externalCommitRef} />
        </div>
      </LexicalComposer>
    </div>
  );
}

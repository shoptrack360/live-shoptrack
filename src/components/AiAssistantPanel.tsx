/**
 * AiAssistantPanel
 * Slide-out chat panel powered by /api/ai/chat (Vertex AI Gemini).
 * Rendered inside RootLayout — excluded from /gdash and /metrics.
 * Visible only when useTenantFeatures().aiEnabled === true.
 */
import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { X, Send, Bot, Loader2, RotateCcw } from 'lucide-react';

interface Message {
  role: 'user' | 'model';
  text: string;
}

interface AiAssistantPanelProps {
  open: boolean;
  onClose: () => void;
}

export default function AiAssistantPanel({ open, onClose }: AiAssistantPanelProps) {
  const [messages, setMessages]   = useState<Message[]>([]);
  const [input, setInput]         = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError]         = useState<string | null>(null);

  const navigate   = useNavigate();
  const bottomRef  = useRef<HTMLDivElement>(null);
  const inputRef   = useRef<HTMLTextAreaElement>(null);
  const abortRef   = useRef<AbortController | null>(null);

  // Scroll to bottom whenever messages change
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Focus input when panel opens
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [open]);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || streaming) return;

    setInput('');
    setError(null);

    const userMsg: Message = { role: 'user', text };
    const history = messages.slice(-10); // last 10 messages for context
    setMessages((prev) => [...prev, userMsg, { role: 'model', text: '' }]);
    setStreaming(true);

    abortRef.current = new AbortController();

    try {
      const res = await fetch('/api/ai/chat', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ message: text, history }),
        signal:  abortRef.current.signal,
      });

      if (!res.ok) {
        const data = await res.json() as { message?: string };
        throw new Error(data.message ?? `HTTP ${res.status}`);
      }

      const reader  = res.body!.getReader();
      const decoder = new TextDecoder();
      let   buffer  = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const payload = line.slice(6).trim();
          if (payload === '[DONE]') break;

          try {
            const parsed = JSON.parse(payload) as {
              text?: string;
              error?: string;
              navigate?: { type: string; path: string; description?: string };
            };
            if (parsed.error) throw new Error(parsed.error);
            if (parsed.navigate?.path) {
              // Close the panel and navigate to the requested page
              onClose();
              navigate(String(parsed.navigate.path));
            }
            if (parsed.text) {
              setMessages((prev) => {
                const updated = [...prev];
                const last    = updated[updated.length - 1];
                if (last?.role === 'model') {
                  updated[updated.length - 1] = { ...last, text: last.text + parsed.text! };
                }
                return updated;
              });
            }
          } catch {
            // ignore malformed SSE lines
          }
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const msg = (err as Error).message ?? 'Unknown error';
      setError(msg);
      // Remove the empty model placeholder
      setMessages((prev) => {
        const updated = [...prev];
        if (updated[updated.length - 1]?.role === 'model' && updated[updated.length - 1].text === '') {
          updated.pop();
        }
        return updated;
      });
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }, [input, messages, streaming]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  function clearChat() {
    abortRef.current?.abort();
    setMessages([]);
    setError(null);
    setStreaming(false);
    setInput('');
  }

  return (
    <>
      {/* Backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40"
          style={{ background: 'hsl(var(--modal-backdrop) / 0.45)' }}
          onClick={onClose}
        />
      )}

      {/* Panel */}
      <aside
        aria-label="AI Assistant"
        className="fixed top-0 right-0 h-full z-50 flex flex-col transition-transform duration-300 ease-in-out"
        style={{
          width:      'min(420px, 100vw)',
          background: 'hsl(var(--gateway-panel-bg))',
          borderLeft: '1px solid hsl(var(--primary) / 0.2)',
          transform:  open ? 'translateX(0)' : 'translateX(100%)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3 shrink-0"
          style={{ borderBottom: '1px solid hsl(var(--primary) / 0.15)' }}
        >
          <div className="flex items-center gap-2">
            <Bot size={16} style={{ color: 'hsl(var(--primary))' }} />
            <span
              className="text-xs font-mono font-semibold tracking-widest uppercase"
              style={{ color: 'hsl(var(--foreground))' }}
            >
              AI Assistant
            </span>
            <span
              className="text-[9px] font-mono px-1.5 py-0.5 rounded"
              style={{
                background: 'hsl(var(--primary) / 0.12)',
                color:      'hsl(var(--primary))',
                border:     '1px solid hsl(var(--primary) / 0.3)',
              }}
            >
              Gemini
            </span>
          </div>
          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={clearChat}
                title="Clear chat"
                className="p-1.5 rounded transition-colors"
                style={{ color: 'hsl(var(--muted-foreground))' }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = 'hsl(var(--foreground))'; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = 'hsl(var(--muted-foreground))'; }}
              >
                <RotateCcw size={13} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="p-1.5 rounded transition-colors"
              style={{ color: 'hsl(var(--muted-foreground))' }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = 'hsl(var(--foreground))'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = 'hsl(var(--muted-foreground))'; }}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
              <Bot size={32} style={{ color: 'hsl(var(--primary) / 0.4)' }} />
              <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Ask me about work orders, NCRs,<br />timesheets, or quality operations.
              </p>
            </div>
          )}

          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className="max-w-[85%] px-3 py-2 rounded text-xs leading-relaxed font-mono whitespace-pre-wrap"
                style={
                  msg.role === 'user'
                    ? {
                        background: 'hsl(var(--primary) / 0.15)',
                        border:     '1px solid hsl(var(--primary) / 0.3)',
                        color:      'hsl(var(--foreground))',
                      }
                    : {
                        background: 'hsl(var(--gateway-panel-card))',
                        border:     '1px solid hsl(var(--primary) / 0.1)',
                        color:      'hsl(var(--foreground))',
                      }
                }
              >
                {msg.text || (
                  <Loader2 size={12} className="animate-spin" style={{ color: 'hsl(var(--primary))' }} />
                )}
              </div>
            </div>
          ))}

          {error && (
            <div
              className="text-xs font-mono px-3 py-2 rounded"
              style={{
                background: 'hsl(var(--destructive) / 0.1)',
                border:     '1px solid hsl(var(--destructive) / 0.3)',
                color:      'hsl(var(--destructive))',
              }}
            >
              Error: {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div
          className="shrink-0 px-4 py-3"
          style={{ borderTop: '1px solid hsl(var(--primary) / 0.15)' }}
        >
          <div
            className="flex items-end gap-2 rounded px-3 py-2"
            style={{
              background: 'hsl(var(--gateway-panel-card))',
              border:     '1px solid hsl(var(--primary) / 0.2)',
            }}
          >
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask a question… (Enter to send)"
              rows={1}
              disabled={streaming}
              className="flex-1 resize-none bg-transparent text-xs font-mono outline-none placeholder:opacity-40"
              style={{
                color:     'hsl(var(--foreground))',
                maxHeight: '120px',
                lineHeight: '1.5',
              }}
            />
            <button
              type="button"
              onClick={() => void send()}
              disabled={!input.trim() || streaming}
              className="shrink-0 p-1.5 rounded transition-all"
              style={{
                background: input.trim() && !streaming
                  ? 'hsl(var(--primary))'
                  : 'hsl(var(--primary) / 0.2)',
                color: 'hsl(var(--primary-foreground))',
              }}
            >
              {streaming
                ? <Loader2 size={13} className="animate-spin" />
                : <Send size={13} />
              }
            </button>
          </div>
          <p className="mt-1.5 text-[9px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
            Shift+Enter for new line · Enter to send
          </p>
        </div>
      </aside>
    </>
  );
}

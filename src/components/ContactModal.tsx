import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X, Send, Mail } from 'lucide-react';

interface ContactModalProps {
  open: boolean;
  onClose: () => void;
}

export default function ContactModal({ open, onClose }: ContactModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  function handleClose() {
    if (status === 'sending') return;
    onClose();
    // Reset after exit animation
    setTimeout(() => {
      setName('');
      setEmail('');
      setMessage('');
      setStatus('idle');
      setErrorMsg('');
    }, 250);
  }

  async function handleSubmit() {
    if (!name.trim() || !email.trim() || !message.trim()) {
      setErrorMsg('All fields are required.');
      return;
    }
    setStatus('sending');
    setErrorMsg('');
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), message: message.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Failed to send — please try again.');
        setStatus('error');
        return;
      }
      setStatus('sent');
    } catch {
      setErrorMsg('Connection error — please try again.');
      setStatus('error');
    }
  }

  const inputBase: React.CSSProperties = {
    background: 'hsl(var(--background))',
    border: '1px solid hsl(var(--border))',
    color: 'hsl(var(--foreground))',
    outline: 'none',
    width: '100%',
    borderRadius: '4px',
    padding: '10px 12px',
    fontSize: '13px',
    fontFamily: 'inherit',
    transition: 'border 0.15s, box-shadow 0.15s',
  };

  function onFocus(e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) {
    e.currentTarget.style.border = '1px solid hsl(var(--primary))';
    e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
  }
  function onBlur(e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) {
    e.currentTarget.style.border = '1px solid hsl(var(--border))';
    e.currentTarget.style.boxShadow = 'none';
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            key="contact-backdrop"
            className="fixed inset-0 z-50"
            style={{ background: 'hsl(var(--background) / 0.75)', backdropFilter: 'blur(4px)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={handleClose}
          />

          {/* Modal */}
          <motion.div
            key="contact-modal"
            className="fixed inset-0 z-50 flex items-center justify-center px-4 pointer-events-none"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.22, ease: 'easeOut' as const }}>

            <div
              className="pointer-events-auto w-full max-w-md rounded-sm flex flex-col gap-5 p-6"
              style={{
                background: 'hsl(var(--card))',
                border: '1px solid hsl(var(--primary) / 0.25)',
              }}>

              {/* Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Mail size={14} style={{ color: 'hsl(var(--primary))' }} />
                  <span
                    className="text-[11px] tracking-[0.22em] uppercase font-mono font-semibold"
                    style={{ color: 'hsl(var(--foreground))' }}>
                    Contact Us
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex items-center justify-center w-7 h-7 rounded-sm transition-all duration-150"
                  style={{ border: '1px solid hsl(var(--border))', color: 'hsl(var(--muted-foreground))', background: 'transparent' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--muted) / 0.5)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                  <X size={13} />
                </button>
              </div>

              <div className="h-px" style={{ background: 'hsl(var(--primary) / 0.12)' }} />

              {status === 'sent' ? (
                /* ── Success state ── */
                <motion.div
                  className="flex flex-col items-center gap-3 py-6 text-center"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}>
                  <div
                    className="flex items-center justify-center w-10 h-10 rounded-full"
                    style={{ background: 'hsl(var(--portal-status-green) / 0.12)', border: '1px solid hsl(var(--portal-status-green) / 0.4)' }}>
                    <Send size={16} style={{ color: 'hsl(var(--portal-status-green))' }} />
                  </div>
                  <p className="text-sm font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
                    Message sent
                  </p>
                  <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    We'll get back to you at {email}.
                  </p>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="mt-2 px-5 py-2 rounded-sm text-[11px] tracking-[0.15em] uppercase font-mono font-semibold transition-all duration-150"
                    style={{ border: '1px solid hsl(var(--primary) / 0.4)', color: 'hsl(var(--primary))', background: 'transparent' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--primary) / 0.08)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                    Close
                  </button>
                </motion.div>
              ) : (
                /* ── Form ── */
                <div className="flex flex-col gap-4">
                  <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    Questions or inquiries? Send us a message and we'll respond promptly.
                  </p>

                  {/* Name */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      style={inputBase}
                      onFocus={onFocus}
                      onBlur={onBlur}
                      disabled={status === 'sending'}
                    />
                  </div>

                  {/* Email */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      Email
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="your@email.com"
                      style={inputBase}
                      onFocus={onFocus}
                      onBlur={onBlur}
                      disabled={status === 'sending'}
                    />
                  </div>

                  {/* Message */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      Message
                    </label>
                    <textarea
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="How can we help?"
                      rows={4}
                      style={{ ...inputBase, resize: 'vertical', minHeight: '96px' }}
                      onFocus={onFocus}
                      onBlur={onBlur}
                      disabled={status === 'sending'}
                    />
                  </div>

                  {/* Error */}
                  {(status === 'error' || errorMsg) && (
                    <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--destructive))' }}>
                      ⚠ {errorMsg}
                    </p>
                  )}

                  {/* Submit */}
                  <motion.button
                    type="button"
                    onClick={handleSubmit}
                    disabled={status === 'sending'}
                    className="w-full py-2.5 rounded-sm text-[11px] tracking-[0.18em] uppercase font-mono font-semibold flex items-center justify-center gap-2 transition-all duration-150"
                    style={{
                      background: status === 'sending' ? 'hsl(var(--primary) / 0.5)' : 'transparent',
                      border: '1px solid hsl(var(--primary))',
                      color: 'hsl(var(--primary))',
                      cursor: status === 'sending' ? 'wait' : 'pointer',
                    }}
                    whileHover={status !== 'sending' ? { background: 'hsl(var(--primary) / 0.1)' } : {}}
                    whileTap={status !== 'sending' ? { scale: 0.98 } : {}}>
                    <Send size={12} />
                    {status === 'sending' ? 'Sending…' : 'Send Message'}
                  </motion.button>
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

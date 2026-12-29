// content-rules-lint: ignore — runtime auth-flow UI; strings sourced from content layer below
/**
 * /qr-generate — Desktop QR login generator
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion } from 'motion/react';
import { QrCode, RefreshCw, KeyRound } from 'lucide-react';
import QRCode from 'qrcode';
import { qr_generate } from 'virtual:content';

const SESSION_KEY       = 'lst_portal_user';
const SESSION_TOKEN_KEY = 'lst_portal_token';

function Reticle({ corner }: { corner: 'tl' | 'tr' | 'bl' | 'br' }) {
  const pos: Record<string, string> = {
    tl: 'top-0 left-0 border-t border-l',
    tr: 'top-0 right-0 border-t border-r',
    bl: 'bottom-0 left-0 border-b border-l',
    br: 'bottom-0 right-0 border-b border-r',
  };
  return (
    <div
      // eslint-disable-next-line security/detect-object-injection
      className={`absolute w-3 h-3 ${pos[corner]}`}
      style={{ borderColor: 'hsl(var(--primary))' }}
    />
  );
}

export default function QrGeneratePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [username, setUsername] = useState('');
  const [qrDataUrl, setQrDataUrl]     = useState('');
  const [qrLoading, setQrLoading]     = useState(false);
  const [qrError, setQrError]         = useState('');
  const [qrExpiry, setQrExpiry]       = useState<number | null>(null);
  const [qrSecondsLeft, setQrSecondsLeft] = useState(0);
  const qrTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Redirect to login if not authenticated
  useEffect(() => {
    const user  = sessionStorage.getItem(SESSION_KEY);
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!user || !token) {
      navigate('/', { replace: true });
      return;
    }
    // Pre-fill username from query param
    const userParam = searchParams.get('user');
    if (userParam) setUsername(userParam);
    else setUsername(user);
  }, [navigate, searchParams]);

  const generateQr = useCallback(async (user: string) => {
    if (!user.trim()) { setQrError('Enter a username first.'); return; }
    setQrLoading(true);
    setQrError('');
    setQrDataUrl('');
    try {
      const portalToken = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? '';
      const res = await fetch('/api/portal/qr-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Portal-Token': portalToken },
        body: JSON.stringify({ username: user.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQrError(data.message ?? 'Failed to generate QR code.');
        return;
      }
      const dataUrl = await QRCode.toDataURL(data.url, {
        width: 240,
        margin: 1,
        color: { dark: '#0ea5e9', light: '#00000000' },
      });
      setQrDataUrl(dataUrl);
      const expiry = Date.now() + data.expiresInSeconds * 1000;
      setQrExpiry(expiry);
      setQrSecondsLeft(data.expiresInSeconds);
    } catch {
      setQrError('Connection error. Please try again.');
    } finally {
      setQrLoading(false);
    }
  }, []);

  // Countdown timer
  useEffect(() => {
    if (qrTimerRef.current) clearInterval(qrTimerRef.current);
    if (!qrExpiry) return;
    qrTimerRef.current = setInterval(() => {
      const left = Math.max(0, Math.round((qrExpiry - Date.now()) / 1000));
      setQrSecondsLeft(left);
      if (left === 0) {
        clearInterval(qrTimerRef.current!);
        setQrDataUrl('');
        setQrError('QR code expired. Click Refresh to generate a new one.');
      }
    }, 1000);
    return () => { if (qrTimerRef.current) clearInterval(qrTimerRef.current); };
  }, [qrExpiry]);

  return (
    <>
      <Helmet>
        <title>{qr_generate.pageTitle}</title>
        <meta name="description" content={qr_generate.pageDescription} />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <main
        className="relative min-h-screen w-full flex flex-col items-center justify-center"
        style={{ background: 'hsl(var(--background))' }}>

        {/* Background grid */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: `
              linear-gradient(hsl(var(--primary) / 0.04) 1px, transparent 1px),
              linear-gradient(90deg, hsl(var(--primary) / 0.04) 1px, transparent 1px)
            `,
            backgroundSize: '40px 40px',
          }}
        />

        <motion.div
          className="relative w-full max-w-sm mx-auto px-4"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' as const }}>

          {/* Card */}
          <div
            className="relative rounded-sm p-8 flex flex-col gap-6"
            style={{
              background: 'hsl(var(--card))',
              border: '1px solid hsl(var(--primary) / 0.2)',
              boxShadow: '0 0 40px hsl(var(--primary) / 0.06)',
            }}>
            <Reticle corner="tl" />
            <Reticle corner="tr" />
            <Reticle corner="bl" />
            <Reticle corner="br" />

            {/* Header */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <QrCode size={16} style={{ color: 'hsl(var(--primary))' }} />
                <p className="text-[10px] font-mono tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--primary))' }}>
                  {qr_generate.heading}
                </p>
              </div>
              <h1 className="sr-only">{qr_generate.heading}</h1>
              <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                {qr_generate.subheading}
              </p>
            </div>

            {/* Username input */}
            <div className="flex flex-col gap-2">
              <label className="text-[9px] font-mono tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>
                {qr_generate.usernameLabel}
              </label>
              <div className="relative flex items-center">
                <KeyRound size={12} className="absolute left-3" style={{ color: 'hsl(var(--primary) / 0.5)' }} />
                <input
                  type="text"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && generateQr(username)}
                  placeholder={qr_generate.usernamePlaceholder}
                  className="w-full pl-8 pr-3 py-2.5 rounded-sm text-sm font-mono bg-transparent outline-none"
                  style={{
                    border: '1px solid hsl(var(--primary) / 0.3)',
                    color: 'hsl(var(--foreground))',
                  }}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            </div>

            {/* QR canvas */}
            <div
              className="relative flex items-center justify-center rounded-sm mx-auto"
              style={{
                width: 240, height: 240,
                background: 'hsl(var(--background))',
                border: '1px solid hsl(var(--primary) / 0.3)',
              }}>
              {qrLoading && (
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity, ease: 'linear' as const }}>
                  <RefreshCw size={28} style={{ color: 'hsl(var(--primary))' }} />
                </motion.div>
              )}
              {!qrLoading && qrDataUrl && (
                <img src={qrDataUrl} alt="QR login code" width={240} height={240} />
              )}
              {!qrLoading && !qrDataUrl && !qrError && (
                <div className="flex flex-col items-center gap-2">
                  <QrCode size={40} style={{ color: 'hsl(var(--primary) / 0.2)' }} />
                  <p className="text-[10px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {qr_generate.instructions}
                  </p>
                </div>
              )}
              {!qrLoading && qrError && (
                <p className="text-[10px] font-mono text-center px-4" style={{ color: 'hsl(var(--destructive))' }}>
                  {qrError}
                </p>
              )}
            </div>

            {qrDataUrl && qrExpiry && (
              <p className="text-[10px] font-mono tracking-[0.15em] text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Expires in{' '}
                <span style={{ color: qrSecondsLeft < 60 ? 'hsl(var(--destructive))' : 'hsl(var(--primary))' }}>
                  {Math.floor(qrSecondsLeft / 60)}:{String(qrSecondsLeft % 60).padStart(2, '0')}
                </span>
                {' '}· <span>{qr_generate.singleUseNote}</span>
              </p>
            )}

            {/* Generate button */}
            <motion.button
              type="button"
              onClick={() => generateQr(username)}
              disabled={qrLoading}
              className="w-full py-3 rounded-sm text-sm font-bold tracking-[0.15em] uppercase font-mono flex items-center justify-center gap-2"
              style={{
                background: 'hsl(var(--primary))',
                color: 'hsl(var(--primary-foreground))',
                opacity: qrLoading ? 0.6 : 1,
              }}
              whileHover={{ filter: 'brightness(1.15)' }}
              whileTap={{ scale: 0.98 }}>
              <QrCode size={14} />
              {qrDataUrl ? qr_generate.refreshBtn : qr_generate.generateBtn}
            </motion.button>

            {/* Back link */}
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="text-[9px] font-mono tracking-[0.15em] uppercase text-center"
              style={{ color: 'hsl(var(--muted-foreground))' }}>
              {qr_generate.backLink}
            </button>
          </div>
        </motion.div>
      </main>
    </>
  );
}

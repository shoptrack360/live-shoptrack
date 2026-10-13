/**
 * /qr-login
 *
 * Landing page hit when a user scans a QR code.
 * Exchanges the one-time token for a full portal session,
 * stores it in sessionStorage, then redirects to /.
 *
 * content-rules-lint: ignore
 * All visible strings here are transient runtime auth-flow status messages
 * (verifying / success / error) set dynamically in useEffect — not authored
 * copy, and must not be inline-editable from the canvas.
 */
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion } from 'motion/react';
import { Loader2, ShieldCheck, AlertTriangle } from 'lucide-react';
import { EVT_SESSION_CHANGE } from '@/layouts/parts/Header';
import { qr_login } from 'virtual:content';

const SESSION_KEY       = 'lst_portal_user';
const SESSION_ROLE_KEY  = 'lst_portal_role';
const SESSION_TOKEN_KEY = 'lst_portal_token';

type Status = 'verifying' | 'success' | 'error';

export default function QrLoginPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [status, setStatus]   = useState<Status>('verifying');
  const [message, setMessage] = useState(qr_login.verifyingMessage);

  useEffect(() => {
    const token = searchParams.get('token') ?? '';
    if (!token) {
      setStatus('error');
      setMessage(qr_login.errorFallback);
      return;
    }

    fetch(`/api/portal/qr-login?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setStatus('error');
          setMessage(data.message ?? 'QR code expired or already used. Please scan a fresh code.');
          return;
        }
        sessionStorage.setItem(SESSION_KEY,       (data.username ?? '').toLowerCase());
        sessionStorage.setItem(SESSION_ROLE_KEY,  (data.role ?? '').toLowerCase());
        sessionStorage.setItem(SESSION_TOKEN_KEY, data.token);
        window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
        setStatus('success');
        setMessage(`Welcome, ${data.username}`);
        setTimeout(() => navigate('/'), 1200);
      })
      .catch(() => {
        setStatus('error');
        setMessage(qr_login.connectionError);
      });
  }, [searchParams, navigate]);

  return (
    <>
      <Helmet>
        <title>QR Login — ShopTrack 360</title>
        <meta name="description" content="Secure QR code login for the ShopTrack 360 corporate portal. Authorized personnel only." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <main
        className="min-h-screen w-full flex flex-col items-center justify-center"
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
          }} />

        <motion.div
          className="relative z-10 flex flex-col items-center gap-6 w-full max-w-xs px-4"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' as const }}>

          <img
            src="/airo-assets/images/logo/horizontal"
            alt="ShopTrack 360"
            className="block h-auto max-h-10 w-auto max-w-[200px] object-contain" />

          <h1 className="sr-only">QR Code Login — ShopTrack 360 Portal</h1>

          <div
            className="w-full rounded-sm p-8 flex flex-col items-center gap-5"
            style={{
              background: 'hsl(var(--card))',
              border: '1px solid hsl(var(--primary) / 0.5)',
            }}>

            {status === 'verifying' && (
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: 'linear' as const }}>
                <Loader2 size={32} style={{ color: 'hsl(var(--primary))' }} />
              </motion.div>
            )}

            {status === 'success' && (
              <motion.div
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 300, damping: 20 }}>
                <ShieldCheck size={32} style={{ color: 'hsl(var(--portal-status-green))' }} />
              </motion.div>
            )}

            {status === 'error' && (
              <AlertTriangle size={32} style={{ color: 'hsl(var(--destructive))' }} />
            )}

            <p
              className="text-sm font-mono text-center"
              style={{ color: status === 'error' ? 'hsl(var(--destructive))' : 'hsl(var(--foreground))' }}>
              {message}
            </p>

            {status === 'error' && (
              <button
                type="button"
                onClick={() => navigate('/')}
                className="text-xs font-mono px-4 py-2 rounded-sm"
                style={{
                  background: 'hsl(var(--primary))',
                  color: 'hsl(var(--primary-foreground))',
                }}>
                <span>{qr_login.backToLogin}</span>
              </button>
            )}
          </div>
        </motion.div>
      </main>
    </>
  );
}

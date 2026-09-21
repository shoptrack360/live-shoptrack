import { Helmet } from '@dr.pogodin/react-helmet';
import { admin_profile } from 'virtual:content';

// User Access has moved into /admin — this page is a redirect notice
export default function AdminProfilePage() {
  return (
    <>
      <Helmet>
        <title>{admin_profile.seoTitle}</title>
        <meta name="description" content={admin_profile.seoDescription} />
        <link rel="canonical" href="/admin-profile" />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--background))' }}>
        <div className="text-center p-8">
          <h1 className="text-sm font-bold mb-2" style={{ color: 'hsl(var(--primary))' }}>
            <span>👥 </span><span>{admin_profile.heading}</span>
          </h1>
          <p className="text-xs mb-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span>{admin_profile.body}</span>
          </p>
          <a
            href="/admin"
            className="px-4 py-2 rounded text-xs font-bold"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
          >
            <span>⚙ </span><span>{admin_profile.ctaLabel}</span>
          </a>
        </div>
      </div>
    </>
  );
}

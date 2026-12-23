export function TenantLogo({ tenantId, logoVersion }: { tenantId: string; logoVersion?: string }) {
  const src = `/api/tenant-logo/${tenantId}${logoVersion ? `?v=${logoVersion}` : ''}`;

  return (
    <img
      src={src}
      alt="Company Logo"
      className="h-10 w-auto object-contain"
      onError={(e) => {
        e.currentTarget.src = '/logo.png';
      }}
    />
  );
}

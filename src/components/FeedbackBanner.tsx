import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export function FeedbackBanner({
  variant,
  title,
  message,
}: {
  variant: 'error' | 'success' | 'info';
  title?: string;
  message: string;
}) {
  const role = variant === 'error' ? 'alert' : 'status';
  const Icon = variant === 'error' ? AlertCircle : variant === 'success' ? CheckCircle2 : Info;

  return (
    <div role={role} className={`banner banner-${variant}`}>
      <div className="banner-inner">
        <Icon size={20} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {title && <span className="t-label-lg">{title}</span>}
          <span className="t-body-md">{message}</span>
        </div>
      </div>
    </div>
  );
}

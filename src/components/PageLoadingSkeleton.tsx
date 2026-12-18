export function PageLoadingSkeleton({
  variant = 'feed',
}: {
  variant?: 'feed' | 'directory' | 'admin';
}) {
  if (variant === 'admin') {
    return (
      <div className="admin-container skeleton-delayed" aria-busy="true" aria-label="Loading control room">
        <div className="skeleton-box" style={{ height: 56, width: '100%' }} />
        <div className="admin-signals-grid">
          <div className="surface-card admin-signal-card">
            <div className="skeleton-box" style={{ height: 14, width: '50%' }} />
            <div className="skeleton-box" style={{ height: 28, width: '70%' }} />
          </div>
          <div className="surface-card admin-signal-card">
            <div className="skeleton-box" style={{ height: 14, width: '50%' }} />
            <div className="skeleton-box" style={{ height: 28, width: '70%' }} />
          </div>
          <div className="surface-card admin-signal-card">
            <div className="skeleton-box" style={{ height: 14, width: '50%' }} />
            <div className="skeleton-box" style={{ height: 28, width: '70%' }} />
          </div>
          <div className="surface-card admin-signal-card">
            <div className="skeleton-box" style={{ height: 14, width: '50%' }} />
            <div className="skeleton-box" style={{ height: 28, width: '70%' }} />
          </div>
        </div>
        <div className="surface-card card-pad stack-md">
          <div className="skeleton-box" style={{ height: 24, width: 220 }} />
          <div className="skeleton-box" style={{ height: 120, width: '100%' }} />
          <div className="skeleton-box" style={{ height: 120, width: '100%' }} />
        </div>
      </div>
    );
  }

  return (
    <div className="skeleton-shell skeleton-delayed" aria-busy="true" aria-label="Loading AtheLix">
      <aside className="stack-md" aria-hidden="true">
        <div className="skeleton-box" style={{ height: 40, width: 150 }} />
        <div className="skeleton-box" style={{ height: 42, width: '100%' }} />
        <div className="skeleton-box" style={{ height: 42, width: '100%' }} />
        <div className="skeleton-box" style={{ height: 42, width: '100%' }} />
        <div className="skeleton-box" style={{ height: 42, width: '100%' }} />
      </aside>

      <main className="stack-lg">
        <div className="surface-card card-pad stack-md">
          <div className="skeleton-box" style={{ height: 28, width: variant === 'directory' ? 240 : 300 }} />
          <div className="skeleton-box" style={{ height: 16, width: '72%' }} />
        </div>

        <div className="surface-card card-pad stack-md">
          <div className="skeleton-box" style={{ height: 20, width: 180 }} />
          <div className="skeleton-box" style={{ height: 84, width: '100%' }} />
        </div>

        <div className="surface-card card-pad stack-md">
          <div className="skeleton-box" style={{ height: 20, width: 210 }} />
          <div className="skeleton-box" style={{ height: 84, width: '100%' }} />
        </div>
      </main>

      <aside className="stack-md" aria-hidden="true">
        <div className="surface-card card-pad stack-md">
          <div className="skeleton-box" style={{ height: 20, width: 140 }} />
          <div className="skeleton-box" style={{ height: 76, width: '100%' }} />
          <div className="skeleton-box" style={{ height: 76, width: '100%' }} />
        </div>
      </aside>
    </div>
  );
}

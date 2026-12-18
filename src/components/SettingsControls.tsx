'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Contrast, KeyRound, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useThemeState } from '@/components/ThemeToggle';
import { createClient as createBrowserSupabase } from '@/lib/supabase/browser';
import type { ThemeMode } from '@/lib/theme';
import { updateDiscoverabilityPrivacy, updateEmailPreference } from '@/app/settings/actions';

const APPEARANCE_OPTIONS: {
  id: ThemeMode;
  title: string;
  subtitle: string;
  Icon: typeof Sun;
}[] = [
  {
    id: 'light',
    title: 'Light',
    subtitle: 'Warm chalk & field green',
    Icon: Sun,
  },
  {
    id: 'dark',
    title: 'Dark',
    subtitle: 'Midnight & mint',
    Icon: Moon,
  },
  {
    id: 'system',
    title: 'System',
    subtitle: 'Match device setting',
    Icon: Contrast,
  },
];

export function AppearanceSelector() {
  const { mode, setMode } = useThemeState();

  return (
    <div role="radiogroup" aria-labelledby="appearance-heading" className="appearance-grid">
      {APPEARANCE_OPTIONS.map(({ id, title, subtitle, Icon }) => {
        const selected = mode === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setMode(id)}
            className={`appearance-option ${selected ? 'is-selected' : ''}`}
          >
            <div className="appearance-option-head">
              <Icon
                size={20}
                style={{ color: selected ? 'var(--primary)' : 'var(--on-surface-variant)' }}
                aria-hidden="true"
              />
              {selected && (
                <span className="t-label-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--primary)' }}>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>Selected</span>
                </span>
              )}
            </div>
            <span className="t-title-md">{title}</span>
            <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
              {subtitle}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function EmailPreferenceControl({ initialEnabled }: { initialEnabled: boolean }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleChange(next: boolean) {
    const previous = enabled;
    setEnabled(next);
    setError(null);
    startTransition(async () => {
      const result = await updateEmailPreference(next);
      if (!result.ok) {
        setEnabled(previous);
        setError(result.error || 'Could not update preference.');
      }
    });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
      <label className="checkbox-row">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="t-title-md">Email updates for followed organizations</span>
          <span className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            {isPending
              ? 'Saving preference…'
              : `Saved preference: ${enabled ? 'Enabled' : 'Off'}`}
          </span>
        </div>
        <input
          type="checkbox"
          checked={enabled}
          disabled={isPending}
          onChange={(e) => handleChange(e.target.checked)}
          className="checkbox-control"
        />
      </label>
      {error && (
        <span role="alert" className="t-label-sm" style={{ color: 'var(--on-error-container)' }}>
          {error}
        </span>
      )}
    </div>
  );
}

export function DiscoverabilityPrivacyControl({
  initialDiscoverable,
  initialAllowNetworking,
}: {
  initialDiscoverable: boolean;
  initialAllowNetworking: boolean;
}) {
  const [isDiscoverable, setIsDiscoverable] = useState(initialDiscoverable);
  const [allowNetworking, setAllowNetworking] = useState(initialAllowNetworking);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function save(nextDiscoverable: boolean, nextNetworking: boolean) {
    const prevD = isDiscoverable;
    const prevN = allowNetworking;
    setIsDiscoverable(nextDiscoverable);
    setAllowNetworking(nextNetworking);
    setError(null);
    setStatusMessage(null);

    startTransition(async () => {
      const result = await updateDiscoverabilityPrivacy({
        isDiscoverable: nextDiscoverable,
        allowNetworkingRequests: nextNetworking,
      });
      if (!result.ok) {
        setIsDiscoverable(prevD);
        setAllowNetworking(prevN);
        setError(result.error || 'Could not save privacy settings.');
      } else {
        setStatusMessage('Privacy preferences saved.');
      }
    });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
      <label className="checkbox-row">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="t-title-md">List my profile in the People directory</span>
          <span className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            Allow signed-in AtheLix members to find your profile by name, sport, or role. Email is never shown.
          </span>
        </div>
        <input
          type="checkbox"
          checked={isDiscoverable}
          disabled={isPending}
          onChange={(e) => save(e.target.checked, allowNetworking)}
          className="checkbox-control"
        />
      </label>

      <label
        className="checkbox-row"
        style={{ paddingTop: 'var(--space-md)', borderTop: '1px solid var(--outline)' }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="t-title-md">Allow incoming &quot;Start Networking&quot; requests</span>
          <span className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            Turn off to pause new connection requests while keeping existing connections.
          </span>
        </div>
        <input
          type="checkbox"
          checked={allowNetworking}
          disabled={isPending}
          onChange={(e) => save(isDiscoverable, e.target.checked)}
          className="checkbox-control"
        />
      </label>

      {statusMessage && (
        <span role="status" className="t-label-sm" style={{ color: 'var(--primary)' }}>
          {statusMessage}
        </span>
      )}
      {error && (
        <span role="alert" className="t-label-sm" style={{ color: 'var(--on-error-container)' }}>
          {error}
        </span>
      )}
    </div>
  );
}

type FactorSummary = { id: string; friendlyName: string | null; status: string };

export function MfaEnrollmentCard({ isAdmin }: { isAdmin: boolean }) {
  const router = useRouter();
  const [factors, setFactors] = useState<FactorSummary[]>([]);
  const [aal, setAal] = useState<string>('aal1');
  const [loading, setLoading] = useState(true);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [sessionCode, setSessionCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function fetchMfaState(): Promise<{
    factors: FactorSummary[] | null;
    aal: string | null;
  }> {
    const supabase = createBrowserSupabase();
    if (!supabase) {
      return { factors: null, aal: null };
    }
    const [factorsRes, aalRes] = await Promise.all([
      supabase.auth.mfa.listFactors(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);
    return {
      factors: factorsRes.data
        ? factorsRes.data.totp.map((f) => ({
            id: f.id,
            friendlyName: f.friendly_name ?? 'Authenticator app',
            status: f.status,
          }))
        : null,
      aal: aalRes.data?.currentLevel ?? null,
    };
  }

  async function refreshMfaState() {
    const result = await fetchMfaState();
    if (result.factors) setFactors(result.factors);
    if (result.aal) setAal(result.aal);
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    void fetchMfaState().then((result) => {
      if (!active) return;
      if (result.factors) setFactors(result.factors);
      if (result.aal) setAal(result.aal);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleStartEnroll() {
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const { data, error: enrollError } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'AtheLix Authenticator',
    });
    setBusy(false);
    if (enrollError || !data) {
      setError(enrollError?.message || 'Could not start MFA enrollment.');
      return;
    }
    setPendingFactorId(data.id);
    setQrSvg(data.totp.qr_code);
    setSecret(data.totp.secret);
  }

  async function handleVerifyEnroll(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingFactorId) return;
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
      factorId: pendingFactorId,
      code: code.trim(),
    });
    setBusy(false);
    if (verifyError) {
      setError(verifyError.message);
      return;
    }
    setPendingFactorId(null);
    setQrSvg(null);
    setSecret(null);
    setCode('');
    setMessage('Two-factor authentication verified for this session.');
    await refreshMfaState();
    router.refresh();
  }

  async function handleVerifySession(e: React.FormEvent, factorId: string) {
    e.preventDefault();
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code: sessionCode.trim(),
    });
    setBusy(false);
    if (verifyError) {
      setError(verifyError.message);
      return;
    }
    setSessionCode('');
    setMessage('Session upgraded to AAL2. Administrator controls are now unlocked.');
    await refreshMfaState();
    router.refresh();
  }

  async function handleUnenroll(factorId: string) {
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId });
    setBusy(false);
    if (unenrollError) {
      setError(unenrollError.message);
      return;
    }
    setMessage('Authenticator factor removed.');
    await refreshMfaState();
  }

  const verifiedFactors = factors.filter((f) => f.status === 'verified');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-md)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)' }}>
            <span className="t-title-md">Authenticator app (TOTP MFA)</span>
            <span className={verifiedFactors.length > 0 ? 'pill pill-secondary' : 'pill pill-highlight'}>
              <ShieldCheck size={14} aria-hidden="true" />
              <span>{verifiedFactors.length > 0 ? `Enabled (${aal.toUpperCase()})` : 'Not enrolled'}</span>
            </span>
          </div>
          <span className="t-body-md" style={{ color: 'var(--on-surface-variant)' }}>
            {isAdmin
              ? 'Platform administrators should enroll TOTP MFA to protect elevated control room operations.'
              : 'Protect your AtheLix account with a time-based one-time passcode.'}
          </span>
        </div>

        {!loading && verifiedFactors.length === 0 && !pendingFactorId && (
          <button type="button" onClick={handleStartEnroll} disabled={busy} className="btn btn-secondary btn-sm">
            <KeyRound size={16} aria-hidden="true" />
            <span>{busy ? 'Preparing…' : 'Set up TOTP MFA'}</span>
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="banner banner-error">
          <span className="t-body-md">{error}</span>
        </div>
      )}
      {message && (
        <div role="status" className="banner banner-success">
          <span className="t-body-md">{message}</span>
        </div>
      )}

      {pendingFactorId && (
        <form onSubmit={handleVerifyEnroll} className="inset-box" style={{ padding: 'var(--space-lg)', display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
          <span className="t-label-lg">Scan QR code or enter secret in your authenticator app</span>
          {qrSvg && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrSvg}
              alt="TOTP MFA QR code"
              width={160}
              height={160}
              style={{ borderRadius: 'var(--radius-default)', backgroundColor: '#ffffff', padding: 8 }}
            />
          )}
          {secret && (
            <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)', wordBreak: 'break-all' }}>
              Manual secret: <code>{secret}</code>
            </span>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-sm)', alignItems: 'flex-end' }}>
            <label className="field-group" style={{ minWidth: 200 }}>
              <span className="field-label t-label-sm">6-digit verification code</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className="input-control tabular-nums"
              />
            </label>
            <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
              {busy ? 'Verifying…' : 'Verify & activate'}
            </button>
          </div>
        </form>
      )}

      {verifiedFactors.map((factor) => (
        <div key={factor.id} className="inset-box inset-pad stack-md">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-md)' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span className="t-label-lg">{factor.friendlyName || 'TOTP Authenticator'}</span>
              <span className="t-label-sm" style={{ color: 'var(--on-surface-variant)' }}>
                Verified factor · Session assurance {aal.toUpperCase()}
              </span>
            </div>
            <button
              type="button"
              disabled={busy || aal !== 'aal2'}
              title={aal !== 'aal2' ? 'Verify current session (AAL2) below before removing this factor.' : undefined}
              onClick={() => handleUnenroll(factor.id)}
              className="btn btn-danger btn-sm"
            >
              Remove
            </button>
          </div>

          {aal !== 'aal2' && (
            <p className="t-body-xs" style={{ color: 'var(--on-surface-variant)', margin: 0 }}>
              Verify this session with your authenticator code below (AAL2) before removing or resetting a verified factor.
            </p>
          )}

          {aal !== 'aal2' && (
            <form
              onSubmit={(e) => handleVerifySession(e, factor.id)}
              style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-sm)', alignItems: 'flex-end', paddingTop: 'var(--space-sm)', borderTop: '1px solid var(--outline)' }}
            >
              <label className="field-group" style={{ flex: '1 1 200px' }}>
                <span className="field-label t-label-sm">
                  Verify current session to unlock AAL2
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={sessionCode}
                  onChange={(e) => setSessionCode(e.target.value)}
                  placeholder="Enter 6-digit code"
                  className="input-control tabular-nums"
                />
              </label>
              <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
                {busy ? 'Verifying…' : 'Verify Session (AAL2)'}
              </button>
            </form>
          )}
        </div>
      ))}
    </div>
  );
}

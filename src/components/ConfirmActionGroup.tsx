'use client';

import { useState } from 'react';
import { SubmitButton } from '@/components/SubmitButton';

export type ConfirmActionOption = {
  id: string;
  label: string;
  confirmLabel: string;
  pendingLabel: string;
  confirmMessage: string;
  name?: string;
  value?: string;
  variant?: 'primary' | 'secondary' | 'danger';
};

export function ConfirmActionGroup({
  options,
  disabled = false,
}: {
  options: ConfirmActionOption[];
  disabled?: boolean;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = options.find((opt) => opt.id === selectedId) ?? null;

  function buttonClass(variant?: ConfirmActionOption['variant']) {
    if (variant === 'danger') return 'btn btn-danger btn-sm';
    if (variant === 'secondary') return 'btn btn-secondary btn-sm';
    return 'btn btn-primary btn-sm';
  }

  if (selected) {
    return (
      <div
        className="confirm-panel"
        role="group"
        aria-label="Confirm action"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setSelectedId(null);
          }
        }}
      >
        <p className="t-body-md" style={{ fontWeight: 600 }}>
          {selected.confirmMessage}
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <SubmitButton
            name={selected.name}
            value={selected.value}
            disabled={disabled}
            pendingLabel={selected.pendingLabel}
            className={buttonClass(selected.variant)}
          >
            {selected.confirmLabel}
          </SubmitButton>
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="btn btn-secondary btn-sm"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          disabled={disabled}
          onClick={(event) => {
            const form = event.currentTarget.form;
            if (form && !form.reportValidity()) {
              return;
            }
            setSelectedId(option.id);
          }}
          className={buttonClass(option.variant)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

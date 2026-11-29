// Primary button (interaction-spec.md): native button, the reason is visible in text while it is
// disabled, and while loading it shows its loading label and ignores further clicks without
// losing focus (C6 shared component).
import { useId, type MouseEvent } from 'react';

export interface PrimaryButtonProps {
  label: string;
  testId: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
  /** When set, the button is disabled and this text explains why. */
  disabledReason?: string | null;
  loading?: boolean;
  loadingLabel?: string;
}

export function PrimaryButton({
  label,
  testId,
  onClick,
  type = 'button',
  disabledReason,
  loading = false,
  loadingLabel = 'Guardando...',
}: PrimaryButtonProps) {
  const reasonId = useId();
  const isDisabled = Boolean(disabledReason);

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (loading) {
      event.preventDefault();
      return;
    }
    onClick?.();
  }

  return (
    <div>
      <button
        type={type}
        className="button-primary"
        data-testid={testId}
        disabled={isDisabled}
        aria-disabled={loading ? true : undefined}
        aria-describedby={isDisabled ? reasonId : undefined}
        onClick={handleClick}
      >
        {loading ? loadingLabel : label}
      </button>
      {isDisabled && (
        <p id={reasonId} className="disabled-reason" data-testid={`${testId}-reason`}>
          {disabledReason}
        </p>
      )}
    </div>
  );
}

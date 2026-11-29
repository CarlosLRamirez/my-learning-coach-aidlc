// Confirmation dialog (interaction-spec.md, C6 shared component used by U2 and U3; NFR4.2):
// role="dialog" with aria-modal, labelled by its title and described by its message. Focus
// starts on Cancelar and stays inside (Tab and Shift+Tab cycle), Escape cancels and focus
// returns to the element that opened it. Texts are rendered as text nodes only (NFR1.16): a
// goal name with markup is shown literally.
import { useEffect, useId, useRef } from 'react';

export interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  /** U3: "Terminar sesión" in "¿Sigues ahí?"; "Cancelar" by default. */
  cancelLabel?: string;
  /** U3: what Escape does; cancels by default. */
  onEscape?: () => void;
  testId: string;
  /** While true the confirm button reads "Guardando..." and ignores clicks. */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  onEscape,
  testId,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const messageId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onEscape ?? onCancel);
  onCancelRef.current = onEscape ?? onCancel;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancelRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      // Focus trap: Tab and Shift+Tab cycle through the dialog's own controls.
      const focusable = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
      );
      if (focusable.length === 0) return;
      const index = focusable.indexOf(document.activeElement as HTMLElement);
      const step = event.shiftKey ? -1 : 1;
      event.preventDefault();
      focusable[(index + step + focusable.length) % focusable.length]?.focus();
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      // The opener may have been removed meanwhile (the list reloaded): then nothing to focus.
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  return (
    <div className="dialog-backdrop">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        className="dialog"
        data-testid={testId}
      >
        <h2 id={titleId}>{title}</h2>
        <p id={messageId} data-testid={`${testId}-message`}>
          {message}
        </p>
        <div className="row">
          <button
            ref={cancelRef}
            type="button"
            className="button-secondary"
            data-testid={`${testId}-cancel`}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className="button-primary"
            data-testid={`${testId}-confirm`}
            aria-disabled={busy ? true : undefined}
            onClick={() => {
              if (!busy) onConfirm();
            }}
          >
            {busy ? 'Guardando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmDialog } from '../../src/components/ConfirmDialog';

interface HarnessProps {
  onConfirm?: () => void;
  name?: string;
}

function Harness({ onConfirm = vi.fn(), name = 'Certificación CKA' }: HarnessProps) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)} data-testid="opener">
        Activar
      </button>
      {open && (
        <ConfirmDialog
          title="¿Cambiar de meta?"
          message={`Solo puedes tener una meta macro activa. ¿Mover ${name} a la lista de espera?`}
          testId="dialog"
          onConfirm={onConfirm}
          onCancel={() => setOpen(false)}
        />
      )}
    </div>
  );
}

describe('ConfirmDialog (NFR4.2, NFR1.16)', () => {
  it('is a modal dialog labelled by its title and described by its message; focus starts on Cancelar', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByTestId('opener'));

    const dialog = screen.getByRole('dialog', { name: '¿Cambiar de meta?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription(
      'Solo puedes tener una meta macro activa. ¿Mover Certificación CKA a la lista de espera?',
    );
    expect(screen.getByTestId('dialog-cancel')).toHaveFocus();
  });

  it('keeps focus inside with Tab and Shift+Tab', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByTestId('opener'));

    await userEvent.tab();
    expect(screen.getByTestId('dialog-confirm')).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByTestId('dialog-cancel')).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByTestId('dialog-confirm')).toHaveFocus();
  });

  it('Escape cancels and focus returns to the button that opened it; Confirmar confirms', async () => {
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    await userEvent.click(screen.getByTestId('opener'));
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('opener')).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId('opener'));
    await userEvent.click(screen.getByTestId('dialog-confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('shows a goal name with markup as plain text', async () => {
    render(<Harness name={'<script>alert(1)</script>'} />);
    await userEvent.click(screen.getByTestId('opener'));

    expect(screen.getByTestId('dialog-message')).toHaveTextContent(
      '¿Mover <script>alert(1)</script> a la lista de espera?',
    );
    expect(screen.getByRole('dialog').querySelector('script')).toBeNull();
  });
});

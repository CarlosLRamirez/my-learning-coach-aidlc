import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SAVE_TEXT, STORAGE_BLOCKED_TEXT, SaveIndicator } from '../../src/components/SaveIndicator';

describe('SaveIndicator (NFR8.10, NFR8.12)', () => {
  it('says each of the 4 states in text inside role="status"; only the error offers Reintentar with its code', async () => {
    const onRetry = vi.fn();
    const { rerender } = render(<SaveIndicator status="saving" onRetry={onRetry} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Guardando...');
    expect(screen.queryByTestId('session-retry-save-button')).toBeNull();

    rerender(<SaveIndicator status="saved" onRetry={onRetry} />);
    expect(status).toHaveTextContent('Guardado');
    expect(status).toHaveClass('save-ok');
    rerender(<SaveIndicator status="offline" onRetry={onRetry} />);
    expect(status).toHaveTextContent('Sin conexión, se guardará al volver');

    rerender(<SaveIndicator status="error" errorCode="SERVER" onRetry={onRetry} />);
    expect(status).toHaveTextContent('No se pudo guardar');
    expect(screen.getByTestId('session-save-error-code')).toHaveTextContent('SERVER');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(Object.values(SAVE_TEXT).filter(Boolean)).toHaveLength(4);
  });

  it('shows nothing before the first change and warns when the browser cannot keep the buffer (NFR3.9)', () => {
    const { rerender } = render(<SaveIndicator status="idle" onRetry={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('');
    expect(screen.queryByTestId('session-storage-blocked')).toBeNull();
    rerender(<SaveIndicator status="saving" storageBlocked onRetry={vi.fn()} />);
    expect(screen.getByTestId('session-storage-blocked')).toHaveTextContent(STORAGE_BLOCKED_TEXT);
  });
});

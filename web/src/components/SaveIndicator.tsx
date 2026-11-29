// Save indicator of P3 (observability-design.md NFR8.10, interaction-spec.md): four states in
// text inside role="status", never only a colour. "No se pudo guardar" offers Reintentar and the
// error code in small print (NFR8.12). The NFR3.9 notice appears when localStorage is refused.
import type { SaveStatus } from '../session/sessionSync';

export const SAVE_TEXT: Readonly<Record<SaveStatus, string>> = {
  idle: '',
  saving: 'Guardando...',
  saved: 'Guardado',
  offline: 'Sin conexión, se guardará al volver',
  error: 'No se pudo guardar',
};

export const STORAGE_BLOCKED_TEXT =
  'Este navegador no permite guardar sin conexión: no cierres la pestaña hasta ver «Guardado»';

const CLASS_NAME: Readonly<Record<SaveStatus, string>> = {
  idle: 'secondary-text',
  saving: 'secondary-text',
  saved: 'success-text save-ok',
  offline: 'warning-text',
  error: 'error-text',
};

export interface SaveIndicatorProps {
  status: SaveStatus;
  errorCode?: string | undefined;
  storageBlocked?: boolean;
  onRetry: () => void;
}

export function SaveIndicator({ status, errorCode, storageBlocked, onRetry }: SaveIndicatorProps) {
  return (
    <div className="save-indicator" data-testid="save-indicator">
      <span role="status" className={CLASS_NAME[status]} data-testid="session-save-status">
        {SAVE_TEXT[status]}
      </span>
      {status === 'error' && (
        <span className="row">
          <button
            type="button"
            className="button-secondary"
            onClick={onRetry}
            data-testid="session-retry-save-button"
          >
            Reintentar
          </button>
          {errorCode && (
            <small className="secondary-text" data-testid="session-save-error-code">
              {errorCode}
            </small>
          )}
        </span>
      )}
      {storageBlocked && (
        <p className="warning-text" data-testid="session-storage-blocked">
          {STORAGE_BLOCKED_TEXT}
        </p>
      )}
    </div>
  );
}

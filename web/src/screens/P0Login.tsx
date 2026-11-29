// P0 Entrada (W1, BR1.1-BR1.3): own login form; shows no user data.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AuthError, SIGN_IN_MESSAGES, type AuthAdapter } from '../auth/AuthAdapter';
import { PrimaryButton } from '../components/PrimaryButton';

export const SESSION_EXPIRED_MESSAGE =
  'Tu sesión terminó. Entra de nuevo; lo que escribiste sigue guardado.';

export interface P0LoginProps {
  auth: AuthAdapter;
  onSignedIn: () => void;
  sessionExpired?: boolean;
}

export default function P0Login({ auth, onSignedIn, sessionExpired = false }: P0LoginProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const usernameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    usernameRef.current?.focus();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await auth.signIn(username.trim(), password);
      setPassword('');
      onSignedIn();
    } catch (failure) {
      const kind = failure instanceof AuthError ? failure.kind : 'UNAVAILABLE';
      setError(SIGN_IN_MESSAGES[kind]);
      setSubmitting(false);
    }
  }

  return (
    <main className="screen" data-testid="screen-p0">
      <h1>My Learning Coach</h1>
      {sessionExpired && (
        <p className="card" role="status" data-testid="login-expired-message">
          {SESSION_EXPIRED_MESSAGE}
        </p>
      )}
      <form className="card screen" onSubmit={handleSubmit} noValidate data-testid="login-form">
        <div className="field">
          <label htmlFor="login-username">Usuario</label>
          <input
            id="login-username"
            ref={usernameRef}
            type="text"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            data-testid="login-username-input"
          />
        </div>
        <div className="field">
          <label htmlFor="login-password">Contraseña</label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            data-testid="login-password-input"
          />
        </div>
        <PrimaryButton
          type="submit"
          label="Entrar"
          loading={submitting}
          loadingLabel="Entrando..."
          testId="login-submit-button"
        />
        <div role="alert" data-testid="login-error">
          {error && <p className="error-text">{error}</p>}
        </div>
      </form>
    </main>
  );
}

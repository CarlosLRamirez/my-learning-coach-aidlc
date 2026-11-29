// AppShell: state-based navigation (no router library, NFR5.4) and screens loaded per screen
// with React.lazy. When the session expires, P0 is shown over the current screen, which stays
// mounted so nothing typed is lost (NFR8.2).
// U3: each page load is one tab (`pageTabId`); signing in again bumps `authEpoch` so P3 resends
// what is pending (BR12.3); Retomar opens P3 paused (BR11.2); "Cerrarla ahora" and "Terminar
// sesión" open P4 while the buffer is sent (BR11.3, NFR6.3); "Salir" asks before losing unsaved
// changes (NFR1.18).
// U4: "Completar sesión" opens P5 Resultado instead of Inicio (BR15.1); its "Volver al inicio"
// opens P1 again, which reads the note just saved (BR15.2).
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import './theme.css';
import { createApiClient, type ApiClient } from './api/client';
import type { Session } from './api/types';
import type { AuthAdapter } from './auth/AuthAdapter';
import { ConfirmDialog } from './components/ConfirmDialog';
import {
  clearPendingSaves,
  createSessionSync,
  hasPendingSaves,
  pageTabId,
  type FlushOutcome,
  type SessionSync,
} from './session/sessionSync';

const P0Login = lazy(() => import('./screens/P0Login'));
const P1Home = lazy(() => import('./screens/P1Home'));
// U2: the complete Metas screen (with the create form of U1 and ConfirmDialog) in one chunk.
const P2Goals = lazy(() => import('./screens/P2Goals'));
const P3Session = lazy(() => import('./screens/P3Session'));
const P4Close = lazy(() => import('./screens/P4Close'));
// U4 (NFR5.17): P5 and the plant illustrations in their own chunks, preloaded while P4 is open.
const loadP5Result = () => import('./screens/P5Result');
const P5Result = lazy(loadP5Result);
// The same chunk that slots/index.tsx loads lazily; imported here only to warm it up.
const loadPlantFigure = () => import('./progress/PlantFigure');

type AuthState = 'checking' | 'signedOut' | 'signedIn' | 'expired';

type Screen =
  | { name: 'home'; visit: number; notice?: string }
  | { name: 'goals' }
  | { name: 'session'; session: Session; resume: boolean }
  | {
      name: 'close';
      session: Session;
      workSeconds: number;
      sync?: SessionSync;
      beforeClose?: () => Promise<FlushOutcome>;
    }
  | { name: 'result'; session: Session };

export const SIGN_OUT_TEXT = {
  title: 'Tienes cambios sin guardar',
  message: 'Tienes cambios sin guardar. Si sales ahora, se perderán.',
  confirm: 'Salir igual',
} as const;

export interface AppProps {
  auth: AuthAdapter;
  /** Injectable for tests; built from `auth` otherwise. */
  api?: ApiClient;
}

function Loading() {
  return (
    <div className="screen" role="status">
      <span className="visually-hidden">Cargando...</span>
      <div className="skeleton" />
    </div>
  );
}

export function StartupError() {
  return (
    <main className="screen" role="alert">
      <h1>My Learning Coach</h1>
      <p className="error-text">No pude cargar la configuración de la app. Recarga la página.</p>
    </main>
  );
}

export default function App({ auth, api: injectedApi }: AppProps) {
  const tabId = useMemo(() => pageTabId(), []);
  const [authState, setAuthState] = useState<AuthState>('checking');
  const [authEpoch, setAuthEpoch] = useState(0);
  const [screen, setScreen] = useState<Screen>({ name: 'home', visit: 0 });
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  /** The sync of the session on screen (P3's, or the one handed to P4). */
  const currentSync = useRef<SessionSync | null>(null);

  const api = useMemo(
    () =>
      injectedApi ??
      createApiClient({
        getAccessToken: () => auth.getAccessToken(),
        onUnauthorized: () => setAuthState((state) => (state === 'signedIn' ? 'expired' : state)),
        tabId,
      }),
    [auth, injectedApi, tabId],
  );

  useEffect(() => {
    let active = true;
    const unsubscribe = auth.onSessionExpired(() =>
      setAuthState((state) => (state === 'signedIn' ? 'expired' : state)),
    );
    auth
      .restoreSession()
      .then((restored) => active && setAuthState(restored ? 'signedIn' : 'signedOut'))
      .catch(() => active && setAuthState('signedOut'));
    return () => {
      active = false;
      unsubscribe();
    };
  }, [auth]);

  const signedIn = () => {
    setAuthState('signedIn');
    setAuthEpoch((epoch) => epoch + 1);
  };

  const goHome = (notice?: string) => {
    currentSync.current = null;
    setScreen((current) => ({
      name: 'home',
      visit: current.name === 'home' ? current.visit + 1 : Date.now(),
      ...(notice ? { notice } : {}),
    }));
  };

  /** "Cerrarla ahora" (BR11.3): the buffer goes first, with the take-over of BR10.5. */
  function closeNow(session: Session) {
    const sync = createSessionSync({ api, session, tabId });
    const pending = sync.pendingState();
    if (!pending) {
      sync.dispose();
      setScreen({ name: 'close', session, workSeconds: session.workSecondsAccumulated });
      return;
    }
    const first = sync.takeOver(pending);
    currentSync.current = sync;
    setScreen({
      name: 'close',
      session: { ...session, notes: pending.notes, workSecondsAccumulated: pending.workSeconds },
      workSeconds: pending.workSeconds,
      sync,
      beforeClose: async () => {
        const outcome = await first;
        return outcome === 'saved' || outcome === 'gone' ? outcome : sync.flush();
      },
    });
  }

  function finished(session: Session, workSeconds: number, sync?: SessionSync) {
    currentSync.current = sync ?? null;
    setScreen({
      name: 'close',
      session,
      workSeconds,
      ...(sync ? { sync, beforeClose: () => sync.flush() } : {}),
    });
  }

  function endClose(release: () => void, notice?: string) {
    release();
    goHome(notice);
  }

  /** U4 (BR15.1): after "Completar sesión", P5 with the session the server closed. */
  function showResult(release: () => void, closed: Session) {
    release();
    currentSync.current = null;
    setScreen({ name: 'result', session: closed });
  }

  // U4 (NFR5.17): while P4 is open, the P5 chunk and the plant illustrations are fetched.
  const isClosing = screen.name === 'close';
  useEffect(() => {
    if (!isClosing) return;
    void Promise.all([loadP5Result(), loadPlantFigure()]).catch(() => {
      // A failed preload is retried by React.lazy when P5 opens.
    });
  }, [isClosing]);

  async function requestSignOut() {
    const sync = currentSync.current;
    if (sync?.hasUnsent()) await sync.flush();
    if (sync?.hasUnsent() || hasPendingSaves()) {
      setConfirmSignOut(true);
      return;
    }
    await signOut();
  }

  async function signOut(dropBuffers = false) {
    setConfirmSignOut(false);
    if (dropBuffers) {
      currentSync.current?.dispose();
      clearPendingSaves();
    }
    await auth.signOut().finally(() => setAuthState('signedOut'));
  }

  function renderScreen() {
    switch (screen.name) {
      case 'home':
        return (
          <P1Home
            key={screen.visit}
            api={api}
            tabId={tabId}
            notice={screen.notice ?? null}
            onCreateGoal={() => setScreen({ name: 'goals' })}
            onOpenGoals={() => setScreen({ name: 'goals' })}
            onSessionOpened={(session) => setScreen({ name: 'session', session, resume: false })}
            onResumeSession={(session) => setScreen({ name: 'session', session, resume: true })}
            onCloseNow={closeNow}
          />
        );
      case 'goals':
        return <P2Goals api={api} onSaved={() => goHome()} onBack={() => goHome()} />;
      case 'session':
        return (
          <P3Session
            api={api}
            session={screen.session}
            resume={screen.resume}
            tabId={tabId}
            authEpoch={authEpoch}
            onSyncReady={(sync) => (currentSync.current = sync)}
            onFinished={finished}
            onDiscarded={() => goHome()}
            onGone={(notice) => goHome(notice)}
          />
        );
      case 'close': {
        const release = () => screen.sync?.release();
        return (
          <P4Close
            api={api}
            session={screen.session}
            workSeconds={screen.workSeconds}
            {...(screen.beforeClose ? { beforeClose: screen.beforeClose } : {})}
            onClosed={(closed) => showResult(release, closed)}
            onGone={(notice) => endClose(release, notice)}
          />
        );
      }
      case 'result':
        return <P5Result api={api} session={screen.session} onHome={() => goHome()} />;
    }
  }

  if (authState === 'checking') return <Loading />;

  return (
    <Suspense fallback={<Loading />}>
      {authState === 'signedOut' ? (
        <P0Login auth={auth} onSignedIn={signedIn} />
      ) : (
        <>
          {authState === 'expired' && <P0Login auth={auth} sessionExpired onSignedIn={signedIn} />}
          <div hidden={authState === 'expired'} data-testid="app-shell">
            <header className="app-header">
              <p className="app-title">My Learning Coach</p>
              <div className="row">
                {/* Metas is reached from Inicio only, never from an open session. */}
                {screen.name === 'home' && (
                  <button
                    type="button"
                    className="button-secondary"
                    data-testid="app-goals-button"
                    onClick={() => setScreen({ name: 'goals' })}
                  >
                    Metas
                  </button>
                )}
                <button
                  type="button"
                  className="button-secondary"
                  data-testid="app-sign-out-button"
                  onClick={() => void requestSignOut()}
                >
                  Salir
                </button>
              </div>
            </header>
            {renderScreen()}
          </div>
          {confirmSignOut && (
            <ConfirmDialog
              title={SIGN_OUT_TEXT.title}
              message={SIGN_OUT_TEXT.message}
              confirmLabel={SIGN_OUT_TEXT.confirm}
              testId="sign-out-dialog"
              onConfirm={() => void signOut(true)}
              onCancel={() => setConfirmSignOut(false)}
            />
          )}
        </>
      )}
    </Suspense>
  );
}

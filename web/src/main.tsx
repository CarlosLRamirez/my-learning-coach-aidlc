// Production entry point: reads /config.json and mounts the app with the Cognito adapter.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App, { StartupError } from './App';
import { createCognitoAuth } from './auth/cognitoAuth';
import { loadConfig } from './auth/config';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');
const root = createRoot(container);

loadConfig()
  .then((config) => {
    root.render(
      <StrictMode>
        <App auth={createCognitoAuth(config)} />
      </StrictMode>,
    );
  })
  .catch((error: unknown) => {
    console.error('Startup failed', error instanceof Error ? error.name : 'UnknownError');
    root.render(<StartupError />);
  });

// Test-only values shared by the e2e entry (browser) and the Playwright specs (Node).
// None of them is a real credential: they only open the fake AuthAdapter of e2e/main.e2e.tsx.
export const E2E_MARKER = 'E2E_FAKE_AUTH';
export const E2E_USERNAME = 'testuser';
export const E2E_PASSWORD = 'contrasena-de-prueba-123';
export const E2E_ACCESS_TOKEN = 'e2e-fake-access-token';

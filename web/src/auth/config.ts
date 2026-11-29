// Cognito configuration (region, user pool and app client) is read from /config.json, which the
// pipeline writes from Terraform outputs at deploy time. It is public, not secret, and not in code.

export interface AuthConfig {
  region: string;
  userPoolId: string;
  userPoolClientId: string;
}

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

const REGION = /^[a-z]{2}(-[a-z]+)+-\d$/;
const USER_POOL_ID = /^[a-z]{2}(-[a-z]+)+-\d_[A-Za-z0-9]+$/;
const CLIENT_ID = /^[a-z0-9]{20,128}$/;

export function parseConfig(value: unknown): AuthConfig {
  const candidate = (value ?? {}) as Partial<Record<keyof AuthConfig, unknown>>;
  const { region, userPoolId, userPoolClientId } = candidate;
  if (
    typeof region !== 'string' ||
    !REGION.test(region) ||
    typeof userPoolId !== 'string' ||
    !USER_POOL_ID.test(userPoolId) ||
    typeof userPoolClientId !== 'string' ||
    !CLIENT_ID.test(userPoolClientId)
  ) {
    throw new ConfigError('config.json is missing or invalid');
  }
  return { region, userPoolId, userPoolClientId };
}

export async function loadConfig(fetchFn: typeof fetch = fetch): Promise<AuthConfig> {
  let response: Response;
  try {
    response = await fetchFn('/config.json', { cache: 'no-store' });
  } catch (error) {
    throw new ConfigError('config.json could not be fetched', { cause: error });
  }
  if (!response.ok) throw new ConfigError(`config.json answered ${response.status}`);
  return parseConfig(await response.json().catch(() => null));
}

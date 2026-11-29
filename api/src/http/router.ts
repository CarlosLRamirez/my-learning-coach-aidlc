// HTTP API routes of U1 (C1, C2, C3) and U2 (13 routes of C2) for API Gateway HTTP API payload
// v2 events. The JWT authorizer validates the token before the function runs (NFR1.2, NFR1.13);
// the router checks the `sub` claim again as defence in depth (BR1.1). Writes need an
// Idempotency-Key (NFR2.4, NFR2.11) and every body is validated before any logic (NFR1.8,
// NFR1.14). Business-rule rejections answer 409 with their own `code` and are logged with it
// (NFR8.8, NFR8.9); none becomes a 5xx.
// U3 (NFR8.11): the autosave is `sessions.autosave` (`sessions.takeOver` with takeOver) and keeps
// its Idempotency-Key on the session instead of an IDEMP# item; `sessions.discard` is new; and
// GET /api/health also answers the deployed function version.
// U4 (NFR1.22, NFR8.13): `progress.get` (GET /api/progress, logged with `sessionsRead`) and
// `goals.get` (GET /api/goals/{goalId}). Each route declares its API Gateway path template, the
// single source of `routeTable()`, which scripts/export-routes.mjs writes to routes.json.
import type {
  APIGatewayProxyEventV2WithJWTAuthorizer,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';
import type { ZodType } from 'zod';
import {
  activateSchema,
  addInterestSchema,
  addMilestoneSchema,
  addSourceSchema,
  autosaveSessionSchema,
  closeSessionSchema,
  createGoalSchema,
  parseBody,
  patchGoalSchema,
  patchMilestoneSchema,
  startSessionSchema,
} from '../domain/schemas';
import { ConditionFailedError, InfrastructureError, TransactionConflictError } from '../repo/db';
import { RULE_MESSAGES, ruleCodeOf } from '../repo/transactionErrors';
import type { GoalsService } from '../services/goalsService';
import type { IdempotencyService } from '../services/idempotency';
import type { ProgressService } from '../services/progressService';
import type { SessionsService } from '../services/sessionsService';
import type { WaitlistService } from '../services/waitlistService';
import type { IdempotencyItemBuilder, ServiceResponse } from '../services/types';
import {
  AppError,
  conflict,
  internalError,
  notFound,
  unauthorized,
  validationError,
} from './errors';
import type { RequestLogger } from './logger';

export type ApiEvent = APIGatewayProxyEventV2WithJWTAuthorizer;
export type ApiResult = APIGatewayProxyStructuredResultV2;

export interface RouterDeps {
  goals: GoalsService;
  sessions: SessionsService;
  waitlist: WaitlistService;
  idempotency: IdempotencyService;
  logger: RequestLogger;
  /** U4: GET /api/progress (C4). Without it that route answers 500; app.ts always sets it. */
  progress?: ProgressService;
  /** Monotonic milliseconds, for `durationMs`. */
  elapsed?: () => number;
  /**
   * U3: the deployed function version (AWS_LAMBDA_FUNCTION_VERSION, set by Lambda), answered by
   * GET /api/health so the smoke test checks that the new version is the one serving.
   */
  version?: string;
}

/** Version answered when the runtime does not set one (local runs and tests). */
export const UNKNOWN_VERSION = 'unknown';

interface RequestContext {
  sub: string;
  username: string;
  /** First path parameter (the session id), empty when the route has none. */
  sessionId: string;
  /** Every path parameter in order: `[goalId, milestoneId]` for a milestone route. */
  params: string[];
  query: Record<string, string | undefined>;
  body: unknown;
  /** The validated Idempotency-Key of a write route (empty on reads). */
  idempotencyKey: string;
  write: (
    run: (builder: IdempotencyItemBuilder) => Promise<ServiceResponse>,
  ) => Promise<ServiceResponse>;
  /** U4 (NFR8.13): extra numeric fields of this request's log line, e.g. `sessionsRead`. */
  annotate: (fields: Record<string, number>) => void;
}

interface RouteDefinition {
  method: string;
  /**
   * U4: the path template of the route key, as API Gateway declares it (`/api/goals/{goalId}`).
   * The router builds its pattern from it and exports the list as routes.json (plan, point 3).
   */
  path: string;
  operation: string;
  /** NFR8.7: an operation name that depends on the body (marking versus renaming). */
  operationFor?: (body: unknown) => string;
  isPublic?: boolean;
  isWrite?: boolean;
  /** Body schema checked before any logic, including the idempotency lookup (NFR1.8). */
  schema?: ZodType<unknown>;
  handle: (context: RequestContext) => Promise<ServiceResponse> | ServiceResponse;
}

interface Route extends RouteDefinition {
  pattern: RegExp;
}

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,128}$/;
/** Every path parameter (session, goal, milestone, source and interest ids). */
const PARAM_PATTERN = '([A-Za-z0-9_-]{1,64})';

/** `/api/goals/{goalId}/finish` -> /^\/api\/goals\/([A-Za-z0-9_-]{1,64})\/finish$/ */
export function patternOf(path: string): RegExp {
  const parts = path.split(/\{[A-Za-z]+\}/);
  const escaped = parts.map((part) => part.replace(/[.*+?^$()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${escaped.join(PARAM_PATTERN)}$`);
}

const at = (params: string[], index: number) => params[index] ?? '';

/** The 13 routes of U2 with the operation names of observability-design.md (NFR8.7). */
function buildU2Routes({ goals, waitlist }: RouterDeps): RouteDefinition[] {
  const goalPath = (rest = '') => `/api/goals/{goalId}${rest}`;
  return [
    {
      method: 'GET',
      path: '/api/goals',
      operation: 'goals.listByStatus',
      handle: ({ query }) => goals.listGoals(query),
    },
    {
      method: 'PATCH',
      path: goalPath(),
      operation: 'goals.update',
      isWrite: true,
      schema: patchGoalSchema,
      handle: ({ params, body, write }) =>
        write((builder) => goals.updateGoal(at(params, 0), body, builder)),
    },
    {
      method: 'POST',
      path: goalPath('/finish'),
      operation: 'goals.finish',
      isWrite: true,
      handle: ({ params, write }) => write((builder) => goals.finishGoal(at(params, 0), builder)),
    },
    {
      method: 'POST',
      path: goalPath('/activate'),
      operation: 'goals.activate',
      isWrite: true,
      schema: activateSchema,
      handle: ({ params, body, write }) =>
        write((builder) => goals.activateGoal(at(params, 0), body, builder)),
    },
    {
      method: 'POST',
      path: goalPath('/milestones'),
      operation: 'milestones.add',
      isWrite: true,
      schema: addMilestoneSchema,
      handle: ({ params, body, write }) =>
        write((builder) => goals.addMilestone(at(params, 0), body, builder)),
    },
    {
      method: 'PATCH',
      path: goalPath('/milestones/{milestoneId}'),
      operation: 'milestones.toggle',
      operationFor: (body) =>
        typeof (body as { completed?: unknown } | undefined)?.completed === 'boolean'
          ? 'milestones.toggle'
          : 'milestones.rename',
      isWrite: true,
      schema: patchMilestoneSchema,
      handle: ({ params, body, write }) =>
        write((builder) => goals.updateMilestone(at(params, 0), at(params, 1), body, builder)),
    },
    {
      method: 'DELETE',
      path: goalPath('/milestones/{milestoneId}'),
      operation: 'milestones.remove',
      isWrite: true,
      handle: ({ params, write }) =>
        write((builder) => goals.removeMilestone(at(params, 0), at(params, 1), builder)),
    },
    {
      method: 'POST',
      path: goalPath('/sources'),
      operation: 'sources.add',
      isWrite: true,
      schema: addSourceSchema,
      handle: ({ params, body, write }) =>
        write((builder) => goals.addSource(at(params, 0), body, builder)),
    },
    {
      method: 'DELETE',
      path: goalPath('/sources/{sourceId}'),
      operation: 'sources.remove',
      isWrite: true,
      handle: ({ params, write }) =>
        write((builder) => goals.removeSource(at(params, 0), at(params, 1), builder)),
    },
    {
      method: 'GET',
      path: '/api/waitlist',
      operation: 'waitlist.list',
      handle: () => waitlist.list(),
    },
    {
      method: 'POST',
      path: '/api/waitlist',
      operation: 'waitlist.add',
      isWrite: true,
      schema: addInterestSchema,
      handle: ({ body, write }) => write((builder) => waitlist.add(body, builder)),
    },
    {
      method: 'DELETE',
      path: '/api/waitlist/{interestId}',
      operation: 'waitlist.remove',
      isWrite: true,
      handle: ({ params, write }) => write((builder) => waitlist.remove(at(params, 0), builder)),
    },
    {
      method: 'POST',
      path: '/api/waitlist/{interestId}/activate',
      operation: 'waitlist.activate',
      isWrite: true,
      schema: activateSchema,
      handle: ({ params, body, write }) =>
        write((builder) => waitlist.activate(at(params, 0), body, builder)),
    },
  ];
}

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
};

/**
 * U4 (NFR1.22, NFR8.13): the progress of C4 and the read-only goal of C2 (BR15.3). They go after
 * U1's `GET /api/goals/active`, so `active` is never read as a goal id.
 * `POST /api/sessions/{id}/discard` (U3) was already here; U4 declares it in API Gateway.
 */
function buildU4Routes(deps: RouterDeps): RouteDefinition[] {
  return [
    {
      method: 'GET',
      path: '/api/progress',
      operation: 'progress.get',
      handle: async ({ query, annotate }) => {
        if (!deps.progress) throw new Error('The progress service is not configured');
        const { response, sessionsRead } = await deps.progress.getProgress(query);
        annotate({ sessionsRead });
        return response;
      },
    },
    {
      method: 'GET',
      path: '/api/goals/{goalId}',
      operation: 'goals.get',
      handle: ({ params }) => deps.goals.getGoal(at(params, 0)),
    },
  ];
}

function buildRoutes(deps: RouterDeps): Route[] {
  return buildRouteDefinitions(deps).map((definition) => ({
    ...definition,
    pattern: patternOf(definition.path),
  }));
}

function buildRouteDefinitions(deps: RouterDeps): RouteDefinition[] {
  const { goals, sessions } = deps;
  return [
    ...buildU2Routes(deps),
    {
      method: 'GET',
      path: '/api/health',
      operation: 'GET /api/health',
      isPublic: true,
      handle: () => ({
        status: 200,
        body: { status: 'ok', version: deps.version ?? UNKNOWN_VERSION },
      }),
    },
    {
      method: 'GET',
      path: '/api/me',
      operation: 'GET /api/me',
      handle: ({ sub, username }) => ({ status: 200, body: { userId: sub, username } }),
    },
    {
      method: 'GET',
      path: '/api/goals/active',
      operation: 'GET /api/goals/active',
      handle: () => goals.getActiveGoal(),
    },
    {
      method: 'POST',
      path: '/api/goals',
      operation: 'POST /api/goals',
      isWrite: true,
      schema: createGoalSchema,
      handle: ({ body, write }) => write((builder) => goals.createGoal(body, builder)),
    },
    {
      method: 'GET',
      path: '/api/sessions/active',
      operation: 'GET /api/sessions/active',
      handle: () => sessions.getActiveSession(),
    },
    {
      method: 'GET',
      path: '/api/sessions/last-closing-note',
      operation: 'GET /api/sessions/last-closing-note',
      handle: () => sessions.getLastClosingNote(),
    },
    {
      method: 'POST',
      path: '/api/sessions',
      operation: 'POST /api/sessions',
      isWrite: true,
      schema: startSessionSchema,
      handle: ({ body, write }) => write((builder) => sessions.startSession(body, builder)),
    },
    {
      method: 'PATCH',
      path: '/api/sessions/{id}',
      operation: 'sessions.autosave',
      operationFor: (body) =>
        (body as { takeOver?: unknown } | undefined)?.takeOver === true
          ? 'sessions.takeOver'
          : 'sessions.autosave',
      isWrite: true,
      schema: autosaveSessionSchema,
      // NFR2.16: the key is stored on the session as lastSaveKey, so one autosave is one write.
      handle: ({ sessionId, body, idempotencyKey }) =>
        sessions.autosave(sessionId, body, idempotencyKey),
    },
    {
      method: 'POST',
      path: '/api/sessions/{id}/discard',
      operation: 'sessions.discard',
      isWrite: true,
      // NFR1.19: discard has no body; anything sent is ignored.
      handle: ({ sessionId, write }) => write((builder) => sessions.discard(sessionId, builder)),
    },
    {
      method: 'POST',
      path: '/api/sessions/{id}/close',
      operation: 'POST /api/sessions/{id}/close',
      isWrite: true,
      schema: closeSessionSchema,
      handle: ({ sessionId, body, write }) =>
        write((builder) => sessions.closeSession(sessionId, body, builder)),
    },
    ...buildU4Routes(deps),
  ];
}

/** Placeholder services: the route table is read without running any handler. */
const NO_SERVICE = new Proxy(
  {},
  {
    get: () => () => {
      throw new Error('Route table only');
    },
  },
);

/**
 * U4 (plan, point 3): every route key of the router, `METHOD /path`, mapped to whether it needs
 * the JWT authorizer. scripts/export-routes.mjs writes it to api/src/http/routes.json, which the
 * Terraform test compares with infra/app/api.tf.
 */
export function routeTable(): Record<string, boolean> {
  const placeholder = NO_SERVICE as never;
  const definitions = buildRouteDefinitions({
    goals: placeholder,
    sessions: placeholder,
    waitlist: placeholder,
    idempotency: placeholder,
    logger: placeholder,
  });
  // Sorted by code unit, so the file is the same on every machine and locale.
  const keys = definitions.map((definition) => `${definition.method} ${definition.path}`);
  const table: Record<string, boolean> = {};
  definitions
    .map((definition, index) => ({ key: keys[index] ?? '', isPublic: definition.isPublic }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .forEach(({ key, isPublic }) => (table[key] = isPublic !== true));
  return table;
}

function parseJsonBody(event: ApiEvent): unknown {
  if (event.body === undefined || event.body === null || event.body === '') return undefined;
  const text = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AppError(400, 'INVALID_JSON', 'El cuerpo de la petición no es JSON válido.');
  }
}

function readClaims(event: ApiEvent): { sub: string; username: string } | null {
  const claims = event.requestContext.authorizer?.jwt?.claims ?? {};
  const sub = claims.sub;
  if (typeof sub !== 'string' || sub.length === 0) return null;
  const username = claims.username ?? claims['cognito:username'] ?? '';
  return { sub, username: String(username) };
}

function header(event: ApiEvent, name: string): string | undefined {
  const headers = event.headers ?? {};
  const wanted = name.toLowerCase();
  const match = Object.keys(headers).find((key) => key.toLowerCase() === wanted);
  return match ? headers[match] : undefined;
}

function toError(error: unknown): { appError: AppError; errorCode: string } {
  if (error instanceof AppError) return { appError: error, errorCode: error.code };
  if (error instanceof ConditionFailedError) {
    // NFR8.8: a rule rejected by a transaction condition answers its own code.
    const code = ruleCodeOf(error.reason);
    if (code) return { appError: conflict(code, RULE_MESSAGES[code]), errorCode: code };
    if (error.reason === 'ITEM_NOT_FOUND') {
      return {
        appError: notFound('NOT_FOUND', 'No encontré ese elemento.'),
        errorCode: 'NOT_FOUND',
      };
    }
    return {
      appError: conflict('CONFLICT', RULE_MESSAGES.CONFLICT),
      errorCode: error.reason,
    };
  }
  if (error instanceof TransactionConflictError) {
    return { appError: conflict('CONFLICT', RULE_MESSAGES.CONFLICT), errorCode: 'CONFLICT' };
  }
  if (error instanceof InfrastructureError) {
    const cause = (error.cause as { name?: string } | undefined)?.name ?? 'Unknown';
    return { appError: internalError(), errorCode: `DB_${cause}` };
  }
  return { appError: internalError(), errorCode: 'INTERNAL' };
}

function respond(response: ServiceResponse): ApiResult {
  return {
    statusCode: response.status,
    headers: JSON_HEADERS,
    body: JSON.stringify(response.body),
  };
}

export function createRouter(deps: RouterDeps): (event: ApiEvent) => Promise<ApiResult> {
  const routes = buildRoutes(deps);
  const elapsed = deps.elapsed ?? (() => performance.now());

  async function dispatch(
    event: ApiEvent,
    path: string,
    method: string,
    setOperation: (op: string) => void,
    annotate: (fields: Record<string, number>) => void,
  ) {
    for (const route of routes) {
      const match = route.method === method ? route.pattern.exec(path) : null;
      if (!match) continue;
      setOperation(route.operation);
      if (route.isPublic) return route.handle({} as RequestContext);
      const claims = readClaims(event);
      if (!claims) throw unauthorized();
      const key = header(event, 'idempotency-key');
      if (route.isWrite && (key === undefined || !IDEMPOTENCY_KEY.test(key))) {
        throw validationError({
          'Idempotency-Key': 'Falta la cabecera Idempotency-Key o no es válida.',
        });
      }
      const body = route.isWrite ? parseJsonBody(event) : undefined;
      if (route.operationFor) setOperation(route.operationFor(body));
      if (route.schema) {
        const parsed = parseBody(route.schema, body);
        if (!parsed.ok) throw validationError(parsed.fields);
      }
      const routeKey = `${method} ${path}`;
      // Only write routes call `write`, and for them the key was validated above.
      const idempotencyKey = key ?? '';
      return route.handle({
        ...claims,
        sessionId: match[1] ?? '',
        params: match.slice(1),
        query: event.queryStringParameters ?? {},
        body,
        idempotencyKey,
        write: (run) => deps.idempotency.execute(idempotencyKey, routeKey, body, run),
        annotate,
      });
    }
    throw notFound('ROUTE_NOT_FOUND', 'No existe esa ruta.');
  }

  return async (event) => {
    const started = elapsed();
    const method = event.requestContext.http.method.toUpperCase();
    const path = event.rawPath;
    let operation = 'UNKNOWN';
    let result: ApiResult;
    let errorCode: string | undefined;
    const extra: Record<string, number> = {};
    try {
      result = respond(
        await dispatch(
          event,
          path,
          method,
          (op) => (operation = op),
          (fields) => Object.assign(extra, fields),
        ),
      );
    } catch (error) {
      const mapped = toError(error);
      errorCode = mapped.errorCode;
      result = respond({ status: mapped.appError.status, body: mapped.appError.toBody() });
    }
    deps.logger.request({
      ...extra,
      requestId: event.requestContext.requestId,
      operation,
      status: result.statusCode,
      errorCode,
      durationMs: Math.round(elapsed() - started),
    });
    return result;
  };
}

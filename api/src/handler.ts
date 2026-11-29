// AWS Lambda entry point (API Gateway HTTP API, payload v2). Configuration comes only from the
// environment: TABLE_NAME (and DYNAMODB_ENDPOINT in tests). No secrets are read here.
// AWS_LAMBDA_FUNCTION_VERSION is set by Lambda itself: the published version that is running.
import { createApp } from './app';
import { createDb } from './repo/db';
import type { ApiEvent, ApiResult } from './http/router';

const app = createApp({ db: createDb(), version: process.env.AWS_LAMBDA_FUNCTION_VERSION });

export async function handler(event: ApiEvent): Promise<ApiResult> {
  return app(event);
}

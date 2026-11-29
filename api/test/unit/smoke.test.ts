import { describe, expect, it } from 'vitest';
import { inject } from 'vitest';

// Proves the runner, the `api` project and the DynamoDB Local global setup work
// before the first layer is implemented.
describe('test runner', () => {
  it('runs the api project in Node', () => {
    expect(typeof process.versions.node).toBe('string');
    expect(Number(process.versions.node.split('.')[0])).toBeGreaterThanOrEqual(22);
  });

  it('receives the DynamoDB Local endpoint from the global setup', () => {
    expect(inject('dynamoEndpoint')).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  });
});

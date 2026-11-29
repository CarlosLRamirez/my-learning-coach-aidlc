// Vitest global setup for the `api` project: starts DynamoDB Local (bundled by the
// `dynamo-db-local` package, needs Java 17+) on a free port and creates the base table
// with the production key schema (PK/SK strings, TTL on `expiresAt`).
// Integration tests create their own uniquely named tables with `createTestTable`.
import { createServer } from 'node:net';
import type { ChildProcess } from 'node:child_process';
import dynamoDbLocal from 'dynamo-db-local';
import type { TestProject } from 'vitest/node';
import { createTable, waitForDynamo } from './table';

declare module 'vitest' {
  export interface ProvidedContext {
    dynamoEndpoint: string;
  }
}

const BASE_TABLE = 'mlc-data-test';

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        server.close();
        reject(new Error('Could not obtain a free TCP port for DynamoDB Local'));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

function stopProcess(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    const forceKill = setTimeout(() => child.kill('SIGKILL'), 5000);
    child.once('exit', () => {
      clearTimeout(forceKill);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const port = await findFreePort();
  const child = dynamoDbLocal.spawn({ port, sharedDb: true, stdio: 'ignore' });

  const spawnFailure = new Promise<never>((_, reject) => {
    child.once('error', (error) =>
      reject(
        new Error(`DynamoDB Local could not start (is Java 17+ installed?): ${error.message}`),
      ),
    );
    child.once('exit', (code) =>
      reject(new Error(`DynamoDB Local exited early with code ${code}`)),
    );
  });

  const endpoint = `http://127.0.0.1:${port}`;
  try {
    await Promise.race([waitForDynamo(endpoint), spawnFailure]);
    await createTable(endpoint, BASE_TABLE);
  } catch (error) {
    await stopProcess(child);
    throw error;
  }
  spawnFailure.catch(() => undefined);

  project.provide('dynamoEndpoint', endpoint);

  return async () => {
    child.removeAllListeners('exit');
    await stopProcess(child);
  };
}

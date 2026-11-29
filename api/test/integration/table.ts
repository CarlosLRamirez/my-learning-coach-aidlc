// Helpers for integration tests: each test file works on its own table
// `mlc-data-test-<uuid>`, created in beforeAll and deleted in afterAll.
import { randomUUID } from 'node:crypto';
import {
  CreateTableCommand,
  DeleteTableCommand,
  DynamoDBClient,
  ListTablesCommand,
  UpdateTimeToLiveCommand,
} from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

// DynamoDB Local 3.x only accepts letters and digits in the access key id.
const LOCAL_CREDENTIALS = { accessKeyId: 'localtest', secretAccessKey: 'localtest' };

export function createRawClient(endpoint: string): DynamoDBClient {
  return new DynamoDBClient({ endpoint, region: 'us-east-1', credentials: LOCAL_CREDENTIALS });
}

export function createDocClientFor(endpoint: string): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(createRawClient(endpoint), {
    marshallOptions: { removeUndefinedValues: true },
  });
}

export async function waitForDynamo(endpoint: string, timeoutMs = 45000): Promise<void> {
  const client = createRawClient(endpoint);
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      await client.send(new ListTablesCommand({}));
      client.destroy();
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  client.destroy();
  throw new Error(`DynamoDB Local did not become ready at ${endpoint}: ${String(lastError)}`);
}

export async function createTable(endpoint: string, tableName: string): Promise<void> {
  const client = createRawClient(endpoint);
  try {
    await client.send(
      new CreateTableCommand({
        TableName: tableName,
        BillingMode: 'PAY_PER_REQUEST',
        AttributeDefinitions: [
          { AttributeName: 'PK', AttributeType: 'S' },
          { AttributeName: 'SK', AttributeType: 'S' },
        ],
        KeySchema: [
          { AttributeName: 'PK', KeyType: 'HASH' },
          { AttributeName: 'SK', KeyType: 'RANGE' },
        ],
      }),
    );
    await client.send(
      new UpdateTimeToLiveCommand({
        TableName: tableName,
        TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
      }),
    );
  } finally {
    client.destroy();
  }
}

export async function createTestTable(endpoint: string): Promise<string> {
  const tableName = `mlc-data-test-${randomUUID()}`;
  await createTable(endpoint, tableName);
  return tableName;
}

export async function deleteTestTable(endpoint: string, tableName: string): Promise<void> {
  const client = createRawClient(endpoint);
  try {
    await client.send(new DeleteTableCommand({ TableName: tableName }));
  } finally {
    client.destroy();
  }
}

# Single DynamoDB table (scalability-design.md): PK/SK strings, on demand, point-in-time
# recovery (7 days in the Dev account), TTL on expiresAt for idempotency keys, deletion protection
# and AWS-managed encryption at rest. U1 has no secondary indexes.
resource "aws_dynamodb_table" "data" {
  name                        = var.table_name
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "PK"
  range_key                   = "SK"
  deletion_protection_enabled = true

  attribute {
    name = "PK"
    type = "S"
  }

  attribute {
    name = "SK"
    type = "S"
  }

  ttl {
    attribute_name = "expiresAt"
    enabled        = true
  }

  point_in_time_recovery {
    enabled                 = true
    recovery_period_in_days = 7
  }

  server_side_encryption {
    enabled = false # false = AWS owned key (managed by AWS, no KMS cost)
  }
}

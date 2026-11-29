# Cognito user pool for the single user (NFR1.1, NFR1.3-NFR1.5): no self sign-up, passwords of
# 12+ characters, SRP and refresh flows only, 15-minute access/id tokens, 30-day refresh token,
# token revocation on, and errors that never reveal whether a user exists.
resource "aws_cognito_user_pool" "main" {
  name           = "mlc-users"
  user_pool_tier = "LITE"

  admin_create_user_config {
    allow_admin_create_user_only = true
  }

  password_policy {
    minimum_length                   = 12
    require_lowercase                = true
    require_uppercase                = true
    require_numbers                  = true
    require_symbols                  = false
    temporary_password_validity_days = 1
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "admin_only"
      priority = 1
    }
  }

  deletion_protection = "ACTIVE"
}

resource "aws_cognito_user_pool_client" "web" {
  name         = "mlc-web"
  user_pool_id = aws_cognito_user_pool.main.id

  generate_secret                      = false
  explicit_auth_flows                  = ["ALLOW_USER_SRP_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
  prevent_user_existence_errors        = "ENABLED"
  enable_token_revocation              = true
  allowed_oauth_flows_user_pool_client = false

  access_token_validity  = 15
  id_token_validity      = 15
  refresh_token_validity = 30

  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }
}

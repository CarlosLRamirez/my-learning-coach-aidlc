# Budget only (monitoring-design.md, NFR3.1, NFR3.4). The Dev account has no CloudWatch alarms,
# SNS topic or log metric filter: failures are diagnosed by hand (infra/README.md).

# 5 USD a month: alert at 60 % forecasted (3 USD) and at 100 % actual (5 USD).
resource "aws_budgets_budget" "monthly" {
  name         = "mlc-monthly"
  budget_type  = "COST"
  limit_amount = "5"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 60
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.alert_email]
  }
}

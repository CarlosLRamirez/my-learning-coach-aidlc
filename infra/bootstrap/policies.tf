# IAM policy documents of the bootstrap (infrastructure-specification.md, NFR1.7).
# Scoping rules:
# - services that accept resource names are limited to the `mlc-` prefix (or `/mlc/*`);
# - CloudFront, ACM, Cognito and Budgets are limited by the Project tag on change and delete,
#   and the tag is required on create (aws:RequestTag);
# - Route 53 only on the app's hosted zone;
# - IAM only on roles and policies under the /mlc/ path, with the mandatory boundary.
# Read-only actions that cannot be scoped (List*/Describe*/Get* without resource-level
# permissions) are allowed on "*" and marked as such below.

locals {
  region      = var.region
  tag_request = { "aws:RequestTag/Project" = local.project_tag }
  tag_owned   = { "aws:ResourceTag/Project" = local.project_tag }

  # Route 53 permissions exist only with a custom domain.
  route53_statements = flatten([for zone in data.aws_route53_zone.app : [
    {
      Sid      = "Route53AppZone"
      Effect   = "Allow"
      Action   = ["route53:ChangeResourceRecordSets", "route53:ListResourceRecordSets", "route53:GetHostedZone", "route53:ListTagsForResource"]
      Resource = [zone.arn]
    },
    {
      Sid      = "Route53Changes"
      Effect   = "Allow"
      Action   = ["route53:GetChange"]
      Resource = ["arn:aws:route53:::change/*"]
    },
  ]])

  deploy_policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat([
      {
        Sid      = "S3ByPrefix"
        Effect   = "Allow"
        Action   = ["s3:*"]
        Resource = ["arn:aws:s3:::mlc-*", "arn:aws:s3:::mlc-*/*"]
      },
      {
        Sid      = "DynamoDbByPrefix"
        Effect   = "Allow"
        Action   = ["dynamodb:*"]
        Resource = ["arn:aws:dynamodb:${local.region}:${local.account_id}:table/mlc-*"]
      },
      {
        Sid    = "LambdaByPrefix"
        Effect = "Allow"
        Action = ["lambda:*"]
        Resource = [
          "arn:aws:lambda:${local.region}:${local.account_id}:function:mlc-*",
          "arn:aws:lambda:${local.region}:${local.account_id}:function:mlc-*:*",
        ]
      },
      {
        Sid      = "SnsByPrefix"
        Effect   = "Allow"
        Action   = ["sns:*"]
        Resource = ["arn:aws:sns:${local.region}:${local.account_id}:mlc-*"]
      },
      {
        Sid      = "CloudWatchAlarmsByPrefix"
        Effect   = "Allow"
        Action   = ["cloudwatch:*"]
        Resource = ["arn:aws:cloudwatch:${local.region}:${local.account_id}:alarm:mlc-*"]
      },
      {
        Sid    = "LogsByPrefix"
        Effect = "Allow"
        Action = ["logs:*"]
        Resource = [
          "arn:aws:logs:${local.region}:${local.account_id}:log-group:/aws/lambda/mlc-*",
          "arn:aws:logs:${local.region}:${local.account_id}:log-group:/aws/lambda/mlc-*:*",
          "arn:aws:logs:${local.region}:${local.account_id}:log-group:/aws/apigateway/mlc-*",
          "arn:aws:logs:${local.region}:${local.account_id}:log-group:/aws/apigateway/mlc-*:*",
        ]
      },
      {
        # Required to enable the access log of the HTTP API stage. These actions have no
        # resource-level permissions, so they are limited to the app's region.
        Sid       = "ApiGatewayAccessLogDelivery"
        Effect    = "Allow"
        Action    = ["logs:CreateLogDelivery", "logs:GetLogDelivery", "logs:UpdateLogDelivery", "logs:DeleteLogDelivery", "logs:ListLogDeliveries", "logs:PutResourcePolicy", "logs:DescribeResourcePolicies", "logs:DescribeLogGroups"]
        Resource  = ["*"]
        Condition = { StringEquals = { "aws:RequestedRegion" = local.region } }
      },
      {
        Sid      = "SsmReleaseParameters"
        Effect   = "Allow"
        Action   = ["ssm:GetParameter", "ssm:GetParameters", "ssm:PutParameter", "ssm:DeleteParameter", "ssm:AddTagsToResource", "ssm:RemoveTagsFromResource", "ssm:ListTagsForResource"]
        Resource = ["arn:aws:ssm:${local.region}:${local.account_id}:parameter/mlc/*"]
      },
      {
        # HTTP APIs have generated ids, not names: limited to this region and required tag on create.
        Sid       = "ApiGatewayCreateTagged"
        Effect    = "Allow"
        Action    = ["apigateway:POST"]
        Resource  = ["arn:aws:apigateway:${local.region}::/apis"]
        Condition = { StringEquals = local.tag_request }
      },
      {
        Sid      = "ApiGatewayManageOwned"
        Effect   = "Allow"
        Action   = ["apigateway:GET", "apigateway:POST", "apigateway:PATCH", "apigateway:PUT", "apigateway:DELETE", "apigateway:TagResource", "apigateway:UntagResource"]
        Resource = ["arn:aws:apigateway:${local.region}::/apis/*", "arn:aws:apigateway:${local.region}::/tags/*"]
      },
      {
        Sid      = "ApiGatewayList"
        Effect   = "Allow"
        Action   = ["apigateway:GET"]
        Resource = ["arn:aws:apigateway:${local.region}::/apis"]
      },
      {
        Sid       = "TaggedServicesCreate"
        Effect    = "Allow"
        Action    = ["cloudfront:CreateDistribution", "cloudfront:CreateDistributionWithTags", "cloudfront:TagResource", "acm:RequestCertificate", "acm:AddTagsToCertificate", "cognito-idp:CreateUserPool", "cognito-idp:TagResource", "budgets:ModifyBudget", "budgets:TagResource"]
        Resource  = ["*"]
        Condition = { StringEquals = local.tag_request }
      },
      {
        Sid       = "TaggedServicesManage"
        Effect    = "Allow"
        Action    = ["cloudfront:UpdateDistribution", "cloudfront:DeleteDistribution", "cloudfront:CreateInvalidation", "cloudfront:GetDistribution", "cloudfront:GetDistributionConfig", "acm:DeleteCertificate", "acm:DescribeCertificate", "acm:ListTagsForCertificate", "acm:RemoveTagsFromCertificate", "cognito-idp:*", "budgets:ViewBudget", "budgets:ModifyBudget", "budgets:ListTagsForResource"]
        Resource  = ["*"]
        Condition = { StringEquals = local.tag_owned }
      },
      {
        # CloudFront functions, origin access controls and policies do not support tags.
        Sid    = "CloudFrontUntaggable"
        Effect = "Allow"
        Action = ["cloudfront:CreateFunction", "cloudfront:UpdateFunction", "cloudfront:PublishFunction", "cloudfront:DeleteFunction", "cloudfront:DescribeFunction", "cloudfront:GetFunction", "cloudfront:CreateOriginAccessControl", "cloudfront:UpdateOriginAccessControl", "cloudfront:DeleteOriginAccessControl", "cloudfront:GetOriginAccessControl", "cloudfront:CreateResponseHeadersPolicy", "cloudfront:UpdateResponseHeadersPolicy", "cloudfront:DeleteResponseHeadersPolicy", "cloudfront:GetResponseHeadersPolicy"]
        Resource = [
          "arn:aws:cloudfront::${local.account_id}:function/mlc-*",
          "arn:aws:cloudfront::${local.account_id}:origin-access-control/*",
          "arn:aws:cloudfront::${local.account_id}:response-headers-policy/*",
        ]
      },
      {
        Sid       = "IamRolesUnderMlcPathWithBoundary"
        Effect    = "Allow"
        Action    = ["iam:CreateRole", "iam:PutRolePolicy", "iam:AttachRolePolicy", "iam:PutRolePermissionsBoundary"]
        Resource  = ["arn:aws:iam::${local.account_id}:role/mlc/*"]
        Condition = { StringEquals = { "iam:PermissionsBoundary" = local.boundary_arn } }
      },
      {
        Sid      = "IamManageMlcRoles"
        Effect   = "Allow"
        Action   = ["iam:GetRole", "iam:GetRolePolicy", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:ListInstanceProfilesForRole", "iam:DeleteRole", "iam:DeleteRolePolicy", "iam:DetachRolePolicy", "iam:TagRole", "iam:UntagRole", "iam:UpdateRole", "iam:UpdateAssumeRolePolicy"]
        Resource = ["arn:aws:iam::${local.account_id}:role/mlc/*"]
      },
      {
        Sid       = "IamPassMlcRolesToLambda"
        Effect    = "Allow"
        Action    = ["iam:PassRole"]
        Resource  = ["arn:aws:iam::${local.account_id}:role/mlc/*"]
        Condition = { StringEquals = { "iam:PassedToService" = "lambda.amazonaws.com" } }
      },
      {
        Sid      = "IamReadMlcPolicies"
        Effect   = "Allow"
        Action   = ["iam:GetPolicy", "iam:GetPolicyVersion"]
        Resource = ["arn:aws:iam::${local.account_id}:policy/mlc/*"]
      },
      {
        # The deploy role can never change itself (permissions, trust, tags, session duration),
        # delete itself, or change the boundary.
        Sid      = "DenySelfModification"
        Effect   = "Deny"
        Action   = ["iam:UpdateAssumeRolePolicy", "iam:PutRolePolicy", "iam:DeleteRolePolicy", "iam:AttachRolePolicy", "iam:DetachRolePolicy", "iam:DeleteRolePermissionsBoundary", "iam:PutRolePermissionsBoundary", "iam:DeleteRole", "iam:UpdateRole", "iam:TagRole", "iam:UntagRole"]
        Resource = ["arn:aws:iam::${local.account_id}:role/mlc/${local.deploy_role}"]
      },
      {
        Sid      = "DenyBoundaryChanges"
        Effect   = "Deny"
        Action   = ["iam:CreatePolicyVersion", "iam:DeletePolicy", "iam:DeletePolicyVersion", "iam:SetDefaultPolicyVersion"]
        Resource = [local.boundary_arn]
      },
      {
        # Read-only actions without resource-level permissions.
        Sid      = "ReadOnlyUnscopable"
        Effect   = "Allow"
        Action   = ["cloudfront:ListDistributions", "cloudfront:ListFunctions", "cloudfront:ListOriginAccessControls", "cloudfront:ListResponseHeadersPolicies", "cloudfront:ListCachePolicies", "cloudfront:GetCachePolicy", "cloudfront:ListOriginRequestPolicies", "cloudfront:GetOriginRequestPolicy", "cloudfront:ListTagsForResource", "acm:ListCertificates", "cognito-idp:ListUserPools", "budgets:DescribeBudgets", "route53:ListHostedZones", "route53:ListHostedZonesByName", "sts:GetCallerIdentity", "ssm:DescribeParameters", "logs:DescribeLogGroups", "cloudwatch:DescribeAlarms"]
        Resource = ["*"]
      },
    ], local.route53_statements)
  })

  boundary_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "AppTablesOnly"
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:Query", "dynamodb:TransactWriteItems", "dynamodb:ConditionCheckItem"]
        Resource = ["arn:aws:dynamodb:${local.region}:${local.account_id}:table/mlc-*", "arn:aws:dynamodb:${local.region}:${local.account_id}:table/mlc-*/index/*"]
      },
      {
        Sid      = "OwnLogsOnly"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = ["arn:aws:logs:${local.region}:${local.account_id}:log-group:/aws/lambda/mlc-*:*"]
      },
      {
        # The Project tag can never be removed from a resource.
        Sid       = "DenyRemovingProjectTag"
        Effect    = "Deny"
        Action    = ["dynamodb:UntagResource", "lambda:UntagResource", "sns:UntagResource", "logs:UntagResource", "logs:UntagLogGroup", "cloudwatch:UntagResource", "cognito-idp:UntagResource", "cloudfront:UntagResource", "budgets:UntagResource", "iam:UntagRole", "iam:UntagPolicy", "s3:DeleteBucketTagging", "ssm:RemoveTagsFromResource", "acm:RemoveTagsFromCertificate"]
        Resource  = ["*"]
        Condition = { "ForAnyValue:StringEquals" = { "aws:TagKeys" = ["Project"] } }
      },
      {
        # Nothing taggable is created without the Project tag.
        Sid       = "DenyCreateWithoutProjectTag"
        Effect    = "Deny"
        Action    = ["dynamodb:CreateTable", "lambda:CreateFunction", "sns:CreateTopic", "s3:CreateBucket", "logs:CreateLogGroup", "iam:CreateRole", "cognito-idp:CreateUserPool", "acm:RequestCertificate", "cloudfront:CreateDistributionWithTags"]
        Resource  = ["*"]
        Condition = { Null = { "aws:RequestTag/Project" = "true" } }
      },
    ]
  })
}

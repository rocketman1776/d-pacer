#!/usr/bin/env bash
# Creates or updates the AWS pieces behind https://dpacer.app/api/garmin/*:
# a DynamoDB table, an IAM role, the Lambda function and its function URL.
# Safe to re-run. The CloudFront /api/* wiring was added by hand; see infra/README.md.
#
#   infra/garmin-api.sh            # create/update infra and deploy api/garmin
#   infra/garmin-api.sh code       # only redeploy the code
set -euo pipefail

REGION=us-east-1
TABLE=dpacer-garmin
ROLE=dpacer-garmin-api
RUNTIME=nodejs24.x
FUNCTION=dpacer-garmin-api
SECRET_ID=dpacer/garmin
SITE_ORIGIN=https://dpacer.app
CLERK_ISSUER=https://clerk.dpacer.app
REDIRECT_URI=https://dpacer.app/api/garmin/callback

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
export AWS_REGION=$REGION AWS_PAGER=""

package() {
  local zip
  zip="$(mktemp -d)/garmin-api.zip"
  (cd "${CODE_DIR:-$ROOT/api/garmin}" && zip -q -X "$zip" index.mjs)
  echo "$zip"
}

deploy_code() {
  local zip
  zip="$(package)"
  aws lambda update-function-code --function-name "$FUNCTION" --zip-file "fileb://$zip" --query LastUpdateStatus --output text
  aws lambda wait function-updated-v2 --function-name "$FUNCTION"
}

if [[ "${1:-}" == "code" ]]; then
  deploy_code
  exit 0
fi

# DynamoDB: one table; pk is state#…, user#… or garmin#…; ttl expires OAuth states.
if ! aws dynamodb describe-table --table-name "$TABLE" >/dev/null 2>&1; then
  aws dynamodb create-table --table-name "$TABLE" \
    --attribute-definitions AttributeName=pk,AttributeType=S \
    --key-schema AttributeName=pk,KeyType=HASH \
    --billing-mode PAY_PER_REQUEST >/dev/null
  aws dynamodb wait table-exists --table-name "$TABLE"
  aws dynamodb update-time-to-live --table-name "$TABLE" \
    --time-to-live-specification Enabled=true,AttributeName=ttl >/dev/null
  aws dynamodb update-continuous-backups --table-name "$TABLE" \
    --point-in-time-recovery-specification PointInTimeRecoveryEnabled=true >/dev/null
fi
TABLE_ARN="$(aws dynamodb describe-table --table-name "$TABLE" --query Table.TableArn --output text)"
SECRET_ARN="$(aws secretsmanager describe-secret --secret-id "$SECRET_ID" --query ARN --output text)"

# IAM role: logs, this table only, this secret only.
if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document '{
    "Version": "2012-10-17",
    "Statement": [{"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}]
  }' >/dev/null
  aws iam attach-role-policy --role-name "$ROLE" \
    --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  sleep 10 # let the new role propagate before Lambda uses it
fi
aws iam put-role-policy --role-name "$ROLE" --policy-name garmin-api --policy-document "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [
    {\"Effect\": \"Allow\", \"Action\": [\"dynamodb:GetItem\", \"dynamodb:PutItem\", \"dynamodb:DeleteItem\"], \"Resource\": \"$TABLE_ARN\"},
    {\"Effect\": \"Allow\", \"Action\": \"secretsmanager:GetSecretValue\", \"Resource\": \"$SECRET_ARN\"}
  ]
}"
ROLE_ARN="arn:aws:iam::$ACCOUNT:role/$ROLE"

# The origin-verify value is kept on the function; reuse it so CloudFront keeps matching.
ORIGIN_VERIFY="$(aws lambda get-function-configuration --function-name "$FUNCTION" \
  --query Environment.Variables.ORIGIN_VERIFY --output text 2>/dev/null || true)"
if [[ -z "$ORIGIN_VERIFY" || "$ORIGIN_VERIFY" == "None" ]]; then
  ORIGIN_VERIFY="$(openssl rand -hex 32)"
fi
ENV="Variables={TABLE_NAME=$TABLE,SECRET_ID=$SECRET_ID,ORIGIN_VERIFY=$ORIGIN_VERIFY,SITE_ORIGIN=$SITE_ORIGIN,CLERK_ISSUER=$CLERK_ISSUER,REDIRECT_URI=$REDIRECT_URI,REQUIRE_AZP=1}"

if ! aws lambda get-function --function-name "$FUNCTION" >/dev/null 2>&1; then
  ZIP="$(package)"
  aws lambda create-function --function-name "$FUNCTION" \
    --runtime "$RUNTIME" --architectures arm64 --handler index.handler \
    --role "$ROLE_ARN" --zip-file "fileb://$ZIP" \
    --timeout 15 --memory-size 256 --environment "$ENV" >/dev/null
  aws lambda wait function-active-v2 --function-name "$FUNCTION"
else
  aws lambda update-function-configuration --function-name "$FUNCTION" --environment "$ENV" \
    --runtime "$RUNTIME" --timeout 15 --memory-size 256 >/dev/null
  aws lambda wait function-updated-v2 --function-name "$FUNCTION"
  deploy_code
fi
aws logs put-retention-policy --log-group-name "/aws/lambda/$FUNCTION" --retention-in-days 30 2>/dev/null || true

# Function URL. It is public, but the function rejects anything without CloudFront's x-origin-verify header.
if ! aws lambda get-function-url-config --function-name "$FUNCTION" >/dev/null 2>&1; then
  aws lambda create-function-url-config --function-name "$FUNCTION" --auth-type NONE >/dev/null
  aws lambda add-permission --function-name "$FUNCTION" --statement-id url-public \
    --action lambda:InvokeFunctionUrl --principal "*" --function-url-auth-type NONE >/dev/null
  aws lambda add-permission --function-name "$FUNCTION" --statement-id url-invoke \
    --action lambda:InvokeFunction --principal "*" --invoked-via-function-url >/dev/null
fi
aws lambda get-function-url-config --function-name "$FUNCTION" --query FunctionUrl --output text

#!/usr/bin/env bash
# Deploy Enrichment System Stack to AWS
# This script deploys the complete system using AWS SAM
#
# Usage:
#   ./deploy-stack.sh              # Deploy prod (default)
#   ./deploy-stack.sh dev          # Deploy dev environment

set -euo pipefail

# =======================================
# Colors
# =======================================
CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
GRAY='\033[0;90m'
WHITE='\033[1;37m'
NC='\033[0m' # No Color

# =======================================
# Environment argument (prod or dev)
# =======================================
ENV="${1:-prod}"

if [[ "$ENV" != "prod" && "$ENV" != "dev" ]]; then
  echo -e "${RED}Invalid environment: $ENV. Must be 'prod' or 'dev'.${NC}"
  exit 1
fi

echo ""
echo -e "${CYAN}=======================================${NC}"
echo -e "${CYAN}  Enrichment System Deployment ($ENV)${NC}"
echo -e "${CYAN}=======================================${NC}"

# Derive project root from script location (set-up/ → ai-enrichement-aws/ → project root)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
INFRA_DIR="$PROJECT_ROOT/ai-enrichement-aws/infrastructure"

# Configuration
REGION="us-east-1"
STAGE="prod"
ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"

# Environment-specific naming
if [[ "$ENV" == "prod" ]]; then
  STACK_NAME="enrichment-system"
  SUFFIX=""
  SECRETS_PREFIX="enrichment"
  IAM_ROLE="enrichment-lambda-execution-role"
  LAMBDA_LAYER_VERSION=50
else
  STACK_NAME="enrichment-system-$ENV"
  SUFFIX="-$ENV"
  SECRETS_PREFIX="enrichment-$ENV"
  IAM_ROLE="enrichment-lambda-execution-role-$ENV"
  LAMBDA_LAYER_VERSION=50  # Update after creating the layer
fi

# SQS Queue configuration (both ARN and URL required)
SQS_QUEUE_ARN="arn:aws:sqs:${REGION}:${ACCOUNT_ID}:enrichment-queue${SUFFIX}"
SQS_QUEUE_URL="https://sqs.${REGION}.amazonaws.com/${ACCOUNT_ID}/enrichment-queue${SUFFIX}"

# HTTP API SQS Queue configuration
HTTP_API_SQS_QUEUE_ARN="arn:aws:sqs:${REGION}:${ACCOUNT_ID}:enrichment-http-api-tasks-queue${SUFFIX}"
HTTP_API_SQS_QUEUE_URL="https://sqs.${REGION}.amazonaws.com/${ACCOUNT_ID}/enrichment-http-api-tasks-queue${SUFFIX}"

# Integration SQS Queue configuration
INTEGRATION_SQS_QUEUE_ARN="arn:aws:sqs:${REGION}:${ACCOUNT_ID}:enrichment-integration-tasks-queue${SUFFIX}"
INTEGRATION_SQS_QUEUE_URL="https://sqs.${REGION}.amazonaws.com/${ACCOUNT_ID}/enrichment-integration-tasks-queue${SUFFIX}"

# Note: WebSocket API will be created by the template automatically

# =======================================
# Step 1: Check prerequisites
# =======================================
echo ""
echo -e "${YELLOW}[Step 1/5] Checking prerequisites...${NC}"

echo ""
echo -e "${GRAY}  Checking AWS configuration...${NC}"
AWS_USER="$(aws sts get-caller-identity --query 'Arn' --output text | awk -F'/' '{print $NF}')"
echo -e "${GREEN}  [OK] AWS Account: $ACCOUNT_ID${NC}"
echo -e "${GREEN}  [OK] AWS User: $AWS_USER${NC}"

echo ""
echo -e "${GRAY}  Checking SAM CLI...${NC}"
SAM_VERSION="$(sam --version 2>/dev/null || true)"
if [[ -z "$SAM_VERSION" ]]; then
  echo -e "${RED}  [ERROR] SAM CLI not found! Install it: https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html${NC}"
  exit 1
fi
echo -e "${GREEN}  [OK] $SAM_VERSION${NC}"

echo ""
echo -e "${GRAY}  Checking Lambda Layer...${NC}"
LAYER_ARN="arn:aws:lambda:${REGION}:${ACCOUNT_ID}:layer:enrichment-shared-code:${LAMBDA_LAYER_VERSION}"
if aws lambda get-layer-version-by-arn --arn "$LAYER_ARN" --region "$REGION" --query 'LayerArn' --output text >/dev/null 2>&1; then
  echo -e "${GREEN}  [OK] Layer exists: $LAYER_ARN${NC}"
else
  echo -e "${RED}  [ERROR] Layer not found! Run create-lambda-layer script first${NC}"
  exit 1
fi

echo ""
echo -e "${GRAY}  Checking IAM Role...${NC}"
IAM_ROLE_OUTPUT=$(aws iam get-role --role-name "$IAM_ROLE" --query 'Role.RoleName' --output text 2>&1 || true)
if echo "$IAM_ROLE_OUTPUT" | grep -q "$IAM_ROLE"; then
  echo -e "${GREEN}  [OK] IAM Role exists: $IAM_ROLE${NC}"
elif echo "$IAM_ROLE_OUTPUT" | grep -q "AccessDenied"; then
  echo -e "${YELLOW}  [WARN] Cannot verify IAM Role (AccessDenied) - proceeding anyway${NC}"
else
  echo -e "${RED}  [ERROR] IAM Role '$IAM_ROLE' not found! Create it first (see aws-backend-quickstart.md)${NC}"
  exit 1
fi

echo ""
echo -e "${GRAY}  Checking Secrets Manager...${NC}"
if aws secretsmanager describe-secret --secret-id "$SECRETS_PREFIX/api-keys" --region "$REGION" --query 'Name' --output text >/dev/null 2>&1; then
  echo -e "${GREEN}  [OK] API keys secret exists ($SECRETS_PREFIX/api-keys)${NC}"
else
  echo -e "${RED}  [ERROR] API keys secret not found for '$SECRETS_PREFIX'! Run setup first${NC}"
  exit 1
fi

if aws secretsmanager describe-secret --secret-id "$SECRETS_PREFIX/database" --region "$REGION" --query 'Name' --output text >/dev/null 2>&1; then
  echo -e "${GREEN}  [OK] Database secret exists ($SECRETS_PREFIX/database)${NC}"
else
  echo -e "${RED}  [ERROR] Database secret not found for '$SECRETS_PREFIX'! Run setup first${NC}"
  exit 1
fi

echo ""
echo -e "${GRAY}  Checking SQS Queues...${NC}"
ACTUAL_ARN="$(aws sqs get-queue-attributes --queue-url "$SQS_QUEUE_URL" --attribute-names QueueArn --region "$REGION" --query 'Attributes.QueueArn' --output text 2>/dev/null || true)"
if [[ -n "$ACTUAL_ARN" && "$ACTUAL_ARN" != "None" ]]; then
  if [[ "$ACTUAL_ARN" == "$SQS_QUEUE_ARN" ]]; then
    echo -e "${GREEN}  [OK] SQS Queue verified: enrichment-queue${NC}"
  else
    echo -e "${YELLOW}  [WARN] Queue ARN mismatch!${NC}"
    echo -e "${GRAY}    Expected: $SQS_QUEUE_ARN${NC}"
    echo -e "${GRAY}    Actual:   $ACTUAL_ARN${NC}"
  fi
else
  echo -e "${RED}  [ERROR] SQS Queue not found: enrichment-queue${NC}"
  exit 1
fi

HTTP_API_ACTUAL_ARN="$(aws sqs get-queue-attributes --queue-url "$HTTP_API_SQS_QUEUE_URL" --attribute-names QueueArn --region "$REGION" --query 'Attributes.QueueArn' --output text 2>/dev/null || true)"
if [[ -n "$HTTP_API_ACTUAL_ARN" && "$HTTP_API_ACTUAL_ARN" != "None" ]]; then
  echo -e "${GREEN}  [OK] SQS Queue verified: enrichment-http-api-tasks-queue${NC}"
else
  echo -e "${RED}  [ERROR] SQS Queue not found: enrichment-http-api-tasks-queue${NC}"
  exit 1
fi

INTEGRATION_ACTUAL_ARN="$(aws sqs get-queue-attributes --queue-url "$INTEGRATION_SQS_QUEUE_URL" --attribute-names QueueArn --region "$REGION" --query 'Attributes.QueueArn' --output text 2>/dev/null || true)"
if [[ -n "$INTEGRATION_ACTUAL_ARN" && "$INTEGRATION_ACTUAL_ARN" != "None" ]]; then
  if [[ "$INTEGRATION_ACTUAL_ARN" == "$INTEGRATION_SQS_QUEUE_ARN" ]]; then
    echo -e "${GREEN}  [OK] SQS Queue verified: enrichment-integration-tasks-queue${NC}"
  else
    echo -e "${YELLOW}  [WARN] Integration queue ARN mismatch!${NC}"
    echo -e "${GRAY}    Expected: $INTEGRATION_SQS_QUEUE_ARN${NC}"
    echo -e "${GRAY}    Actual:   $INTEGRATION_ACTUAL_ARN${NC}"
  fi
else
  echo -e "${RED}  [ERROR] Integration SQS Queue not found!${NC}"
  exit 1
fi

echo ""
echo -e "${GREEN}[OK] All prerequisites met!${NC}"

# =======================================
# Step 2: Validate template
# =======================================
echo ""
echo -e "${YELLOW}[Step 2/5] Validating CloudFormation template...${NC}"
cd "$INFRA_DIR"

if sam validate --template template.yaml --region "$REGION" >/dev/null 2>&1; then
  echo -e "${GREEN}  [OK] Template is valid${NC}"
else
  echo -e "${RED}  [ERROR] Template validation failed${NC}"
  exit 1
fi

# =======================================
# Step 3: Build
# =======================================
echo ""
echo -e "${YELLOW}[Step 3/5] Building Lambda functions...${NC}"
echo -e "${GRAY}  This may take several minutes...${NC}"

if sam build --use-container; then
  echo -e "${GREEN}  [OK] Build completed successfully${NC}"
else
  echo -e "${YELLOW}  Build with --use-container failed, trying without...${NC}"
  if sam build; then
    echo -e "${GREEN}  [OK] Build completed (without container)${NC}"
  else
    echo -e "${RED}  [ERROR] Build failed${NC}"
    exit 1
  fi
fi

# =======================================
# Step 4: Deploy
# =======================================
echo ""
echo -e "${YELLOW}[Step 4/5] Deploying to AWS...${NC}"
echo -e "${GRAY}  Stack:  $STACK_NAME${NC}"
echo -e "${GRAY}  Region: $REGION${NC}"
echo -e "${GRAY}  Stage:  $STAGE${NC}"

echo ""
echo -e "${GRAY}  Deployment parameters:${NC}"
echo -e "${GRAY}    Stage=$STAGE${NC}"
echo -e "${GRAY}    Environment=$ENV${NC}"
echo -e "${GRAY}    LambdaLayerVersion=$LAMBDA_LAYER_VERSION${NC}"
echo -e "${GRAY}    SQSQueueArn=$SQS_QUEUE_ARN${NC}"
echo -e "${GRAY}    SQSQueueUrl=$SQS_QUEUE_URL${NC}"
echo -e "${GRAY}    HttpApiSQSQueueArn=$HTTP_API_SQS_QUEUE_ARN${NC}"
echo -e "${GRAY}    HttpApiSQSQueueUrl=$HTTP_API_SQS_QUEUE_URL${NC}"
echo -e "${GRAY}    IntegrationSQSQueueArn=$INTEGRATION_SQS_QUEUE_ARN${NC}"
echo -e "${GRAY}    IntegrationSQSQueueUrl=$INTEGRATION_SQS_QUEUE_URL${NC}"

echo ""
echo -e "${CYAN}  Starting deployment (this will take 5-10 minutes)...${NC}"

if sam deploy \
  --stack-name "$STACK_NAME" \
  --region "$REGION" \
  --parameter-overrides \
    "Stage=$STAGE" \
    "Environment=$ENV" \
    "LambdaLayerVersion=$LAMBDA_LAYER_VERSION" \
    "SQSQueueArn=$SQS_QUEUE_ARN" \
    "SQSQueueUrl=$SQS_QUEUE_URL" \
    "HttpApiSQSQueueArn=$HTTP_API_SQS_QUEUE_ARN" \
    "HttpApiSQSQueueUrl=$HTTP_API_SQS_QUEUE_URL" \
    "IntegrationSQSQueueArn=$INTEGRATION_SQS_QUEUE_ARN" \
    "IntegrationSQSQueueUrl=$INTEGRATION_SQS_QUEUE_URL" \
  --capabilities CAPABILITY_IAM CAPABILITY_NAMED_IAM \
  --resolve-s3 \
  --no-fail-on-empty-changeset \
  --no-confirm-changeset; then
  echo ""
  echo -e "${GREEN}  [SUCCESS] Deployment completed!${NC}"
else
  echo -e "${RED}  [ERROR] Deployment failed${NC}"
  exit 1
fi

# =======================================
# Step 5: Get outputs and verify
# =======================================
echo ""
echo -e "${YELLOW}[Step 5/5] Verifying deployment...${NC}"

echo ""
echo -e "${CYAN}=======================================${NC}"
echo -e "${CYAN}  Deployment Information${NC}"
echo -e "${CYAN}=======================================${NC}"

# Retrieve and display stack outputs
OUTPUTS_JSON="$(aws cloudformation describe-stacks \
  --stack-name "$STACK_NAME" \
  --region "$REGION" \
  --query 'Stacks[0].Outputs' \
  --output json 2>/dev/null || echo '[]')"

if [[ "$OUTPUTS_JSON" != "[]" && "$OUTPUTS_JSON" != "null" ]]; then
  # Display each output
  echo "$OUTPUTS_JSON" | python3 -c "
import sys, json
outputs = json.load(sys.stdin)
for o in outputs:
    print(f\"\n{o['OutputKey']}:\")
    print(f\"  {o['OutputValue']}\")
    if o.get('Description'):
        print(f\"  {o['Description']}\")
" 2>/dev/null || echo "$OUTPUTS_JSON"

  # Save outputs to file
  OUTPUTS_FILE="$PROJECT_ROOT/ai-enrichement-aws/set-up/deployment-outputs.json"
  echo "$OUTPUTS_JSON" > "$OUTPUTS_FILE"
  echo ""
  echo -e "${GREEN}[OK] Outputs saved to: set-up/deployment-outputs.json${NC}"
fi

# Verify Lambda functions
echo ""
echo -e "${GRAY}  Verifying Lambda functions...${NC}"

FUNCTIONS_JSON="$(aws lambda list-functions --region "$REGION" --query "Functions[?contains(FunctionName, '$STACK_NAME')].[FunctionName, Runtime, MemorySize, Timeout]" --output json 2>/dev/null || echo '[]')"

echo ""
echo -e "${WHITE}  Deployed Functions:${NC}"
echo "$FUNCTIONS_JSON" | python3 -c "
import sys, json
funcs = json.load(sys.stdin)
for f in funcs:
    print(f'    - {f[0]}')
    print(f'      Runtime: {f[1]}, Memory: {f[2]}MB, Timeout: {f[3]}s')
" 2>/dev/null || echo "$FUNCTIONS_JSON"

# Check first Worker Lambda for layer and SQS event source
WORKER_NAME="$(echo "$FUNCTIONS_JSON" | python3 -c "
import sys, json
funcs = json.load(sys.stdin)
for f in funcs:
    if 'Worker' in f[0]:
        print(f[0])
        break
" 2>/dev/null || true)"

if [[ -n "$WORKER_NAME" ]]; then
  echo ""
  echo -e "${WHITE}  Worker Lambda Configuration:${NC}"

  WORKER_DETAIL="$(aws lambda get-function --function-name "$WORKER_NAME" --region "$REGION" --query 'Configuration' --output json 2>/dev/null || echo '{}')"
  WORKER_MEMORY="$(echo "$WORKER_DETAIL" | python3 -c "import sys,json; print(json.load(sys.stdin).get('MemorySize','?'))" 2>/dev/null)"
  WORKER_TIMEOUT="$(echo "$WORKER_DETAIL" | python3 -c "import sys,json; print(json.load(sys.stdin).get('Timeout','?'))" 2>/dev/null)"
  echo -e "${GRAY}    Memory: ${WORKER_MEMORY} MB${NC}"
  echo -e "${GRAY}    Timeout: ${WORKER_TIMEOUT} seconds${NC}"

  LAYERS="$(echo "$WORKER_DETAIL" | python3 -c "
import sys, json
layers = json.load(sys.stdin).get('Layers', [])
for l in layers:
    print(l['Arn'])
" 2>/dev/null || true)"

  if [[ -n "$LAYERS" ]]; then
    echo -e "${GRAY}    Layers:${NC}"
    while IFS= read -r layer_arn; do
      echo -e "${GREEN}      - $layer_arn${NC}"
    done <<< "$LAYERS"
  else
    echo -e "${YELLOW}    [WARN] No layers attached to Worker Lambda!${NC}"
  fi

  # Check event source mapping
  ESM_JSON="$(aws lambda list-event-source-mappings --function-name "$WORKER_NAME" --region "$REGION" --output json 2>/dev/null || echo '{"EventSourceMappings":[]}')"
  ESM_COUNT="$(echo "$ESM_JSON" | python3 -c "import sys,json; print(len(json.load(sys.stdin).get('EventSourceMappings',[])))" 2>/dev/null)"

  if [[ "$ESM_COUNT" -gt 0 ]]; then
    echo ""
    echo -e "${WHITE}  SQS Event Source Mapping:${NC}"
    echo "$ESM_JSON" | python3 -c "
import sys, json
m = json.load(sys.stdin)['EventSourceMappings'][0]
state = m.get('State','Unknown')
color = '\033[0;32m' if state == 'Enabled' else '\033[0;31m'
nc = '\033[0m'
print(f'    State: {color}{state}{nc}')
print(f'    Batch Size: {m.get(\"BatchSize\",\"?\")}')
print(f'    Queue: {m.get(\"EventSourceArn\",\"\").split(\":\")[-1]}')
" 2>/dev/null
  else
    echo -e "${YELLOW}    [WARN] No SQS event source mapping found!${NC}"
  fi
fi

# =======================================
# Next steps
# =======================================
echo ""
echo -e "${CYAN}=======================================${NC}"
echo -e "${CYAN}  Next Steps${NC}"
echo -e "${CYAN}=======================================${NC}"

echo ""
echo -e "${WHITE}1. Monitor logs:${NC}"
echo -e "${GRAY}   sam logs --name WorkerFunction --stack-name $STACK_NAME --tail${NC}"

echo ""
echo -e "${WHITE}2. Check DynamoDB tables:${NC}"
if [[ "$ENV" == "prod" ]]; then
  JOBS_TABLE="enrichment_jobs"
else
  JOBS_TABLE="enrichment_jobs_$ENV"
fi
echo -e "${GRAY}   aws dynamodb scan --table-name $JOBS_TABLE --region $REGION --limit 5${NC}"

echo ""
echo -e "${WHITE}3. Monitor SQS queue:${NC}"
echo -e "${GRAY}   aws sqs get-queue-attributes --queue-url $SQS_QUEUE_URL --attribute-names All --region $REGION${NC}"

echo ""
echo -e "${GREEN}[SUCCESS] Deployment complete! 🚀${NC}"
echo -e "${CYAN}=======================================${NC}"


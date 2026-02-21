# AWS Backend — Quick Deploy

> Deploy the AI enrichment backend to your AWS account. Requires: **AWS CLI v2**, **SAM CLI**, **Python 3.11**, and optionally **Docker**.

Replace `YOUR_ACCOUNT_ID` with your actual AWS account ID throughout this guide.

---

## 1. IAM Role

```powershell
# Create role
aws iam create-role `
  --role-name enrichment-lambda-execution-role `
  --assume-role-policy-document '{
    "Version": "2012-10-17",
    "Statement": [{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]
  }' `
  --description "Execution role for enrichment Lambda functions"

# Attach managed policies
aws iam attach-role-policy --role-name enrichment-lambda-execution-role --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
aws iam attach-role-policy --role-name enrichment-lambda-execution-role --policy-arn arn:aws:iam::aws:policy/AWSXRayDaemonWriteAccess
```

Create a file `custom-policy.json` with the content below (replace `YOUR_ACCOUNT_ID`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["dynamodb:PutItem","dynamodb:GetItem","dynamodb:UpdateItem","dynamodb:DeleteItem","dynamodb:Query","dynamodb:Scan","dynamodb:BatchWriteItem"],
      "Resource": [
        "arn:aws:dynamodb:us-east-1:YOUR_ACCOUNT_ID:table/enrichment_jobs",
        "arn:aws:dynamodb:us-east-1:YOUR_ACCOUNT_ID:table/enrichment_jobs/index/*",
        "arn:aws:dynamodb:us-east-1:YOUR_ACCOUNT_ID:table/enrichment_tasks",
        "arn:aws:dynamodb:us-east-1:YOUR_ACCOUNT_ID:table/enrichment_tasks/index/*",
        "arn:aws:dynamodb:us-east-1:YOUR_ACCOUNT_ID:table/websocket_connections",
        "arn:aws:dynamodb:us-east-1:YOUR_ACCOUNT_ID:table/websocket_connections/index/*"
      ]
    },
    {
      "Effect": "Allow",
      "Action": ["sqs:SendMessage","sqs:ReceiveMessage","sqs:DeleteMessage","sqs:GetQueueAttributes"],
      "Resource": [
        "arn:aws:sqs:us-east-1:YOUR_ACCOUNT_ID:enrichment-queue",
        "arn:aws:sqs:us-east-1:YOUR_ACCOUNT_ID:enrichment-dlq",
        "arn:aws:sqs:us-east-1:YOUR_ACCOUNT_ID:enrichment-http-api-tasks-queue",
        "arn:aws:sqs:us-east-1:YOUR_ACCOUNT_ID:enrichment-http-api-tasks-dlq",
        "arn:aws:sqs:us-east-1:YOUR_ACCOUNT_ID:enrichment-integration-tasks-queue",
        "arn:aws:sqs:us-east-1:YOUR_ACCOUNT_ID:enrichment-integration-tasks-dlq"
      ]
    },
    {
      "Effect": "Allow",
      "Action": ["execute-api:ManageConnections","execute-api:Invoke"],
      "Resource": "arn:aws:execute-api:us-east-1:YOUR_ACCOUNT_ID:*/@connections/*"
    },
    {
      "Effect": "Allow",
      "Action": ["secretsmanager:GetSecretValue"],
      "Resource": [
        "arn:aws:secretsmanager:us-east-1:YOUR_ACCOUNT_ID:secret:enrichment/api-keys*",
        "arn:aws:secretsmanager:us-east-1:YOUR_ACCOUNT_ID:secret:enrichment/database*",
        "arn:aws:secretsmanager:us-east-1:YOUR_ACCOUNT_ID:secret:enrichment/encryption-key*"
      ]
    }
  ]
}
```

```powershell
aws iam put-role-policy --role-name enrichment-lambda-execution-role --policy-name EnrichmentLambdaCustomPolicy --policy-document file://custom-policy.json
```

---

## 2. DynamoDB Tables

Run each command **one by one** — wait for each table to finish creating before running the next. The TTL commands must run after their table is created.

```powershell
# enrichment_jobs
aws dynamodb create-table --table-name enrichment_jobs `
  --attribute-definitions AttributeName=jobId,AttributeType=S AttributeName=userId,AttributeType=S AttributeName=status,AttributeType=S AttributeName=createdAt,AttributeType=S `
  --key-schema AttributeName=jobId,KeyType=HASH `
  --billing-mode PAY_PER_REQUEST `
  --global-secondary-indexes '[
    {"IndexName":"userId-status-index","KeySchema":[{"AttributeName":"userId","KeyType":"HASH"},{"AttributeName":"status","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},
    {"IndexName":"userId-createdAt-index","KeySchema":[{"AttributeName":"userId","KeyType":"HASH"},{"AttributeName":"createdAt","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}
  ]' --region us-east-1

aws dynamodb update-time-to-live --table-name enrichment_jobs --time-to-live-specification Enabled=true,AttributeName=ttlExpiration --region us-east-1

# enrichment_tasks
aws dynamodb create-table --table-name enrichment_tasks `
  --attribute-definitions AttributeName=taskId,AttributeType=S AttributeName=jobId,AttributeType=S AttributeName=status,AttributeType=S AttributeName=createdAt,AttributeType=S `
  --key-schema AttributeName=taskId,KeyType=HASH AttributeName=jobId,KeyType=RANGE `
  --billing-mode PAY_PER_REQUEST `
  --global-secondary-indexes '[
    {"IndexName":"jobId-createdAt-index","KeySchema":[{"AttributeName":"jobId","KeyType":"HASH"},{"AttributeName":"createdAt","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},
    {"IndexName":"jobId-status-index","KeySchema":[{"AttributeName":"jobId","KeyType":"HASH"},{"AttributeName":"status","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}
  ]' --region us-east-1

aws dynamodb update-time-to-live --table-name enrichment_tasks --time-to-live-specification Enabled=true,AttributeName=ttlExpiration --region us-east-1

# websocket_connections
aws dynamodb create-table --table-name websocket_connections `
  --attribute-definitions AttributeName=connectionId,AttributeType=S AttributeName=userId,AttributeType=S AttributeName=jobId,AttributeType=S AttributeName=connectedAt,AttributeType=S `
  --key-schema AttributeName=connectionId,KeyType=HASH `
  --billing-mode PAY_PER_REQUEST `
  --global-secondary-indexes '[
    {"IndexName":"userId-index","KeySchema":[{"AttributeName":"userId","KeyType":"HASH"},{"AttributeName":"connectedAt","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},
    {"IndexName":"jobId-index","KeySchema":[{"AttributeName":"jobId","KeyType":"HASH"},{"AttributeName":"connectedAt","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}
  ]' --region us-east-1

aws dynamodb update-time-to-live --table-name websocket_connections --time-to-live-specification Enabled=true,AttributeName=ttl --region us-east-1
```

---

## 3. SQS Queues

Run each command **one by one**. DLQs must be created first since the main queues reference them in their redrive policies.

```powershell
$ACCOUNT_ID = (aws sts get-caller-identity --query Account --output text)

# DLQs
aws sqs create-queue --queue-name enrichment-dlq --attributes '{"MessageRetentionPeriod":"1209600","ReceiveMessageWaitTimeSeconds":"20"}' --region us-east-1
aws sqs create-queue --queue-name enrichment-http-api-tasks-dlq --attributes '{"MessageRetentionPeriod":"1209600"}' --region us-east-1
aws sqs create-queue --queue-name enrichment-integration-tasks-dlq --attributes '{"MessageRetentionPeriod":"345600"}' --region us-east-1

# Main queues (with redrive to DLQs)
aws sqs create-queue --queue-name enrichment-queue --attributes "{`"VisibilityTimeout`":`"360`",`"MaximumMessageSize`":`"1048576`",`"MessageRetentionPeriod`":`"345600`",`"ReceiveMessageWaitTimeSeconds`":`"20`",`"RedrivePolicy`":`\`"{\\`\`"deadLetterTargetArn\\`\`":\\`\`"arn:aws:sqs:us-east-1:${ACCOUNT_ID}:enrichment-dlq\\`\`",\\`\`"maxReceiveCount\\`\`":3}\`\"}" --region us-east-1

aws sqs create-queue --queue-name enrichment-http-api-tasks-queue --attributes "{`"VisibilityTimeout`":`"360`",`"MaximumMessageSize`":`"262144`",`"MessageRetentionPeriod`":`"345600`",`"RedrivePolicy`":`\`"{\\`\`"deadLetterTargetArn\\`\`":\\`\`"arn:aws:sqs:us-east-1:${ACCOUNT_ID}:enrichment-http-api-tasks-dlq\\`\`",\\`\`"maxReceiveCount\\`\`":3}\`\"}" --region us-east-1

aws sqs create-queue --queue-name enrichment-integration-tasks-queue --attributes "{`"VisibilityTimeout`":`"360`",`"MaximumMessageSize`":`"262144`",`"MessageRetentionPeriod`":`"345600`",`"RedrivePolicy`":`\`"{\\`\`"deadLetterTargetArn\\`\`":\\`\`"arn:aws:sqs:us-east-1:${ACCOUNT_ID}:enrichment-integration-tasks-dlq\\`\`",\\`\`"maxReceiveCount\\`\`":3}\`\"}" --region us-east-1
```

---

## 4. Secrets Manager

Run each command **one by one**. Fill in your actual values.

> **Important:** Do NOT include `?sslmode=require` or `?channel_binding=require` in the Neon URLs — asyncpg handles SSL automatically and these query params cause errors with SQLAlchemy's asyncpg dialect.

```powershell
# Database + OAuth credentials (required)
aws secretsmanager create-secret --name enrichment/database --region us-east-1 `
  --secret-string '{
    "NEON_DATABASE_URL":"postgresql://user:password@main-db-host/dbname",
    "NEON_LISTS_DATABASE_URL":"postgresql://user:password@lists-db-host/dbname",
    "GOOGLE_CLIENT_ID":"your-google-client-id.apps.googleusercontent.com",
    "GOOGLE_CLIENT_SECRET":"your-google-client-secret",
    "HUBSPOT_CLIENT_ID":"your-hubspot-client-id",
    "HUBSPOT_CLIENT_SECRET":"your-hubspot-client-secret",
    "SLACK_CLIENT_ID":"your-slack-client-id",
    "SLACK_CLIENT_SECRET":"your-slack-client-secret"
  }'
# NEON_DATABASE_URL       = Main DB (auth: user, session tables)
# NEON_LISTS_DATABASE_URL = Lists DB (lists, list_rows, user_api_keys, connections tables)
# OAuth credentials       = For token refresh in Lambda workers

# API keys (at minimum: GEMINI_API_KEY or OPENAI_API_KEY + EXA_API_KEY)
aws secretsmanager create-secret --name enrichment/api-keys --region us-east-1 `
  --secret-string '{
    "EXA_API_KEY":"your-key",
    "GEMINI_API_KEY":"your-key",
    "OPENAI_API_KEY":"your-key",
    "GOOGLE_API_KEY":"your-key",
    "GOOGLE_AI_API_KEY":"your-key",
    "TAVILY_API_KEY":"your-key",
    "AZURE_OPENAI_API_KEY":"",
    "AZURE_OPENAI_ENDPOINT":"",
    "AZURE_OPENAI_API_VERSION":"",
    "CRAWL4AI_BASE_URL":"",
    "CRAWL4AI_PROXY_URL":"",
    "CRAWL4AI_ALWAYS_PROXY_DOMAINS":""
  }'

# Encryption key (for user BYOK API keys - must match frontend)
# Generate: python -c "import secrets; print(secrets.token_hex(32))"
aws secretsmanager create-secret --name enrichment/encryption-key --region us-east-1 `
  --secret-string '{"ENCRYPTION_KEY":"your-64-hex-char-key"}'
```

---

## 5. Lambda Layer

```powershell
cd ai-enrichement-aws/set-up
.\create-lambda-layer.ps1
```

After it completes, update the layer version number in `infrastructure/template.yaml` → `WorkerFunction` → `Layers` (replace the `:48` suffix with your version, e.g. `:1`).

---

## 6. Update CORS Origins

In `infrastructure/template.yaml`, replace the CORS origins with your domain:

```yaml
AllowOrigins:
  - 'http://localhost:3000'
  - 'https://www.yourdomain.com'
  - 'https://yourdomain.com'
```

---

## 7. Deploy

```powershell
cd ai-enrichement-aws/set-up
.\deploy-stack.ps1
```

After deployment, note the **REST API URL** and **WebSocket URL** from the output. Set them in your frontend `.env`:

```env
NEXT_PUBLIC_AWS_ENRICHMENT_API_URL=https://your-api-id.execute-api.us-east-1.amazonaws.com/prod
NEXT_PUBLIC_AWS_WEBSOCKET_URL=wss://your-ws-api-id.execute-api.us-east-1.amazonaws.com/prod
```

---

## Verify

```powershell
# Health check
$API_URL = (aws cloudformation describe-stacks --stack-name enrichment-system --region us-east-1 --query "Stacks[0].Outputs[?OutputKey=='RestApiUrl'].OutputValue" --output text)
curl "$API_URL/api/health"
```

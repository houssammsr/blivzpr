# Deploy Enrichment System Stack to AWS
# This script deploys the complete system using AWS SAM
#
# Usage:
#   .\deploy-stack.ps1              # Deploy prod (default)
#   .\deploy-stack.ps1 -Env dev     # Deploy dev environment

param(
    [ValidateSet("prod", "dev")]
    [string]$Env = "prod"
)

Write-Host "`n=======================================" -ForegroundColor Cyan
Write-Host "  Enrichment System Deployment ($Env)" -ForegroundColor Cyan
Write-Host "=======================================" -ForegroundColor Cyan

# Derive project root from script location (set-up/ → ai-enrichement-aws/ → project root)
$PROJECT_ROOT = (Resolve-Path "$PSScriptRoot\..\..").Path
$INFRA_DIR = "$PROJECT_ROOT\ai-enrichement-aws\infrastructure"

# Configuration
$REGION = "us-east-1"
$STAGE = "prod"
$ACCOUNT_ID = (aws sts get-caller-identity --query Account --output text)

# Environment-specific naming
if ($Env -eq "prod") {
    $STACK_NAME = "enrichment-system"
    $SUFFIX = ""
    $SECRETS_PREFIX = "enrichment"
    $IAM_ROLE = "enrichment-lambda-execution-role"
    $LAMBDA_LAYER_VERSION = 50
} else {
    $STACK_NAME = "enrichment-system-$Env"
    $SUFFIX = "-$Env"
    $SECRETS_PREFIX = "enrichment-$Env"
    $IAM_ROLE = "enrichment-lambda-execution-role-$Env"
    $LAMBDA_LAYER_VERSION = 50  # Update after creating the layer
}

# SQS Queue configuration (both ARN and URL required)
$SQS_QUEUE_ARN = "arn:aws:sqs:${REGION}:${ACCOUNT_ID}:enrichment-queue${SUFFIX}"
$SQS_QUEUE_URL = "https://sqs.${REGION}.amazonaws.com/${ACCOUNT_ID}/enrichment-queue${SUFFIX}"

# HTTP API SQS Queue configuration
$HTTP_API_SQS_QUEUE_ARN = "arn:aws:sqs:${REGION}:${ACCOUNT_ID}:enrichment-http-api-tasks-queue${SUFFIX}"
$HTTP_API_SQS_QUEUE_URL = "https://sqs.${REGION}.amazonaws.com/${ACCOUNT_ID}/enrichment-http-api-tasks-queue${SUFFIX}"

# Integration SQS Queue configuration
$INTEGRATION_SQS_QUEUE_ARN = "arn:aws:sqs:${REGION}:${ACCOUNT_ID}:enrichment-integration-tasks-queue${SUFFIX}"
$INTEGRATION_SQS_QUEUE_URL = "https://sqs.${REGION}.amazonaws.com/${ACCOUNT_ID}/enrichment-integration-tasks-queue${SUFFIX}"

# Note: WebSocket API will be created by the template automatically

Write-Host "`n[Step 1/5] Checking prerequisites..." -ForegroundColor Yellow

# Verify prerequisites
Write-Host "`n  Checking AWS configuration..." -ForegroundColor Gray
$awsIdentity = aws sts get-caller-identity | ConvertFrom-Json
Write-Host "  [OK] AWS Account: $($awsIdentity.Account)" -ForegroundColor Green
Write-Host "  [OK] AWS User: $($awsIdentity.Arn.Split('/')[-1])" -ForegroundColor Green

Write-Host "`n  Checking SAM CLI..." -ForegroundColor Gray
$samVersion = sam --version
Write-Host "  [OK] $samVersion" -ForegroundColor Green

Write-Host "`n  Checking Lambda Layer..." -ForegroundColor Gray
try {
    $layerArn = "arn:aws:lambda:${REGION}:${ACCOUNT_ID}:layer:enrichment-shared-code:${LAMBDA_LAYER_VERSION}"
    $layer = aws lambda get-layer-version-by-arn `
        --arn $layerArn `
        --region $REGION | ConvertFrom-Json
    Write-Host "  [OK] Layer exists: $($layer.LayerArn)" -ForegroundColor Green
} catch {
    Write-Host "  [ERROR] Layer not found! Run create-lambda-layer.ps1 first" -ForegroundColor Red
    exit 1
}

Write-Host "`n  Checking IAM Role..." -ForegroundColor Gray
try {
    $role = aws iam get-role --role-name $IAM_ROLE | ConvertFrom-Json
    Write-Host "  [OK] IAM Role exists: $IAM_ROLE" -ForegroundColor Green
} catch {
    Write-Host "  [ERROR] IAM Role '$IAM_ROLE' not found! Run setup from commands.ps1 first" -ForegroundColor Red
    exit 1
}

Write-Host "`n  Checking Secrets Manager..." -ForegroundColor Gray
try {
    $apiKeys = aws secretsmanager get-secret-value --secret-id "$SECRETS_PREFIX/api-keys" --region $REGION | ConvertFrom-Json
    Write-Host "  [OK] API keys secret exists ($SECRETS_PREFIX/api-keys)" -ForegroundColor Green

    $dbCreds = aws secretsmanager get-secret-value --secret-id "$SECRETS_PREFIX/database" --region $REGION | ConvertFrom-Json
    Write-Host "  [OK] Database secret exists ($SECRETS_PREFIX/database)" -ForegroundColor Green
} catch {
    Write-Host "  [ERROR] Secrets not found for '$SECRETS_PREFIX'! Run setup first" -ForegroundColor Red
    exit 1
}

Write-Host "`n  Checking SQS Queue..." -ForegroundColor Gray
try {
    $queueAttrs = aws sqs get-queue-attributes `
        --queue-url $SQS_QUEUE_URL `
        --attribute-names QueueArn `
        --region $REGION | ConvertFrom-Json
    
    $actualArn = $queueAttrs.Attributes.QueueArn
    if ($actualArn -eq $SQS_QUEUE_ARN) {
        Write-Host "  [OK] SQS Queue verified: enrichment-queue" -ForegroundColor Green
    } else {
        Write-Host "  [WARN] Queue ARN mismatch!" -ForegroundColor Yellow
        Write-Host "    Expected: $SQS_QUEUE_ARN" -ForegroundColor Gray
        Write-Host "    Actual:   $actualArn" -ForegroundColor Gray
    }
} catch {
    Write-Host "  [ERROR] SQS Queue not found!" -ForegroundColor Red
    exit 1
}

Write-Host "`n  Checking Integration SQS Queue..." -ForegroundColor Gray
try {
    $integrationQueueAttrs = aws sqs get-queue-attributes `
        --queue-url $INTEGRATION_SQS_QUEUE_URL `
        --attribute-names QueueArn `
        --region $REGION | ConvertFrom-Json

    $integrationActualArn = $integrationQueueAttrs.Attributes.QueueArn
    if ($integrationActualArn -eq $INTEGRATION_SQS_QUEUE_ARN) {
        Write-Host "  [OK] SQS Queue verified: enrichment-integration-tasks-queue" -ForegroundColor Green
    } else {
        Write-Host "  [WARN] Integration queue ARN mismatch!" -ForegroundColor Yellow
        Write-Host "    Expected: $INTEGRATION_SQS_QUEUE_ARN" -ForegroundColor Gray
        Write-Host "    Actual:   $integrationActualArn" -ForegroundColor Gray
    }
} catch {
    Write-Host "  [ERROR] Integration SQS Queue not found!" -ForegroundColor Red
    exit 1
}

Write-Host "`n[OK] All prerequisites met!" -ForegroundColor Green

# Step 2: Validate template
Write-Host "`n[Step 2/5] Validating CloudFormation template..." -ForegroundColor Yellow
cd $INFRA_DIR

try {
    sam validate --template template.yaml --region $REGION
    Write-Host "  [OK] Template is valid" -ForegroundColor Green
} catch {
    Write-Host "  [ERROR] Template validation failed: $_" -ForegroundColor Red
    exit 1
}

# Step 3: Build
Write-Host "`n[Step 3/5] Building Lambda functions..." -ForegroundColor Yellow
Write-Host "  This may take several minutes..." -ForegroundColor Gray

try {
    sam build --use-container
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host "  [OK] Build completed successfully" -ForegroundColor Green
    } else {
        throw "Build failed with exit code $LASTEXITCODE"
    }
} catch {
    Write-Host "  [ERROR] Build failed: $_" -ForegroundColor Red
    Write-Host "  Trying without --use-container..." -ForegroundColor Yellow
    
    sam build
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host "  [OK] Build completed (without container)" -ForegroundColor Green
    } else {
        Write-Host "  [ERROR] Build failed" -ForegroundColor Red
        exit 1
    }
}

# Step 4: Deploy
Write-Host "`n[Step 4/5] Deploying to AWS..." -ForegroundColor Yellow
Write-Host "  Stack: $STACK_NAME" -ForegroundColor Gray
Write-Host "  Region: $REGION" -ForegroundColor Gray
Write-Host "  Stage: $STAGE" -ForegroundColor Gray

$deployParams = @(
    "Stage=$STAGE",
    "Environment=$Env",
    "LambdaLayerVersion=$LAMBDA_LAYER_VERSION",
    "SQSQueueArn=$SQS_QUEUE_ARN",
    "SQSQueueUrl=$SQS_QUEUE_URL",
    "HttpApiSQSQueueArn=$HTTP_API_SQS_QUEUE_ARN",
    "HttpApiSQSQueueUrl=$HTTP_API_SQS_QUEUE_URL",
    "IntegrationSQSQueueArn=$INTEGRATION_SQS_QUEUE_ARN",
    "IntegrationSQSQueueUrl=$INTEGRATION_SQS_QUEUE_URL"
)

Write-Host "`n  Deployment parameters:" -ForegroundColor Gray
foreach ($param in $deployParams) {
    Write-Host "    $param" -ForegroundColor DarkGray
}

Write-Host "`n  Starting deployment (this will take 5-10 minutes)..." -ForegroundColor Cyan

try {
    sam deploy `
        --stack-name $STACK_NAME `
        --region $REGION `
        --parameter-overrides $deployParams `
        --capabilities CAPABILITY_IAM CAPABILITY_NAMED_IAM `
        --resolve-s3 `
        --no-fail-on-empty-changeset `
        --no-confirm-changeset
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host "`n  [SUCCESS] Deployment completed!" -ForegroundColor Green
    } else {
        throw "Deployment failed with exit code $LASTEXITCODE"
    }
} catch {
    Write-Host "  [ERROR] Deployment failed: $_" -ForegroundColor Red
    exit 1
}

# Step 5: Get outputs and verify
Write-Host "`n[Step 5/5] Verifying deployment..." -ForegroundColor Yellow

try {
    $stack = aws cloudformation describe-stacks `
        --stack-name $STACK_NAME `
        --region $REGION | ConvertFrom-Json
    
    $outputs = $stack.Stacks[0].Outputs
    
    Write-Host "`n=======================================" -ForegroundColor Cyan
    Write-Host "  Deployment Information" -ForegroundColor Cyan
    Write-Host "=======================================" -ForegroundColor Cyan
    
    foreach ($output in $outputs) {
        Write-Host "`n$($output.OutputKey):" -ForegroundColor White
        Write-Host "  $($output.OutputValue)" -ForegroundColor Gray
        if ($output.Description) {
            Write-Host "  $($output.Description)" -ForegroundColor DarkGray
        }
    }
    
    # Save outputs to file
    $outputsFile = "$PROJECT_ROOT\ai-enrichement-aws\set-up\deployment-outputs.json"
    $outputs | ConvertTo-Json | Out-File -FilePath $outputsFile -Encoding utf8
    Write-Host "`n[OK] Outputs saved to: set-up\deployment-outputs.json" -ForegroundColor Green
    
    # Verify Lambda functions
    Write-Host "`n  Verifying Lambda functions..." -ForegroundColor Gray
    $functions = aws lambda list-functions --region $REGION | ConvertFrom-Json
    $stackFunctions = $functions.Functions | Where-Object { $_.FunctionName -match $STACK_NAME }
    
    Write-Host "`n  Deployed Functions:" -ForegroundColor White
    foreach ($func in $stackFunctions) {
        Write-Host "    - $($func.FunctionName)" -ForegroundColor Green
        Write-Host "      Runtime: $($func.Runtime), Memory: $($func.MemorySize)MB, Timeout: $($func.Timeout)s" -ForegroundColor DarkGray
    }
    
    # Check Worker Lambda layer
    $workerFunc = $stackFunctions | Where-Object { $_.FunctionName -match "Worker" } | Select-Object -First 1
    if ($workerFunc) {
        Write-Host "`n  Worker Lambda Configuration:" -ForegroundColor White
        Write-Host "    Memory: $($workerFunc.MemorySize) MB" -ForegroundColor Gray
        Write-Host "    Timeout: $($workerFunc.Timeout) seconds" -ForegroundColor Gray
        
        if ($workerFunc.Layers -and $workerFunc.Layers.Count -gt 0) {
            Write-Host "    Layers:" -ForegroundColor Gray
            foreach ($layer in $workerFunc.Layers) {
                Write-Host "      - $($layer.Arn)" -ForegroundColor Green
            }
        } else {
            Write-Host "    [WARN] No layers attached to Worker Lambda!" -ForegroundColor Yellow
        }
        
        # Check event source mapping
        $eventSources = aws lambda list-event-source-mappings `
            --function-name $workerFunc.FunctionName `
            --region $REGION | ConvertFrom-Json
        
        if ($eventSources.EventSourceMappings -and $eventSources.EventSourceMappings.Count -gt 0) {
            Write-Host "`n  SQS Event Source Mapping:" -ForegroundColor White
            $mapping = $eventSources.EventSourceMappings[0]
            Write-Host "    State: $($mapping.State)" -ForegroundColor $(if ($mapping.State -eq "Enabled") { "Green" } else { "Red" })
            Write-Host "    Batch Size: $($mapping.BatchSize)" -ForegroundColor Gray
            Write-Host "    Queue: $($mapping.EventSourceArn.Split(':')[-1])" -ForegroundColor Gray
        } else {
            Write-Host "    [WARN] No SQS event source mapping found!" -ForegroundColor Yellow
        }
    }
    
} catch {
    Write-Host "  [WARN] Could not retrieve stack outputs: $_" -ForegroundColor Yellow
}

# Next steps
Write-Host "`n=======================================" -ForegroundColor Cyan
Write-Host "  Next Steps" -ForegroundColor Cyan
Write-Host "=======================================" -ForegroundColor Cyan

Write-Host "`n1. Test the deployment:" -ForegroundColor White
Write-Host "   cd ..\set-up" -ForegroundColor Gray
Write-Host "   .\test-deployment.ps1" -ForegroundColor Gray

Write-Host "`n2. Monitor logs:" -ForegroundColor White
Write-Host "   sam logs --name WorkerFunction --stack-name $STACK_NAME --tail" -ForegroundColor Gray

Write-Host "`n3. Check DynamoDB tables:" -ForegroundColor White
$jobsTable = if ($Env -eq "prod") { "enrichment_jobs" } else { "enrichment_jobs_$Env" }
Write-Host "   aws dynamodb scan --table-name $jobsTable --region $REGION --limit 5" -ForegroundColor Gray

Write-Host "`n4. Monitor SQS queue:" -ForegroundColor White
Write-Host "   aws sqs get-queue-attributes --queue-url $SQS_QUEUE_URL --attribute-names All --region $REGION" -ForegroundColor Gray

Write-Host "`n[SUCCESS] Deployment complete! 🚀" -ForegroundColor Green
Write-Host "=======================================" -ForegroundColor Cyan


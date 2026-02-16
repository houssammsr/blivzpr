# Lambda Layer Creation Script for Worker Lambda
# This script creates a Lambda Layer with shared Raven/AI Text code and dependencies

Write-Host "Starting Lambda Layer creation..." -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan

# Configuration
# Derive project root from script location (set-up/ → ai-enrichement-aws/ → project root)
$PROJECT_ROOT = (Resolve-Path "$PSScriptRoot\..\..").Path
$LAYER_NAME = "enrichment-shared-code"
$LAYER_DIR = "$env:TEMP\lambda-layer-build"
$PYTHON_DIR = "$LAYER_DIR\python"

# Step 1: Clean up any existing layer directory
Write-Host "`n[Step 1/6] Cleaning up previous builds..." -ForegroundColor Yellow
if (Test-Path $LAYER_DIR) {
    Remove-Item -Path $LAYER_DIR -Recurse -Force
    Write-Host "  [OK] Removed existing build directory" -ForegroundColor Green
}

# Create layer structure
New-Item -ItemType Directory -Path $PYTHON_DIR -Force | Out-Null
Write-Host "  [OK] Created layer directory: $LAYER_DIR" -ForegroundColor Green

# Step 2: Copy shared backend code
Write-Host "`n[Step 2/6] Copying shared backend code..." -ForegroundColor Yellow

$BACKEND_SRC = "$PROJECT_ROOT\ai-enrichement-aws\lambda-layer"
$BACKEND_DEST = "$PYTHON_DIR\backend"

# Create backend directory
New-Item -ItemType Directory -Path $BACKEND_DEST -Force | Out-Null

# Copy backend files (only what's actually used)
$backendFiles = @(
    "raven_graph.py",
    "falcon_graph.py",
    "falcon_graph_v2.py",
    "ai_text_graph.py",
    "scrape_answer_graph.py",
    "eagle_graph.py",
    "hawk_graph.py",
    "crawl4ai_tool.py",
    "brave_search_tool.py"
    # Note: graph.py not included - not used by pydantic-ai implementations
    # Note: __init__.py created automatically below
)

foreach ($file in $backendFiles) {
    $sourcePath = "$BACKEND_SRC\$file"
    if (Test-Path $sourcePath) {
        Copy-Item -Path $sourcePath -Destination $BACKEND_DEST
        Write-Host "  [OK] Copied $file" -ForegroundColor Green
    } else {
        Write-Host "  [WARN] $file not found at $sourcePath" -ForegroundColor Red
    }
}

# Copy Lambda-specific config.py (designed for Secrets Manager)
$configSource = "$PROJECT_ROOT\ai-enrichement-aws\lambda-layer-config\config.py"
if (Test-Path $configSource) {
    Copy-Item -Path $configSource -Destination "$PYTHON_DIR\config.py"
    Write-Host "  [OK] Copied Lambda-specific config.py (Secrets Manager compatible)" -ForegroundColor Green
} else {
    Write-Host "  [ERROR] Lambda config.py not found at $configSource" -ForegroundColor Red
    Write-Host "  Expected location: ai-enrichement-aws\lambda-layer-config\config.py" -ForegroundColor Red
    exit 1
}

# Create __init__.py files to make packages importable
New-Item -ItemType File -Path "$PYTHON_DIR\__init__.py" -Force | Out-Null
New-Item -ItemType File -Path "$BACKEND_DEST\__init__.py" -Force | Out-Null
Write-Host "  [OK] Created __init__.py files" -ForegroundColor Green

# Step 3: Install Python dependencies
Write-Host "`n[Step 3/6] Installing Python dependencies..." -ForegroundColor Yellow
Write-Host "  This may take several minutes..." -ForegroundColor Gray

# Create requirements file for layer
# Optimized - removed google-generativeai (pydantic-ai handles it natively)
$layerRequirements = @"
exa-py==1.15.6
tavily-python
openai==1.107.0
langgraph
langchain-core
langchain-openai
pydantic-ai
pydantic==2.10.6
aiohttp

# OpenTelemetry (required by pydantic-ai for context/tracing)
opentelemetry-api>=1.20.0
opentelemetry-sdk>=1.20.0
"@

$requirementsPath = "$LAYER_DIR\requirements.txt"
$layerRequirements | Out-File -FilePath $requirementsPath -Encoding utf8

# Install dependencies (for Linux Lambda environment)
Write-Host "  Installing to: $PYTHON_DIR" -ForegroundColor Gray
pip install -r $requirementsPath --target $PYTHON_DIR --upgrade --quiet `
    --platform manylinux2014_x86_64 --implementation cp --python-version 3.11 --only-binary=:all:

if ($LASTEXITCODE -eq 0) {
    Write-Host "  [OK] Dependencies installed successfully" -ForegroundColor Green
} else {
    Write-Host "  [ERROR] Failed installing dependencies" -ForegroundColor Red
    exit 1
}

Write-Host "  Removing unnecessary packages..." -ForegroundColor Gray
# Remove boto3 (already in Lambda runtime)
Remove-Item -Path "$PYTHON_DIR\boto3*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\botocore*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\s3transfer*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\jmespath*" -Recurse -Force -ErrorAction SilentlyContinue

# Remove Windows-specific packages (won't work in Lambda)
Remove-Item -Path "$PYTHON_DIR\pywin32*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\win32*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\pythonwin*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\isapi*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\adodbapi*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\*.chm" -Recurse -Force -ErrorAction SilentlyContinue

# Remove FastAPI/server packages (not needed in Lambda)
Remove-Item -Path "$PYTHON_DIR\uvicorn*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\starlette*" -Recurse -Force -ErrorAction SilentlyContinue

# Remove optional AI providers you don't use
Remove-Item -Path "$PYTHON_DIR\anthropic*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\cohere*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\groq*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\mistralai*" -Recurse -Force -ErrorAction SilentlyContinue

# Remove HuggingFace dependencies (if you don't use them)
Remove-Item -Path "$PYTHON_DIR\huggingface_hub*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\tokenizers*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\hf_xet*" -Recurse -Force -ErrorAction SilentlyContinue

# Remove LangSmith tracing dependencies (optional telemetry)
Remove-Item -Path "$PYTHON_DIR\fastavro*" -Recurse -Force -ErrorAction SilentlyContinue

# Remove Google API Client (heavy, 90MB+ - pydantic-ai doesn't need it)
Remove-Item -Path "$PYTHON_DIR\googleapiclient*" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$PYTHON_DIR\google_generativeai*" -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "  [OK] Removed unnecessary packages" -ForegroundColor Green

# Step 4: Clean up unnecessary files to reduce layer size
Write-Host "`n[Step 4/6] Cleaning up layer (reducing size)..." -ForegroundColor Yellow

foreach ($pattern in $dirsToRemove) {
    Get-ChildItem -Path $PYTHON_DIR -Directory -Recurse -Filter $pattern -ErrorAction SilentlyContinue | 
        Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
}

foreach ($pattern in $filesToRemove) {
    Get-ChildItem -Path $PYTHON_DIR -File -Recurse -Filter $pattern -ErrorAction SilentlyContinue | 
        Remove-Item -Force -ErrorAction SilentlyContinue
}

Write-Host "  [OK] Removed unnecessary files" -ForegroundColor Green

# Calculate layer size
$layerSize = (Get-ChildItem -Path $PYTHON_DIR -Recurse | Measure-Object -Property Length -Sum).Sum / 1MB
Write-Host "  Layer size: $([math]::Round($layerSize, 2)) MB" -ForegroundColor Cyan

if ($layerSize -gt 250) {
    Write-Host "  [WARNING] Layer size exceeds 250MB (AWS limit)" -ForegroundColor Yellow
}

# Step 5: Create ZIP file
Write-Host "`n[Step 5/6] Creating layer ZIP file..." -ForegroundColor Yellow

$zipPath = "$LAYER_DIR\layer.zip"

# AWS Lambda requires python/ directory at root level of ZIP
# We need to zip LAYER_DIR (which contains python/), NOT the contents of python/
Add-Type -Assembly System.IO.Compression.FileSystem

try {
    # Create ZIP with python/ directory at root
    # Note: CreateFromDirectory zips the CONTENTS of the directory
    # So we need to zip from parent directory to include python/ folder
    
    # Method: Create archive manually with proper structure
    $zip = [System.IO.Compression.ZipFile]::Open($zipPath, 'Create')
    
    # Get all files in python directory recursively
    $files = Get-ChildItem -Path $PYTHON_DIR -Recurse -File
    
    foreach ($file in $files) {
        # Get relative path from LAYER_DIR (this includes 'python/' prefix)
        $relativePath = $file.FullName.Substring($LAYER_DIR.Length + 1).Replace('\', '/')
        
        # Add file to ZIP with correct path (python/...)
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $relativePath, 'Optimal') | Out-Null
    }
    
    $zip.Dispose()
    Write-Host "  [OK] ZIP created with python/ at root" -ForegroundColor Green
    
} catch {
    Write-Host "  [ERROR] Failed to create ZIP: $_" -ForegroundColor Red
    exit 1
}

if (Test-Path $zipPath) {
    $zipSize = (Get-Item $zipPath).Length / 1MB
    Write-Host "  [OK] ZIP file size: $([math]::Round($zipSize, 2)) MB" -ForegroundColor Cyan
    
    # Verify ZIP structure contains python/ at root
    Write-Host "  Verifying ZIP structure..." -ForegroundColor Gray
    $zipRead = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
    $hasPythonDir = $zipRead.Entries | Where-Object { $_.FullName.StartsWith('python/') } | Select-Object -First 1
    $zipRead.Dispose()
    
    if ($hasPythonDir) {
        Write-Host "  [OK] Verified: python/ directory at root" -ForegroundColor Green
    } else {
        Write-Host "  [ERROR] python/ directory NOT at root!" -ForegroundColor Red
        Write-Host "  AWS Lambda will NOT be able to import packages!" -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "  [ERROR] Failed to create ZIP file" -ForegroundColor Red
    exit 1
}

# Step 6: Publish to AWS Lambda
Write-Host "`n[Step 6/6] Publishing layer to AWS Lambda..." -ForegroundColor Yellow

try {
    $layerVersion = aws lambda publish-layer-version `
        --layer-name $LAYER_NAME `
        --description "Shared code for Raven, Falcon research and AI Text generation" `
        --zip-file "fileb://$zipPath" `
        --compatible-runtimes python3.11 python3.12 `
        --region us-east-1 | ConvertFrom-Json

    Write-Host "`n[SUCCESS] Layer published successfully!" -ForegroundColor Green
    Write-Host "============================================" -ForegroundColor Cyan
    Write-Host "Layer Name:    $($layerVersion.LayerName)" -ForegroundColor White
    Write-Host "Layer ARN:     $($layerVersion.LayerArn)" -ForegroundColor White
    Write-Host "Version:       $($layerVersion.Version)" -ForegroundColor White
    Write-Host "Size:          $([math]::Round($layerVersion.Content.CodeSize / 1MB, 2)) MB" -ForegroundColor White
    Write-Host "============================================" -ForegroundColor Cyan

    # Save layer ARN to file for later use
    $layerArn = $layerVersion.LayerVersionArn
    $layerArn | Out-File -FilePath "$PROJECT_ROOT\ai-enrichement-aws\set-up\layer-arn.txt" -Encoding utf8
    Write-Host "`n[OK] Layer ARN saved to: set-up\layer-arn.txt" -ForegroundColor Green

    # Next steps
    Write-Host "`nNext Steps:" -ForegroundColor Cyan
    Write-Host "1. Add this layer to your Worker Lambda in template.yaml:" -ForegroundColor White
    Write-Host "   Layers:" -ForegroundColor Gray
    Write-Host "     - $layerArn" -ForegroundColor Gray
    Write-Host "`n2. Or update existing Lambda function:" -ForegroundColor White
    Write-Host "   aws lambda update-function-configuration \" -ForegroundColor Gray
    Write-Host "     --function-name WorkerFunction \" -ForegroundColor Gray
    Write-Host "     --layers $layerArn" -ForegroundColor Gray

} catch {
    Write-Host "`n[ERROR] Failed to publish layer to AWS" -ForegroundColor Red
    Write-Host "Error: $_" -ForegroundColor Red
    exit 1
}

# Cleanup option
Write-Host "`n[Optional] Cleanup build directory?" -ForegroundColor Yellow
$cleanup = Read-Host "Remove $LAYER_DIR? (y/n)"
if ($cleanup -eq 'y' -or $cleanup -eq 'Y') {
    Remove-Item -Path $LAYER_DIR -Recurse -Force
    Write-Host "[OK] Build directory cleaned up" -ForegroundColor Green
} else {
    Write-Host "Build directory kept at: $LAYER_DIR" -ForegroundColor Gray
}

Write-Host "`n[SUCCESS] Lambda Layer creation complete!" -ForegroundColor Green


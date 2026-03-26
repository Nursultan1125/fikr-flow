# TaskParser - Start Development Environment
# Run this script to start all services

Write-Host "=== TaskParser Dev Setup ===" -ForegroundColor Cyan

# Start Docker containers
Write-Host "`n[1/4] Starting Docker containers (PostgreSQL + Redis)..." -ForegroundColor Yellow
docker compose up -d
if ($LASTEXITCODE -ne 0) {
    Write-Host "  Docker not available. Make sure Docker Desktop is running." -ForegroundColor Red
    Write-Host "  Or start PostgreSQL/Redis manually." -ForegroundColor Red
}

# Wait for DB to be ready
Write-Host "[2/4] Waiting for database..." -ForegroundColor Yellow
Start-Sleep -Seconds 5

# Run migrations
Write-Host "[3/4] Running Django migrations..." -ForegroundColor Yellow
Set-Location backend
$env:DJANGO_SETTINGS_MODULE = "config.settings.development"
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py collectstatic --noinput 2>$null

# Create superuser if needed
Write-Host "`nDo you want to create a superuser? (y/n)" -ForegroundColor Cyan
$answer = Read-Host
if ($answer -eq 'y') {
    .\.venv\Scripts\python.exe manage.py createsuperuser
}

Set-Location ..

Write-Host "`n[4/4] Starting services..." -ForegroundColor Yellow
Write-Host "`nOpen 3 terminals and run:"
Write-Host "  Terminal 1 (Django): cd backend && .venv\Scripts\python.exe manage.py runserver" -ForegroundColor Green
Write-Host "  Terminal 2 (Celery): cd backend && .venv\Scripts\celery -A config worker -l info" -ForegroundColor Green
Write-Host "  Terminal 3 (React):  cd frontend && npm run dev" -ForegroundColor Green
Write-Host "`nURLs:"
Write-Host "  Frontend: http://localhost:5173"
Write-Host "  API:      http://localhost:8000/api/v1/"
Write-Host "  Admin:    http://localhost:8000/admin/"
Write-Host "  API Docs: http://localhost:8000/api/docs/"

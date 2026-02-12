# 🚗 Car Rental Management Platform - Docker Quick Start

## Prerequisites
- [Docker Desktop](https://www.docker.com/products/docker-desktop) installed and running

## 🚀 Deploy in 3 Steps

### Option 1: Automated Deployment (Windows)

```powershell
# Run the deployment script
.\docker-deploy.ps1
```

This script will:
- ✅ Check Docker installation
- ✅ Create necessary directories
- ✅ Build and start containers
- ✅ Open the application in your browser

### Option 2: Manual Deployment

```bash
# 1. Create data directory
mkdir data

# 2. Build and start containers
docker-compose up -d --build

# 3. View logs
docker-compose logs -f
```

## 🌐 Access Application

Open your browser: **http://localhost:5000**

### Default Login Credentials

| Role | Email | Password |
|------|-------|----------|
| Admin | admin@rentcar.com | admin123 |
| Manager | manager@rentcar.com | test123 |
| Workshop | workshop@rentcar.com | test123 |
| Accountant | accountant@rentcar.com | test123 |
| Agent | agent@rentcar.com | test123 |

**⚠️ Change passwords immediately!**

## 📋 Common Commands

```bash
# View logs
docker-compose logs -f

# Stop containers
docker-compose down

# Restart containers
docker-compose restart

# Rebuild after code changes
docker-compose up -d --build

# Access container shell
docker-compose exec car-rental-app sh

# View container status
docker-compose ps

# View resource usage
docker stats car-rental-manager
```

## 💾 Database Backup

The database is stored in `./data/rentcar.db`

```bash
# Backup
docker-compose down
cp data/rentcar.db data/rentcar-backup-$(date +%Y%m%d).db
docker-compose up -d

# Restore
docker-compose down
cp data/rentcar-backup-YYYYMMDD.db data/rentcar.db
docker-compose up -d
```

## 🔧 Troubleshooting

### Port 5000 already in use
Edit `docker-compose.yml` and change port mapping:
```yaml
ports:
  - "8080:5000"  # Use different port
```

### Container won't start
```bash
# Check logs
docker-compose logs car-rental-app

# Rebuild from scratch
docker-compose down
docker-compose build --no-cache
docker-compose up -d
```

### Database issues
```bash
# Reset database
docker-compose down
rm -rf data/rentcar.db
docker-compose up -d
```

## 📚 Documentation

- **Full deployment guide:** [DOCKER_DEPLOYMENT.md](DOCKER_DEPLOYMENT.md)
- **AI Agent instructions:** [.github/copilot-instructions.md](.github/copilot-instructions.md)

## 🎯 What's Included

- ✅ Multi-stage Docker build (optimized size)
- ✅ SQLite database with persistence
- ✅ Health checks
- ✅ Automatic restart on failure
- ✅ Volume mounting for data
- ✅ Production-ready configuration

## 🔐 Security Notes

1. Change default JWT_SECRET in `.env` file
2. Change all default passwords after first login
3. Use HTTPS in production (see DOCKER_DEPLOYMENT.md)
4. Set up regular database backups

## 📊 Container Details

- **Base Image:** node:20-alpine
- **Size:** ~200MB (optimized)
- **Port:** 5000
- **Database:** SQLite (persisted in ./data)
- **Health Check:** Every 30 seconds

---

**Need help?** Check [DOCKER_DEPLOYMENT.md](DOCKER_DEPLOYMENT.md) for detailed instructions.

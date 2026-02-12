# Docker Deployment Guide - Car Rental Management Platform

## Prerequisites

- Docker Desktop installed on your local machine
- Docker Compose (usually comes with Docker Desktop)
- At least 2GB free disk space

## Quick Start

### 1. Build and Run with Docker Compose (Recommended)

```bash
# Navigate to project directory
cd CarRentalManager

# Create data directory for database persistence
mkdir -p data

# Copy environment variables (optional)
cp .env.example .env
# Edit .env and set your JWT_SECRET

# Build and start the container
docker-compose up -d --build

# View logs
docker-compose logs -f

# Access the application
# Open browser: http://localhost:5000
```

### 2. Manual Docker Build (Alternative)

```bash
# Build the Docker image
docker build -t car-rental-manager:latest .

# Create data directory
mkdir -p data

# Run the container
docker run -d \
  --name car-rental-app \
  -p 5000:5000 \
  -v ${PWD}/data:/app/data \
  -e JWT_SECRET=your-secret-key \
  car-rental-manager:latest

# View logs
docker logs -f car-rental-app
```

## Default Login Credentials

After first startup, the database will be initialized with default users:

- **Admin**: `admin@rentcar.com` / `admin123`
- **Branch Manager**: `manager@rentcar.com` / `test123`
- **Workshop Technician**: `workshop@rentcar.com` / `test123`
- **Accountant**: `accountant@rentcar.com` / `test123`
- **Front-desk Agent**: `agent@rentcar.com` / `test123`

**⚠️ Important:** Change these passwords immediately in production!

## Container Management

### Start/Stop/Restart

```bash
# Start containers
docker-compose up -d

# Stop containers
docker-compose down

# Restart containers
docker-compose restart

# Stop and remove containers, networks, volumes
docker-compose down -v
```

### View Logs

```bash
# Follow logs
docker-compose logs -f

# View last 100 lines
docker-compose logs --tail=100

# Logs for specific service
docker-compose logs -f car-rental-app
```

### Execute Commands Inside Container

```bash
# Access container shell
docker-compose exec car-rental-app sh

# Run npm commands
docker-compose exec car-rental-app npm run check

# Check database
docker-compose exec car-rental-app ls -lh /app/data/
```

## Database Backup

The SQLite database is stored in `./data/rentcar.db`. To backup:

```bash
# Stop the container
docker-compose down

# Backup the database
cp data/rentcar.db data/rentcar.db.backup-$(date +%Y%m%d-%H%M%S)

# Start the container
docker-compose up -d
```

## Troubleshooting

### Container won't start

```bash
# Check container status
docker-compose ps

# View detailed logs
docker-compose logs car-rental-app

# Rebuild from scratch
docker-compose down
docker-compose build --no-cache
docker-compose up -d
```

### Port 5000 already in use

Edit `docker-compose.yml` and change the port mapping:

```yaml
ports:
  - "8080:5000"  # Map to different local port
```

### Database permission issues

```bash
# Fix permissions on data directory
chmod -R 755 data
```

### Reset everything

```bash
# Stop and remove containers, networks, and volumes
docker-compose down -v

# Remove database
rm -rf data/rentcar.db

# Rebuild and restart
docker-compose up -d --build
```

## Production Deployment Considerations

### 1. Environment Variables

Create a `.env` file with secure values:

```env
NODE_ENV=production
PORT=5000
JWT_SECRET=use-a-long-random-string-here-min-32-chars
```

### 2. Reverse Proxy Setup (Nginx)

For production, use Nginx as a reverse proxy:

```nginx
server {
    listen 80;
    server_name yourdomain.com;

    location / {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

### 3. SSL/TLS Certificate

Use Let's Encrypt with Certbot for HTTPS:

```bash
sudo certbot --nginx -d yourdomain.com
```

### 4. Automatic Backups

Add to crontab:

```bash
# Backup database daily at 2 AM
0 2 * * * cd /path/to/CarRentalManager && cp data/rentcar.db data/backups/rentcar-$(date +\%Y\%m\%d).db
```

### 5. Resource Limits

Add to `docker-compose.yml`:

```yaml
services:
  car-rental-app:
    deploy:
      resources:
        limits:
          cpus: '1.0'
          memory: 1G
        reservations:
          cpus: '0.5'
          memory: 512M
```

## Monitoring

### Check Container Health

```bash
# Health status
docker-compose ps

# Resource usage
docker stats car-rental-manager

# Inspect container
docker inspect car-rental-manager
```

### View Application Metrics

Access health check endpoint:

```bash
curl http://localhost:5000/login
```

## Updating the Application

```bash
# Pull latest code
git pull

# Rebuild and restart
docker-compose up -d --build

# Verify logs
docker-compose logs -f
```

## Clean Up

```bash
# Remove stopped containers
docker-compose down

# Remove images
docker rmi car-rental-manager:latest

# Remove all unused Docker resources
docker system prune -a
```

## Support

For issues or questions:
1. Check logs: `docker-compose logs -f`
2. Verify database exists: `ls -lh data/`
3. Check port availability: `netstat -an | grep 5000`
4. Review container status: `docker-compose ps`

# Car Rental Management Platform

## Overview
A complete backend + minimal frontend MVP for a Car Rental Management Platform built with Node.js, Express, SQLite (better-sqlite3), and EJS templating.

## Quick Start
The application runs automatically with the "Start application" workflow.
- **URL**: Access the admin panel at the webview
- **Login**: admin@rentcar.com / admin123

## Tech Stack
- **Backend**: Node.js + Express
- **Database**: SQLite (better-sqlite3)
- **Templating**: EJS
- **Authentication**: JWT with httpOnly cookies

## Project Structure
```
/src
  server.js          # Main server entry point
  db.js              # Database initialization
  /routes
    auth.js          # Authentication routes
    cars.js          # Car management API
    bookings.js      # Booking management API
    customers.js     # Customer management API
    damages.js       # Damage reporting API
  /middleware
    auth.js          # JWT authentication middleware
  /views
    login.ejs        # Login page
    dashboard.ejs    # Admin dashboard
    cars.ejs         # Car management
    customers.ejs    # Customer list
    bookings.ejs     # Booking list
    booking_detail.ejs # Booking details + damages
    /partials
      sidebar.ejs    # Navigation sidebar
  /public
    style.css        # Custom CSS styles
/server
  index.ts           # Integrated server entry point
```

## Database Schema
- **admins**: Admin users for login
- **customers**: Customer information (name, phone, email, license_number, country)
- **cars**: Vehicle inventory (brand, model, year, plate_number, category, daily_price, status)
- **bookings**: Rental bookings (customer_id, car_id, dates, locations, pricing, status)
- **damages**: Damage reports for bookings (type, description, amount, photo_url, status)

## API Endpoints

### Authentication
- `POST /api/login` - Get JWT token

### Customers (requires JWT)
- `POST /api/customers` - Create customer
- `GET /api/customers` - List all customers
- `GET /api/customers/:id` - Get customer by ID

### Cars (requires JWT)
- `POST /api/cars` - Add new car
- `GET /api/cars` - List all cars
- `GET /api/cars/:id` - Get car by ID
- `PUT /api/cars/:id` - Update car

### Bookings (requires JWT)
- `POST /api/bookings` - Create booking
- `GET /api/bookings` - List all bookings
- `GET /api/bookings/:id` - Get booking details with damages

### Damages (requires JWT)
- `POST /api/bookings/:id/damages` - Report damage

## Admin Panel Pages
- `/login` - Admin login
- `/dashboard` - Summary stats and recent bookings
- `/cars` - Manage vehicles
- `/customers` - View customers
- `/bookings` - Manage bookings
- `/booking/:id` - Booking details + damage reports

## Default Admin Credentials
- **Email**: admin@rentcar.com
- **Password**: admin123

## Running Manually
```bash
node src/server.js
```

## Features
- JWT-based authentication for API and admin panel
- Complete CRUD operations for cars, customers, and bookings
- Damage reporting system with status tracking
- Dashboard with revenue estimates and active booking counts
- Auto price calculation based on rental duration
- Car status management (available, rented, maintenance, damaged)

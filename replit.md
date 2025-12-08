# RentOS v2 - Car Rental Management Platform

## Overview
A complete backend + admin panel MVP for a Car Rental Management Platform built with Node.js, Express, SQLite (better-sqlite3), and EJS templating. Version 2 includes extended database schema, multi-branch support, maintenance tracking, fines management, rate tables, and digital contracts.

## Quick Start
The application runs automatically with the "Start application" workflow.
- **URL**: Access the admin panel at the webview
- **Login**: admin@rentcar.com / admin123

## Tech Stack
- **Backend**: Node.js + Express
- **Database**: SQLite (better-sqlite3) with foreign key enforcement
- **Templating**: EJS with TailwindCSS CDN
- **Styling**: TailwindCSS via CDN, Inter font family
- **Authentication**: JWT with httpOnly cookies

## Recent Changes (December 2024)
- **Phase 1A Complete**: Database schema upgrade with 30+ enterprise tables
- **Phase 1C Complete**: UI Foundation with TailwindCSS, grouped sidebar navigation, responsive design, toast notifications
- All views refactored to use consistent header/footer partial pattern
- Mobile-responsive sidebar with toggle button
- Toast notification system for success/error messages

## Project Structure
```
/server
  index.ts           # Main server entry point (consolidated V2 implementation)
/src
  /views
    login.ejs        # Login page with gradient styling
    dashboard.ejs    # Admin dashboard with stats
    cars.ejs         # Car/vehicle management
    car_form.ejs     # Add/edit vehicle form
    customers.ejs    # Customer list
    customer_form.ejs # Add/edit customer form
    bookings.ejs     # Booking list
    booking_form.ejs # Create booking form
    booking_detail.ejs # Booking details + damages + contract
    branches.ejs     # Branch management
    branch_form.ejs  # Add/edit branch form
    maintenance_list.ejs # Workshop/maintenance records
    maintenance_form.ejs # Add/edit maintenance
    fines_list.ejs   # Fines management
    fine_form.ejs    # Add/edit fine
    rates_list.ejs   # Rate tables with calculator
    rate_form.ejs    # Add/edit rate rule
    reports_overview.ejs # Analytics dashboard
    /partials
      header.ejs     # Shared page header with TailwindCSS, sidebar, layout
      footer.ejs     # Shared footer with toast notifications, mobile toggle
      sidebar.ejs    # Navigation sidebar with grouped menu items
  /public
    style.css        # Legacy CSS styles (being phased out for Tailwind)
```

## Database Schema (V2)
- **admins**: Admin users for login
- **branches**: Multi-branch support (name, code, city, address)
- **customers**: Customer information (full_name, phone, email, license_number, license_country, risk_score)
- **cars**: Vehicle inventory (brand, model, year, plate_number, category, daily_price, status, branch_id, insurance_expiry, registration_expiry)
- **bookings**: Rental bookings with extended fields (contract_html, is_non_revenue, non_revenue_reason, payment_status)
- **damages**: Damage reports for bookings
- **maintenance**: Maintenance records (car_id, type, status, scheduled_date, completed_date, cost, odometer, notes)
- **fines**: Traffic fines (customer_id, car_id, booking_id, fine_type, amount, status, authority_name)
- **rate_tables**: Dynamic pricing rules (car_category, season, sales_channel, min_days, daily_rate, discount_percent)
- **roles**: RBAC roles (prepared for Phase 1B)
- **permissions**: RBAC permissions (prepared for Phase 1B)
- **add_on_catalog**: Add-on services catalog
- **system_settings**: Application configuration

## V2 Features
- **Multi-branch Support**: Cars and bookings can be assigned to branches
- **Maintenance Tracking**: Schedule and track maintenance with status workflow (PLANNED → IN_WORKSHOP → COMPLETED)
- **Fines Management**: Record and track traffic fines by customer/car with payment status
- **Rate Tables**: Dynamic pricing based on category, season, channel, and duration
- **Digital Contracts**: Auto-generated HTML contracts for bookings
- **Reports & Analytics**: Revenue tracking, fleet utilization, top performers
- **Car Status Management**: AVAILABLE, BOOKED, WORKSHOP, ACCIDENT, IDLE

## UI Design
- **Color Scheme**: Blue/indigo primary, subtle grays for borders and text
- **Font**: Inter (Google Fonts)
- **Components**: TailwindCSS utility classes for all styling
- **Layout**: Fixed sidebar (256px) + scrollable content area
- **Responsive**: Mobile sidebar toggle with overlay
- **Cards**: White background, rounded-xl corners, subtle borders
- **Buttons**: Primary (blue-600), secondary (gray), danger (red)
- **Status Badges**: Color-coded rounded pills

## Sidebar Navigation Groups
1. **Fleet**: Dashboard, Vehicles, Branches
2. **Rentals**: Bookings, Customers
3. **Finance**: Rate Tables, Fines
4. **Operations**: Workshop (Maintenance)
5. **Settings**: Reports (more items in Phase 1B)

## API Endpoints

### Authentication
- `POST /api/login` - Get JWT token

### Branches (requires JWT)
- `POST /branches` - Create branch
- `GET /branches` - List branches
- `POST /branches/:id` - Update branch
- `POST /branches/:id/delete` - Delete branch

### Cars (requires JWT)
- `POST /cars` - Add new car
- `GET /cars` - List cars with filters
- `POST /cars/:id` - Update car
- `POST /cars/:id/delete` - Delete car

### Customers (requires JWT)
- `POST /customers` - Create customer
- `GET /customers` - List customers
- `POST /customers/:id` - Update customer
- `POST /customers/:id/delete` - Delete customer

### Bookings (requires JWT)
- `POST /bookings` - Create booking (generates contract)
- `GET /bookings` - List bookings with filters
- `GET /booking/:id` - View booking details
- `POST /booking/:id/status` - Update booking status
- `POST /booking/:id/regenerate-contract` - Regenerate contract
- `POST /booking/:id/damages` - Report damage

### Maintenance (requires JWT)
- `POST /maintenance` - Create record
- `GET /maintenance` - List with filters
- `POST /maintenance/:id` - Update record
- `POST /maintenance/:id/start-workshop` - Start workshop
- `POST /maintenance/:id/complete` - Complete maintenance
- `POST /maintenance/:id/delete` - Delete record

### Fines (requires JWT)
- `POST /fines` - Create fine
- `GET /fines` - List with filters
- `POST /fines/:id` - Update fine
- `POST /fines/:id/status` - Update status (PENDING/PAID/DISPUTED)
- `POST /fines/:id/delete` - Delete fine

### Rates (requires JWT)
- `POST /rates` - Create rate rule
- `GET /rates` - List rate rules
- `POST /rates/:id` - Update rate
- `POST /rates/:id/toggle` - Toggle active status
- `POST /rates/:id/delete` - Delete rate
- `GET /api/rates/calculate` - Calculate price

### Reports
- `GET /reports` - Analytics overview

## Default Admin Credentials
- **Email**: admin@rentcar.com
- **Password**: admin123

## Running
The workflow runs: `npm run dev`

## User Preferences
- EJS templating (NOT React)
- Professional admin tool aesthetic
- Inter font family
- Minimal, clean design
- TailwindCSS for styling

## Known Issues / TODOs
- TailwindCSS CDN produces production warning - migrate to PostCSS build before production
- Phase 1B (RBAC) pending
- Phase 1D (Table Components with pagination/sorting/filtering) pending

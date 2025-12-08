# RentOS v2 - Car Rental Management Platform

## Overview
A complete backend + admin panel MVP for a Car Rental Management Platform built with Node.js, Express, SQLite (better-sqlite3), and EJS templating. Version 2 includes extended database schema, multi-branch support, maintenance tracking, fines management, rate tables, digital contracts, and RBAC (Role-Based Access Control).

## Quick Start
The application runs automatically with the "Start application" workflow.
- **URL**: Access the admin panel at the webview
- **Login**: admin@rentcar.com / admin123

## Tech Stack
- **Backend**: Node.js + Express
- **Database**: SQLite (better-sqlite3) with foreign key enforcement
- **Templating**: EJS with TailwindCSS CDN
- **Styling**: TailwindCSS via CDN, Inter font family
- **Authentication**: JWT with httpOnly cookies + RBAC

## Recent Changes (December 2024)
- **Phase 1A Complete**: Database schema upgrade with 30+ enterprise tables
- **Phase 1B Complete**: RBAC System with users, roles, permissions, and audit logging
- **Phase 1C Complete**: UI Foundation with TailwindCSS, grouped sidebar navigation, responsive design, toast notifications
- **Phase 1D Complete**: Table Components with pagination, sorting, filtering, and global search
- **Phase 2A Complete**: Enhanced Fleet Management with detailed vehicle profiles, odometer tracking, insurance/registration warnings
- **Phase 2B Complete**: Maintenance & Workshop System with work orders, parts tracking, tasks, cost breakdown, workflow actions
- **Phase 2C Complete**: Damage & Inspection Module with pre/post rental inspections, damage recording, severity tracking, inspection workflow (IN_PROGRESS → COMPLETED)
- Database seed data added: sample branch, 5 vehicles, sample customer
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
    inspections_list.ejs # Inspections list with filters
    inspection_form.ejs  # Create inspection form
    inspection_detail.ejs # Inspection detail with damages
    maintenance_list.ejs # Workshop/maintenance records
    maintenance_form.ejs # Add/edit maintenance
    fines_list.ejs   # Fines management
    fine_form.ejs    # Add/edit fine
    rates_list.ejs   # Rate tables with calculator
    rate_form.ejs    # Add/edit rate rule
    reports_overview.ejs # Analytics dashboard
    users_list.ejs   # User management list
    user_form.ejs    # Add/edit user form
    roles_list.ejs   # Role management cards
    role_form.ejs    # Add/edit role with permissions
    role_detail.ejs  # Role detail view with users
    audit_log.ejs    # Audit trail view with filters
    error.ejs        # Error page for permission denied
    /partials
      header.ejs     # Shared page header with TailwindCSS, sidebar, layout
      footer.ejs     # Shared footer with toast notifications, mobile toggle
      sidebar.ejs    # Navigation sidebar with grouped menu items
      pagination.ejs # Reusable pagination component with page size selector
  /public
    style.css        # Legacy CSS styles (being phased out for Tailwind)
```

## Database Schema (V2)
- **admins**: Admin users (email, password, full_name, role_id, branch_id, is_active, last_login)
- **roles**: RBAC roles (name, description, permissions JSON, is_system flag)
- **audit_log**: Action tracking (user_id, action, entity_type, entity_id, old_values, new_values, ip_address)
- **branches**: Multi-branch support (name, code, city, address)
- **customers**: Customer information (full_name, phone, email, license_number, license_country, risk_score)
- **cars**: Vehicle inventory (brand, model, year, plate_number, category, daily_price, status, branch_id)
- **bookings**: Rental bookings with extended fields (contract_html, is_non_revenue, payment_status)
- **damages**: Damage reports for bookings
- **maintenance**: Maintenance records (car_id, type, status, scheduled_date, cost, notes)
- **fines**: Traffic fines (customer_id, car_id, booking_id, fine_type, amount, status)
- **rate_tables**: Dynamic pricing rules (car_category, season, sales_channel, min_days, daily_rate)
- **add_on_catalog**: Add-on services catalog
- **settings**: Application configuration

## RBAC System (Phase 1B)
### Default Roles (Seeded)
1. **Admin**: Full system access ('*' permission)
2. **Branch Manager**: Manage branch operations (fleet, rentals, customers, reports.branch)
3. **Workshop Technician**: Maintenance and inspections (fleet.view, maintenance, inspections)
4. **Accountant**: Financial operations (finance, reports.financial, fines)
5. **Front-desk Agent**: Customer service and bookings (bookings, customers, inspections)

### Permission Categories
- **fleet**: view, create, edit, delete vehicles
- **branches**: view, create, edit, delete branches
- **bookings**: view, create, edit, delete, status changes
- **customers**: view, create, edit, delete customers
- **maintenance**: view, create, edit, delete maintenance records
- **fines**: view, create, edit, delete fines
- **rates**: view, create, edit, delete rate rules
- **reports**: view, export reports
- **users**: view, create, edit, delete users
- **roles**: view, create, edit, delete roles
- **settings**: view, edit settings
- **audit**: view audit logs

### Middleware
- `authenticateToken`: Validates JWT and loads user with permissions
- `requirePermission(...perms)`: Checks if user has required permissions
- `requireAPIPermission(...perms)`: Same for API routes

## V2 Features
- **RBAC**: Role-based access control with granular permissions
- **User Management**: Create, edit, activate/deactivate admin users
- **Audit Logging**: Track all system actions with user, entity, and timestamp
- **Multi-branch Support**: Cars and bookings can be assigned to branches
- **Maintenance Tracking**: Schedule and track maintenance (PLANNED → IN_WORKSHOP → COMPLETED)
- **Fines Management**: Record and track traffic fines with payment status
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
1. **Dashboard**: Home overview
2. **Fleet**: Vehicles, Workshop, Branches
3. **Rentals**: Bookings, Customers
4. **Finance**: Rate Tables, Fines, Reports
5. **Admin**: Users, Roles, Audit Log

## API Endpoints

### Authentication
- `POST /api/login` - Get JWT token
- `GET /login` - Login page
- `POST /login` - Form login
- `GET /logout` - Clear session

### Users (requires users.* permissions)
- `GET /users` - List users
- `GET /users/new` - Add user form
- `POST /users` - Create user
- `GET /users/:id/edit` - Edit user form
- `POST /users/:id` - Update user
- `POST /users/:id/toggle` - Toggle active status

### Roles (requires roles.* permissions)
- `GET /roles` - List roles
- `GET /roles/new` - Create role form
- `POST /roles` - Create role
- `GET /roles/:id` - View role details
- `GET /roles/:id/edit` - Edit role form
- `POST /roles/:id` - Update role
- `POST /roles/:id/delete` - Delete role

### Audit (requires audit.view permission)
- `GET /audit` - View audit log with filters

### Branches (requires JWT)
- `GET /branches` - List branches
- `GET /branches/new` - Add branch form
- `POST /branches` - Create branch
- `POST /branches/:id` - Update branch
- `POST /branches/:id/delete` - Delete branch

### Cars (requires JWT)
- `GET /cars` - List cars with filters
- `GET /cars/new` - Add car form
- `POST /cars/add` - Add new car
- `POST /cars/:id/edit` - Update car
- `POST /cars/:id/delete` - Delete car

### Customers (requires JWT)
- `GET /customers` - List customers
- `POST /customers` - Create customer
- `POST /customers/:id` - Update customer
- `POST /customers/:id/delete` - Delete customer

### Bookings (requires JWT)
- `GET /bookings` - List bookings with filters
- `GET /bookings/new` - Create booking form
- `POST /bookings` - Create booking (generates contract)
- `GET /booking/:id` - View booking details
- `POST /booking/:id/status` - Update booking status
- `POST /booking/:id/regenerate-contract` - Regenerate contract
- `POST /booking/:id/damages` - Report damage

### Maintenance (requires JWT)
- `GET /maintenance` - List with filters
- `GET /maintenance/new` - Add maintenance form
- `POST /maintenance` - Create record
- `POST /maintenance/:id` - Update record
- `POST /maintenance/:id/start-workshop` - Start workshop
- `POST /maintenance/:id/complete` - Complete maintenance
- `POST /maintenance/:id/delete` - Delete record

### Fines (requires JWT)
- `GET /fines` - List with filters
- `GET /fines/new` - Add fine form
- `POST /fines` - Create fine
- `POST /fines/:id` - Update fine
- `POST /fines/:id/status` - Update status
- `POST /fines/:id/delete` - Delete fine

### Rates (requires JWT)
- `GET /rates` - List rate rules
- `GET /rates/new` - Add rate form
- `POST /rates` - Create rate rule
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

## Phase 1D - Table Components (Completed)

### Pagination System
- Reusable pagination partial (`src/views/partials/pagination.ejs`)
- Page size selector: 10, 25, 50, 100 items per page
- Navigation: First, Previous, numbered pages, Next, Last
- Shows "Showing X to Y of Z results" summary

### Sorting
- Clickable column headers with visual sort indicators (↑ ↓)
- Preserves other query params when sorting
- Valid sort columns defined per route to prevent SQL injection
- Default sort: created_at DESC for most routes

### Filtering
- Global search input on all list views
- Search across multiple columns (e.g., name, email, plate number)
- Filter dropdowns preserved in URL query params
- Clear button resets all filters

### Backend Implementation
All list routes support:
- `page`: Page number (default 1)
- `limit`: Page size (default 25, max 100)
- `sort`: Column to sort by
- `dir`: Sort direction (asc/desc)
- `search`: Global search query

Routes updated:
- `/cars` - Vehicles list with search, filters, pagination, sorting
- `/customers` - Customer list with search, pagination, sorting
- `/bookings` - Bookings list with search, filters, pagination, sorting
- `/maintenance` - Workshop list with search, filters, pagination, sorting
- `/fines` - Fines list with search, filters, pagination, sorting
- `/rates` - Rate tables with search, filters, pagination, sorting
- `/users` - Users list with search, filters, pagination, sorting
- `/audit` - Audit log with search, filters, pagination, sorting

## Known Issues / TODOs
- TailwindCSS CDN produces production warning - migrate to PostCSS build before production
- TypeScript LSP errors on req.admin (non-blocking, runtime works correctly)

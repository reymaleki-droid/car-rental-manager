# RentOS v2 - Car Rental Management Platform

## Overview
RentOS v2 is a comprehensive backend and admin panel MVP for a Car Rental Management Platform. Built with Node.js, Express, and SQLite, it aims to provide a robust solution for managing car rental operations. Key capabilities include multi-branch support, maintenance tracking, fines management, dynamic rate tables, digital contracts with e-signatures, and a granular Role-Based Access Control (RBAC) system. The platform is designed for a professional admin tool aesthetic, focusing on efficient management of fleet, rentals, customers, and financial aspects, with an ambition to serve as a complete solution for car rental businesses.

## User Preferences
- EJS templating (NOT React)
- Professional admin tool aesthetic
- Inter font family
- Minimal, clean design
- TailwindCSS for styling

## System Architecture
The system is built on a Node.js and Express backend utilizing SQLite (better-sqlite3) as its database with foreign key enforcement. EJS is used for server-side templating, complemented by TailwindCSS via CDN for styling. Authentication is handled using JWT with httpOnly cookies, integrated with a comprehensive RBAC system for authorization.

**UI/UX Decisions:**
- **Color Scheme**: Blue/indigo primary, subtle grays for borders and text.
- **Font**: Inter (Google Fonts).
- **Components**: Styled entirely with TailwindCSS utility classes.
- **Layout**: Features a fixed sidebar (256px) and a scrollable content area, with responsive design including a mobile sidebar toggle.
- **Navigation**: Grouped sidebar navigation for intuitive access to modules like Dashboard, Fleet, Rentals, Finance, and Admin.
- **Interactive Elements**: Includes reusable table components with pagination, sorting, filtering, and global search functionalities across all list views. Toast notifications provide user feedback.

**Technical Implementations & Feature Specifications:**
- **RBAC System**: Supports granular permissions and features default roles (Admin, Branch Manager, Workshop Technician, Accountant, Front-desk Agent). Permissions cover fleet, branches, bookings, customers, maintenance, fines, rates, reports, users, roles, settings, and audit logs.
- **Multi-branch Support**: Allows associating cars and bookings with specific branches.
- **Maintenance & Workshop System**: Tracks vehicle maintenance workflows (PLANNED → IN_WORKSHOP → COMPLETED), including work orders, parts, tasks, and cost breakdowns.
- **Damage & Inspection Module**: Manages pre/post rental inspections, damage recording, and severity tracking.
- **Digital Contracts**: Auto-generates HTML contracts with canvas-based signature capture, server-side PNG pixel analysis, and PDF download functionality.
- **Fines Management**: Records and tracks traffic fines with payment statuses.
- **Rate Tables**: Implements dynamic pricing rules based on car category, season, sales channel, and rental duration.
- **Internal Uses Module**: Tracks non-revenue vehicle usage (e.g., STAFF, TRANSFER, DISPLAY, TEST_DRIVE).
- **Internationalization (i18n)**: Prepared with translation files (`en.json`, `ar.json`) and a `t()` helper function for EJS templates.
- **API Endpoints**: Comprehensive RESTful API for both admin panel operations and a dedicated Mobile REST API v1, covering authentication, cars, customers, bookings, rates, branches, dashboard stats, and internal uses.
- **Audit Logging**: Tracks all system actions with user, entity, and timestamp details.

## External Dependencies
- **Database**: SQLite (via `better-sqlite3` driver)
- **Styling**: TailwindCSS (CDN)
- **Templating**: EJS
- **Authentication**: JSON Web Tokens (JWT)
- **Font**: Inter (Google Fonts)
- **Signature Processing**: `pngjs` (for server-side PNG pixel analysis in digital contracts)
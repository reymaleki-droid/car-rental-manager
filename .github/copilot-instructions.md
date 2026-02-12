# Car Rental Management Platform - AI Agent Instructions

## Architecture Overview

**Stack:** Express.js + Better-SQLite3 + EJS templates (server-side) + React/Vite (client SPA, currently minimal)

**Hybrid Rendering Model:**
- **Primary:** Server-side rendered EJS views in `src/views/` with Tailwind CSS (CDN)
- **Secondary:** React SPA scaffolded but minimally used (`client/src/`)
- All active routes in `server/index.ts` serve EJS templates, not React components

**Database:** Single SQLite file (`rentcar.db`) with comprehensive schema-first migrations in `server/index.ts` (~800 lines of `initializeDatabase()`)

## Critical Architecture Decisions

### 1. Dual Frontend Pattern (Important!)
- **Do NOT create React components for main features** - the app uses server-rendered EJS views
- React setup exists but is legacy/future-proofing - active UI is in `src/views/*.ejs`
- Tailwind configured via CDN script tag in EJS templates, NOT through PostCSS
- Path aliases: `@/` resolves to `client/src/`, `@shared/` to `shared/` (TypeScript only)

### 2. Monolithic Server Architecture
- All logic lives in `server/index.ts` (~3,683 lines) - migrations, RBAC, routes, business logic
- No modular route files despite `server/routes.ts` existing (it's a stub)
- Database schema defined via SQL DDL strings, NOT Drizzle ORM (despite `drizzle.config.ts` presence)
- Migrations use custom `addColumnIfMissing()` function called in `runMigrations()`

### 3. Data Flow & State
- **No API layer** - EJS views submitted forms POST to server routes directly
- Authentication: JWT tokens stored in cookies, validated via `authenticateToken()` middleware
- RBAC: Role-based permissions checked with `requirePermission()` middleware
- Session data: User object with parsed permissions attached to `req.user`

## Development Workflows

### Running & Building
```bash
# Local Development
npm run dev          # Starts Express on :5000, Vite dev server embedded
npm run build        # Runs script/build.ts - bundles server (esbuild) + client (Vite)
npm start            # Production mode, serves from dist/

# Docker Deployment
docker-compose up -d --build    # Build and run in container
docker-compose logs -f          # View container logs
docker-compose down             # Stop and remove containers
```

### Database Operations
- **Schema changes:** Edit `initializeDatabase()` SQL strings in `server/index.ts`
- **Migrations:** Add column checks in `runMigrations()` using `addColumnIfMissing(table, column, type, default)`
- **No ORM queries** - Use raw `db.prepare()` statements (better-sqlite3 API)
- Foreign keys enabled globally via `db.pragma("foreign_keys = ON")`

### Adding Features
1. **Server routes:** Add to `server/index.ts` after line 1290 (existing route definitions)
2. **Views:** Create EJS file in `src/views/`, follow `layout.ejs` pattern with `<%- include('partials/header') %>`
3. **Permissions:** Add to `PERMISSIONS` object (line 1020), check in routes with `requirePermission('entity.action')`
4. **Audit logging:** Use `logAudit(userId, action, entityType, entityId, oldValues, newValues, req)` helper

## Project-Specific Patterns

### RBAC Implementation
- Permissions stored as JSON arrays in `roles.permissions` column
- Wildcard `'*'` grants all access (admin role)
- Permission format: `'entity.action'` (e.g., `'fleet.edit'`, `'bookings.view'`)
- Partial matches supported: `'fleet'` permission allows `'fleet.view'`, `'fleet.edit'`, etc.
- Helper: `hasPermission(permissions[], required)` implements wildcard + partial match logic

### Booking Lifecycle States
```
DRAFT → RESERVED → CONFIRMED → CHECKED_OUT → OVERDUE → CHECKED_IN → COMPLETED
                                     ↓
                                 CANCELLED
```
- Contract generation: POST `/booking/:id/generate-contract` creates `contract_html`
- Signature capture: Base64 PNG stored in `customer_signature` field
- Status changes audit logged automatically via `logAudit()` calls

### EJS View Conventions (from `design_guidelines.md`)
- **Layout:** Fixed sidebar (`w-64`) + main content area (`ml-64`, `max-w-7xl`)
- **Typography:** Inter font, uppercase table headers (`text-sm font-medium uppercase tracking-wide`)
- **Colors:** Tailwind config injected via `<script>` tag - custom palette: `gray-50` to `gray-900`, `emerald` accents
- **Forms:** `space-y-4` between fields, `p-4` or `p-6` section padding
- **Status badges:** Inline Tailwind classes in EJS conditionals (see `bookings.ejs` for examples)

### Multi-Locale Support
- Translations in `src/locales/{en,ar}.json`
- Helper: `t('key.path', locale)` resolves nested keys
- Views receive `currentLocale` and `isRTL` variables from route handlers
- RTL direction set via `<html dir="<%= isRTL ? 'rtl' : 'ltr' %>">`

## Integration Points

### Authentication Flow
1. POST `/login` validates credentials, hashes password with bcrypt
2. JWT signed with `JWT_SECRET`, stored in `token` cookie (httpOnly)
3. Protected routes check cookie via `authenticateToken()` middleware
4. User object fetched with `getUserWithPermissions(userId)` - joins `admins`, `roles` tables

### Damage Tracking System
- `damages` table nullable `booking_id` (allows pre-rental damage recording)
- Linked to `inspections` via `inspection_id` foreign key
- `annotation_data` stores JSON for damage location markers on vehicle diagrams
- Auto-links to `maintenance` via `linked_maintenance_id` when repair scheduled

### Branch-Scoped Data
- Most entities have `branch_id` foreign key to `branches` table
- Users assigned to branch via `admins.branch_id`
- Filtering by branch done in SQL WHERE clauses, no automatic scoping

## File References

**Key Entry Points:**
- `server/index.ts` - All server logic, migrations, routes (3,683 lines)
- `src/views/layout.ejs` - Base template with sidebar navigation
- `src/views/dashboard.ejs` - Main dashboard with KPI cards and charts
- `design_guidelines.md` - Complete UI/UX specifications and component patterns

**Config Files:**
- `vite.config.ts` - React dev server config (embedded in Express during dev)
- `tsconfig.json` - Path aliases: `@/*` → `client/src/*`, `@shared/*` → `shared/*`
- `package.json` - Scripts: `dev` (tsx), `build` (custom build.ts), `start` (production)

## Common Pitfalls

❌ **Don't:** Create React components in `client/src/pages/` for new features (use EJS views)
❌ **Don't:** Use Drizzle ORM or schema files (raw SQL only)
❌ **Don't:** Expect modular route architecture (everything in main `server/index.ts`)
❌ **Don't:** Use environment variables for database (hardcoded `rentcar.db` path)

✅ **Do:** Add EJS views in `src/views/` with Tailwind CDN classes
✅ **Do:** Write raw SQL with better-sqlite3 `db.prepare()` statements
✅ **Do:** Follow existing permission check patterns with `requirePermission()` middleware
✅ **Do:** Test RBAC with existing test users (see `initializeDatabase()` seed data)

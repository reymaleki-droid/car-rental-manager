# Car Rental Management Platform - Design Guidelines

## Design Approach

**Selected Approach:** Design System (Utility-Focused Admin Dashboard)

**Rationale:** This is an information-dense admin management tool where efficiency, data clarity, and standard patterns are paramount. Drawing inspiration from modern admin tools like Linear and Notion, combined with Material Design principles for forms and data displays.

**Key Design Principles:**
- Clarity over decoration
- Efficient data scanning
- Consistent CRUD patterns
- Minimal cognitive load

---

## Core Design Elements

### A. Typography

**Font Family:** 
- Primary: Inter (Google Fonts) for UI elements, tables, forms
- Monospace: JetBrains Mono for license plates, booking IDs, technical data

**Type Scale:**
- Page Headings: text-2xl font-semibold
- Section Titles: text-lg font-medium
- Table Headers: text-sm font-medium uppercase tracking-wide
- Body Text: text-base
- Helper Text: text-sm
- Small Labels: text-xs

---

### B. Layout System

**Spacing Primitives:** Tailwind units of 2, 4, 6, and 8
- Component padding: p-4 or p-6
- Section spacing: mb-6 or mb-8
- Card gaps: gap-4
- Form field spacing: space-y-4

**Page Structure:**
- Sidebar Navigation: Fixed left sidebar (w-64), full height
- Main Content Area: ml-64 with max-w-7xl container, p-6 or p-8
- Responsive: Sidebar collapses to hamburger menu on mobile

---

### C. Component Library

#### Navigation
- **Sidebar:** Fixed vertical navigation with logo at top, menu items with icons (Heroicons), logout at bottom
- **Active State:** Distinguish active page with subtle treatment
- **Menu Items:** Icon + label, generous click targets (py-3 px-4)

#### Dashboard Cards
- **Metric Cards:** Grid layout (grid-cols-1 md:grid-cols-3 gap-6)
- **Card Structure:** Title, large number display, supporting context/icon
- **Elevation:** Subtle border treatment, no heavy shadows

#### Data Tables
- **Structure:** Full-width responsive tables with alternating row treatment
- **Headers:** Sticky headers for long tables
- **Columns:** Left-align text, right-align numbers
- **Row Actions:** Icon buttons on hover (edit, view, delete)
- **Status Badges:** Inline badges for booking/car status (available, rented, damaged)
- **Pagination:** Simple prev/next at table bottom

#### Forms
- **Layout:** Single column, max-w-2xl for readability
- **Field Groups:** Logical grouping with subtle dividers
- **Input Fields:** Full-width with clear labels above, helper text below
- **Required Fields:** Asterisk indicator
- **Buttons:** Primary action (right-aligned), secondary/cancel (left-aligned)
- **Validation:** Inline error messages in red text below fields

#### Buttons
- **Primary:** Solid background, px-4 py-2, rounded-md
- **Secondary:** Border style, same padding
- **Icon Buttons:** Square (w-10 h-10), centered icon
- **Sizes:** Default (py-2 px-4), Small (py-1.5 px-3), Large (py-3 px-6)

#### Modals/Overlays
- **Confirmation Dialogs:** Center screen, max-w-md, clear action buttons
- **Damage Report Form:** Modal overlay for adding damage logs
- **Backdrop:** Semi-transparent overlay when modal active

#### Status Indicators
- **Booking Status:** Badge components (Active, Completed, Cancelled)
- **Car Status:** Badge components (Available, Rented, Maintenance, Damaged)
- **Damage Status:** Badge components (Reported, Under Review, Resolved, Paid)

#### Login Page
- **Layout:** Centered card (max-w-md) on clean page
- **Form:** Email and password fields, remember me checkbox, submit button
- **Branding:** Logo/app name at top of card

#### Detail Pages (Booking Detail)
- **Info Cards:** Two-column grid showing booking details
- **Timeline/History:** Vertical timeline for damage logs and booking events
- **Action Panel:** Fixed bottom or top-right action buttons

---

### D. Iconography

**Icon Library:** Heroicons (outline style for navigation, solid for actions)

**Common Icons:**
- Dashboard: ChartBarIcon
- Cars: TruckIcon
- Customers: UsersIcon  
- Bookings: CalendarIcon
- Damages: ExclamationTriangleIcon
- Edit: PencilIcon
- Delete: TrashIcon
- View: EyeIcon
- Add: PlusIcon

---

### E. Responsive Behavior

**Breakpoints:**
- Mobile: Stack all columns, hamburger menu
- Tablet (md): Two-column grids where appropriate
- Desktop (lg): Full multi-column layouts

**Tables:** Horizontal scroll on mobile with sticky first column

---

### F. Animations

**Minimal Usage:**
- Sidebar slide-in/out on mobile
- Modal fade-in
- No scroll animations or decorative effects

---

## Images

**No hero images needed.** This is a data-focused admin panel. The only images will be:
- Damage photos uploaded by admin (displayed in booking detail page as thumbnails in damage log entries)
- Optional: Small car placeholder icons if car photos are added later

---

## Page-Specific Guidelines

**Dashboard:** Three metric cards at top, recent bookings table below, quick actions panel

**Cars List:** Table with add button at top-right, filters for category/status above table

**Customers List:** Table with search bar, export button

**Bookings List:** Table with date range filter, status filter, search

**Booking Detail:** Two-column info layout, damage log timeline on right or below, action buttons prominent

---

**Critical Constraint:** This is a professional admin tool. Prioritize data density, scanability, and workflow efficiency over visual flair. Every element serves a functional purpose.
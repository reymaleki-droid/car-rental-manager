import express from "express";
import path from "path";
import cookieParser from "cookie-parser";
import { fileURLToPath } from "url";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || "5000", 10);
const JWT_SECRET = process.env.JWT_SECRET || "rentcar-secret-key-change-in-production";

const dbPath = path.join(__dirname, "..", "rentcar.db");
const db = new Database(dbPath);
db.pragma("foreign_keys = ON");

function runMigrations() {
  const addColumnIfMissing = (table: string, column: string, type: string, defaultValue?: string) => {
    try {
      const tableInfo = db.prepare(`PRAGMA table_info(${table})`).all() as any[];
      if (tableInfo.length === 0) return;
      const hasColumn = tableInfo.some((col: any) => col.name === column);
      if (!hasColumn) {
        console.log(`Running migration: adding ${table}.${column}`);
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
        if (defaultValue !== undefined) {
          db.exec(`UPDATE ${table} SET ${column} = ${defaultValue} WHERE ${column} IS NULL`);
        }
      }
    } catch (err) {
      console.log(`Migration skipped for ${table}.${column}:`, err);
    }
  };

  const renameColumnIfExists = (table: string, oldCol: string, newCol: string) => {
    try {
      const tableInfo = db.prepare(`PRAGMA table_info(${table})`).all() as any[];
      if (tableInfo.length === 0) return;
      const hasOld = tableInfo.some((col: any) => col.name === oldCol);
      const hasNew = tableInfo.some((col: any) => col.name === newCol);
      if (hasOld && !hasNew) {
        console.log(`Running migration: ${table}.${oldCol} -> ${table}.${newCol}`);
        db.exec(`ALTER TABLE ${table} RENAME COLUMN ${oldCol} TO ${newCol}`);
      }
    } catch (err) {
      console.log(`Rename migration skipped for ${table}.${oldCol}:`, err);
    }
  };

  renameColumnIfExists('customers', 'name', 'full_name');
  addColumnIfMissing('customers', 'full_name', 'TEXT', "'Unknown'");
  addColumnIfMissing('customers', 'license_country', 'TEXT', 'NULL');
  addColumnIfMissing('customers', 'document_url', 'TEXT', 'NULL');
  addColumnIfMissing('customers', 'risk_score', 'INTEGER', '0');

  addColumnIfMissing('bookings', 'branch_id', 'INTEGER', 'NULL');
  addColumnIfMissing('bookings', 'contract_html', 'TEXT', 'NULL');
  addColumnIfMissing('bookings', 'base_daily_price', 'REAL', '0');
  addColumnIfMissing('bookings', 'deposit_amount', 'REAL', '0');

  addColumnIfMissing('cars', 'branch_id', 'INTEGER', 'NULL');

  console.log("Migrations completed");
}

function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS branches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      city TEXT NOT NULL,
      address TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      license_number TEXT NOT NULL,
      license_country TEXT,
      document_url TEXT,
      risk_score INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS cars (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branch_id INTEGER REFERENCES branches(id),
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      year INTEGER NOT NULL,
      plate_number TEXT UNIQUE NOT NULL,
      category TEXT NOT NULL,
      daily_base_price REAL NOT NULL,
      status TEXT DEFAULT 'AVAILABLE',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branch_id INTEGER REFERENCES branches(id),
      customer_id INTEGER NOT NULL,
      car_id INTEGER NOT NULL,
      start_datetime DATETIME NOT NULL,
      end_datetime DATETIME NOT NULL,
      pickup_location TEXT,
      dropoff_location TEXT,
      base_daily_price REAL DEFAULT 0,
      total_price REAL NOT NULL,
      deposit_amount REAL DEFAULT 0,
      status TEXT DEFAULT 'CONFIRMED',
      contract_html TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id),
      FOREIGN KEY (car_id) REFERENCES cars(id)
    );

    CREATE TABLE IF NOT EXISTS damages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      description TEXT,
      amount REAL DEFAULT 0,
      photo_url TEXT,
      status TEXT DEFAULT 'reported',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (booking_id) REFERENCES bookings(id)
    );

    CREATE TABLE IF NOT EXISTS maintenance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      status TEXT DEFAULT 'PLANNED',
      scheduled_date TEXT,
      completed_date TEXT,
      odometer INTEGER,
      cost REAL DEFAULT 0,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (car_id) REFERENCES cars(id)
    );

    CREATE TABLE IF NOT EXISTS fines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER,
      customer_id INTEGER NOT NULL,
      car_id INTEGER NOT NULL,
      fine_type TEXT NOT NULL,
      authority_name TEXT,
      fine_date TEXT,
      amount REAL NOT NULL,
      status TEXT DEFAULT 'PENDING',
      document_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (booking_id) REFERENCES bookings(id),
      FOREIGN KEY (customer_id) REFERENCES customers(id),
      FOREIGN KEY (car_id) REFERENCES cars(id)
    );

    CREATE TABLE IF NOT EXISTS rate_tables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_category TEXT NOT NULL,
      season TEXT NOT NULL,
      sales_channel TEXT NOT NULL,
      min_days INTEGER DEFAULT 1,
      daily_rate REAL NOT NULL,
      discount_percent REAL DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const adminExists = db.prepare("SELECT id FROM admins WHERE email = ?").get("admin@rentcar.com");
  if (!adminExists) {
    const hashedPassword = bcrypt.hashSync("admin123", 10);
    db.prepare("INSERT INTO admins (email, password) VALUES (?, ?)").run("admin@rentcar.com", hashedPassword);
    console.log("Default admin created: admin@rentcar.com / admin123");
  }

  console.log("Database initialized successfully");
}

function authenticateToken(req: any, res: any, next: any) {
  const token = req.cookies?.token;
  if (!token) return res.redirect("/login");
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.admin = decoded;
    next();
  } catch (error) {
    res.clearCookie("token");
    return res.redirect("/login");
  }
}

function authenticateAPI(req: any, res: any, next: any) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) return res.status(401).json({ error: "Access token required" });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.admin = decoded;
    next();
  } catch (error) {
    return res.status(403).json({ error: "Invalid or expired token" });
  }
}

runMigrations();
initializeDatabase();

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "..", "src", "views"));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "..", "src", "public")));

const CAR_STATUSES = ['AVAILABLE', 'BOOKED', 'WORKSHOP', 'ACCIDENT', 'IDLE'];
const BOOKING_STATUSES = ['PENDING', 'CONFIRMED', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'OVERDUE'];
const MAINTENANCE_TYPES = ['OIL_CHANGE', 'TIRE_ROTATION', 'BRAKE_SERVICE', 'GENERAL_INSPECTION', 'REPAIR', 'ACCIDENT', 'OTHER'];
const MAINTENANCE_STATUSES = ['PLANNED', 'IN_WORKSHOP', 'COMPLETED'];
const FINE_STATUSES = ['PENDING', 'PAID', 'DISPUTED', 'WAIVED'];
const SEASONS = ['LOW', 'REGULAR', 'HIGH', 'PEAK'];
const CHANNELS = ['WALK_IN', 'ONLINE', 'CORPORATE', 'PARTNER'];

function getCategories(): string[] {
  const rows = db.prepare("SELECT DISTINCT category FROM cars ORDER BY category").all() as any[];
  return rows.map((r: any) => r.category);
}

function generateContract(booking: any, customer: any, car: any, branch: any) {
  const startDate = new Date(booking.start_datetime).toLocaleDateString();
  const endDate = new Date(booking.end_datetime).toLocaleDateString();
  const generatedDate = new Date().toLocaleDateString();
  
  return `
    <div style="font-family: 'Inter', sans-serif; max-width: 800px; margin: 0 auto; padding: 2rem; border: 1px solid #e5e7eb; border-radius: 8px;">
      <div style="text-align: center; margin-bottom: 2rem; border-bottom: 2px solid #2563eb; padding-bottom: 1rem;">
        <h1 style="color: #1f2937; margin: 0;">RentOS</h1>
        <h2 style="color: #6b7280; margin: 0.5rem 0; font-weight: normal;">Car Rental Agreement</h2>
        <p style="color: #9ca3af; margin: 0;">Contract #${booking.id}</p>
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; margin-bottom: 2rem;">
        <div>
          <h3 style="color: #374151; border-bottom: 1px solid #e5e7eb; padding-bottom: 0.5rem;">Customer Information</h3>
          <p><strong>Name:</strong> ${customer?.full_name || 'N/A'}</p>
          <p><strong>Phone:</strong> ${customer?.phone || 'N/A'}</p>
          <p><strong>Email:</strong> ${customer?.email || 'N/A'}</p>
          <p><strong>License:</strong> ${customer?.license_number || 'N/A'}</p>
        </div>
        <div>
          <h3 style="color: #374151; border-bottom: 1px solid #e5e7eb; padding-bottom: 0.5rem;">Vehicle Information</h3>
          <p><strong>Vehicle:</strong> ${car?.brand || ''} ${car?.model || ''}</p>
          <p><strong>Year:</strong> ${car?.year || 'N/A'}</p>
          <p><strong>Plate Number:</strong> ${car?.plate_number || 'N/A'}</p>
          <p><strong>Category:</strong> ${car?.category || 'N/A'}</p>
        </div>
      </div>
      ${branch ? `<div style="margin-bottom: 2rem;"><h3 style="color: #374151; border-bottom: 1px solid #e5e7eb; padding-bottom: 0.5rem;">Branch</h3><p>${branch.name} (${branch.code}) - ${branch.city}</p></div>` : ''}
      <div style="margin-bottom: 2rem;">
        <h3 style="color: #374151; border-bottom: 1px solid #e5e7eb; padding-bottom: 0.5rem;">Rental Details</h3>
        <p><strong>Rental Period:</strong> ${startDate} to ${endDate}</p>
        <p><strong>Pickup:</strong> ${booking.pickup_location || 'N/A'}</p>
        <p><strong>Dropoff:</strong> ${booking.dropoff_location || 'N/A'}</p>
      </div>
      <div style="margin-bottom: 2rem; background: #f9fafb; padding: 1rem; border-radius: 8px;">
        <h3 style="color: #374151; margin-top: 0;">Payment</h3>
        <p><strong>Daily Rate:</strong> $${(booking.base_daily_price || 0).toFixed(2)}</p>
        <p><strong>Total:</strong> $${(booking.total_price || 0).toFixed(2)}</p>
        <p><strong>Deposit:</strong> $${(booking.deposit_amount || 0).toFixed(2)}</p>
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; margin-top: 3rem; padding-top: 2rem; border-top: 1px solid #e5e7eb;">
        <div><p><strong>Customer Signature:</strong></p><div style="border-bottom: 1px solid #9ca3af; margin-top: 2rem;"></div></div>
        <div><p><strong>Agent Signature:</strong></p><div style="border-bottom: 1px solid #9ca3af; margin-top: 2rem;"></div></div>
      </div>
      <div style="text-align: center; margin-top: 2rem; color: #9ca3af; font-size: 0.75rem;">Generated on ${generatedDate} | RentOS v2</div>
    </div>
  `;
}

// API Routes
app.post("/api/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: "Email and password are required" });
  const admin = db.prepare("SELECT * FROM admins WHERE email = ?").get(email) as any;
  if (!admin) return res.status(401).json({ error: "Invalid credentials" });
  const validPassword = bcrypt.compareSync(password, admin.password);
  if (!validPassword) return res.status(401).json({ error: "Invalid credentials" });
  const token = jwt.sign({ id: admin.id, email: admin.email }, JWT_SECRET, { expiresIn: "24h" });
  res.json({ token, message: "Login successful" });
});

// Admin Panel Routes
app.get("/login", (req, res) => res.render("login", { error: null }));

app.post("/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.render("login", { error: "Email and password are required" });
  const admin = db.prepare("SELECT * FROM admins WHERE email = ?").get(email) as any;
  if (!admin) return res.render("login", { error: "Invalid credentials" });
  const validPassword = bcrypt.compareSync(password, admin.password);
  if (!validPassword) return res.render("login", { error: "Invalid credentials" });
  const token = jwt.sign({ id: admin.id, email: admin.email }, JWT_SECRET, { expiresIn: "24h" });
  res.cookie("token", token, { httpOnly: true, maxAge: 24 * 60 * 60 * 1000 });
  res.redirect("/dashboard");
});

app.get("/logout", (req, res) => { res.clearCookie("token"); res.redirect("/login"); });
app.get("/", (req, res) => res.redirect("/dashboard"));

// Dashboard
app.get("/dashboard", authenticateToken, (req, res) => {
  const totalCars = (db.prepare("SELECT COUNT(*) as count FROM cars").get() as any).count;
  const availableCars = (db.prepare("SELECT COUNT(*) as count FROM cars WHERE status = 'AVAILABLE'").get() as any).count;
  const totalBookings = (db.prepare("SELECT COUNT(*) as count FROM bookings").get() as any).count;
  const activeBookings = (db.prepare("SELECT COUNT(*) as count FROM bookings WHERE status IN ('ACTIVE', 'CONFIRMED')").get() as any).count;
  const revenue = (db.prepare("SELECT COALESCE(SUM(total_price), 0) as total FROM bookings WHERE status IN ('COMPLETED', 'ACTIVE')").get() as any).total;
  const totalCustomers = (db.prepare("SELECT COUNT(*) as count FROM customers").get() as any).count;
  const pendingFines = (db.prepare("SELECT COUNT(*) as count FROM fines WHERE status = 'PENDING'").get() as any).count;
  const inWorkshop = (db.prepare("SELECT COUNT(*) as count FROM maintenance WHERE status = 'IN_WORKSHOP'").get() as any).count;

  const recentBookings = db.prepare(`
    SELECT b.*, c.full_name as customer_name, car.brand, car.model, br.name as branch_name
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    LEFT JOIN branches br ON b.branch_id = br.id
    ORDER BY b.created_at DESC LIMIT 5
  `).all();

  res.render("dashboard", { active: 'dashboard', stats: { totalCars, availableCars, totalBookings, activeBookings, revenue, totalCustomers, pendingFines, inWorkshop }, recentBookings });
});

// Branches
app.get("/branches", authenticateToken, (req, res) => {
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  res.render("branches", { active: 'branches', title: 'Branches', branches, success: req.query.success, error: req.query.error });
});

app.get("/branches/new", authenticateToken, (req, res) => {
  res.render("branch_form", { active: 'branches', title: 'Add Branch', branch: null, error: null });
});

app.get("/branches/:id/edit", authenticateToken, (req, res) => {
  const branch = db.prepare("SELECT * FROM branches WHERE id = ?").get(req.params.id);
  if (!branch) return res.redirect("/branches?error=Branch not found");
  res.render("branch_form", { active: 'branches', title: 'Edit Branch', branch, error: null });
});

app.post("/branches", authenticateToken, (req, res) => {
  try {
    const { name, code, city, address } = req.body;
    if (!name || !code || !city) return res.render("branch_form", { active: 'branches', title: 'Add Branch', branch: req.body, error: 'Name, code, and city are required' });
    db.prepare("INSERT INTO branches (name, code, city, address) VALUES (?, ?, ?, ?)").run(name, code.toUpperCase(), city, address || null);
    res.redirect("/branches?success=Branch created successfully");
  } catch (err: any) {
    res.render("branch_form", { active: 'branches', title: 'Add Branch', branch: req.body, error: err.message });
  }
});

app.post("/branches/:id", authenticateToken, (req, res) => {
  try {
    const { name, code, city, address } = req.body;
    db.prepare("UPDATE branches SET name = ?, code = ?, city = ?, address = ? WHERE id = ?").run(name, code.toUpperCase(), city, address || null, req.params.id);
    res.redirect("/branches?success=Branch updated");
  } catch (err: any) {
    res.redirect("/branches?error=" + encodeURIComponent(err.message));
  }
});

app.post("/branches/:id/delete", authenticateToken, (req, res) => {
  try {
    db.prepare("DELETE FROM branches WHERE id = ?").run(req.params.id);
    res.redirect("/branches?success=Branch deleted");
  } catch (err: any) {
    res.redirect("/branches?error=" + encodeURIComponent(err.message));
  }
});

// Cars
app.get("/cars", authenticateToken, (req, res) => {
  let query = `SELECT c.*, b.name as branch_name FROM cars c LEFT JOIN branches b ON c.branch_id = b.id`;
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (req.query.branch_id) { conditions.push("c.branch_id = ?"); params.push(req.query.branch_id); }
  if (req.query.status) { conditions.push("c.status = ?"); params.push(req.query.status); }
  if (req.query.category) { conditions.push("c.category = ?"); params.push(req.query.category); }
  
  if (conditions.length > 0) query += " WHERE " + conditions.join(" AND ");
  query += " ORDER BY c.created_at DESC";
  
  const cars = db.prepare(query).all(...params);
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  
  res.render("cars", { active: 'cars', cars, branches, categories: getCategories(), statuses: CAR_STATUSES, filters: req.query, success: req.query.success, error: req.query.error });
});

app.get("/cars/new", authenticateToken, (req, res) => {
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  res.render("car_form", { active: 'cars', title: 'Add Car', car: null, branches, statuses: CAR_STATUSES, error: null });
});

app.get("/cars/:id/edit", authenticateToken, (req, res) => {
  const car = db.prepare("SELECT * FROM cars WHERE id = ?").get(req.params.id);
  if (!car) return res.redirect("/cars?error=Car not found");
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  res.render("car_form", { active: 'cars', title: 'Edit Car', car, branches, statuses: CAR_STATUSES, error: null });
});

app.post("/cars/add", authenticateToken, (req, res) => {
  try {
    const { branch_id, brand, model, year, plate_number, category, daily_base_price, status } = req.body;
    db.prepare("INSERT INTO cars (branch_id, brand, model, year, plate_number, category, daily_base_price, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(branch_id || null, brand, model, parseInt(year), plate_number, category, parseFloat(daily_base_price), status || 'AVAILABLE');
    res.redirect("/cars?success=Car added successfully");
  } catch (error: any) {
    res.redirect("/cars?error=" + encodeURIComponent(error.message));
  }
});

app.post("/cars/:id/edit", authenticateToken, (req, res) => {
  try {
    const { branch_id, brand, model, year, plate_number, category, daily_base_price, status } = req.body;
    db.prepare("UPDATE cars SET branch_id = ?, brand = ?, model = ?, year = ?, plate_number = ?, category = ?, daily_base_price = ?, status = ? WHERE id = ?").run(branch_id || null, brand, model, parseInt(year), plate_number, category, parseFloat(daily_base_price), status, req.params.id);
    res.redirect("/cars?success=Car updated");
  } catch (error: any) {
    res.redirect("/cars?error=" + encodeURIComponent(error.message));
  }
});

app.post("/cars/:id/delete", authenticateToken, (req, res) => {
  try {
    db.prepare("DELETE FROM cars WHERE id = ?").run(req.params.id);
    res.redirect("/cars?success=Car deleted");
  } catch (error: any) {
    res.redirect("/cars?error=" + encodeURIComponent(error.message));
  }
});

// Customers
app.get("/customers", authenticateToken, (req, res) => {
  const customers = db.prepare("SELECT * FROM customers ORDER BY created_at DESC").all();
  res.render("customers", { active: 'customers', customers, success: req.query.success, error: req.query.error });
});

app.post("/customers/add", authenticateToken, (req, res) => {
  try {
    const { full_name, phone, email, license_number, license_country, document_url, risk_score } = req.body;
    db.prepare("INSERT INTO customers (full_name, phone, email, license_number, license_country, document_url, risk_score) VALUES (?, ?, ?, ?, ?, ?, ?)").run(full_name, phone, email || null, license_number, license_country || null, document_url || null, parseInt(risk_score) || 0);
    res.redirect("/customers?success=Customer added");
  } catch (error: any) {
    res.redirect("/customers?error=" + encodeURIComponent(error.message));
  }
});

// Bookings
app.get("/bookings", authenticateToken, (req, res) => {
  let query = `SELECT b.*, c.full_name as customer_name, car.brand, car.model, car.plate_number, br.name as branch_name
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    LEFT JOIN branches br ON b.branch_id = br.id`;
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (req.query.branch_id) { conditions.push("b.branch_id = ?"); params.push(req.query.branch_id); }
  if (req.query.status) { conditions.push("b.status = ?"); params.push(req.query.status); }
  
  if (conditions.length > 0) query += " WHERE " + conditions.join(" AND ");
  query += " ORDER BY b.created_at DESC";
  
  const bookings = db.prepare(query).all(...params);
  const customers = db.prepare("SELECT * FROM customers ORDER BY full_name, created_at DESC").all();
  const availableCars = db.prepare("SELECT * FROM cars WHERE status = 'AVAILABLE' ORDER BY brand, model").all();
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();

  res.render("bookings", { active: 'bookings', bookings, customers, availableCars, branches, statuses: BOOKING_STATUSES, filters: req.query, success: req.query.success, error: req.query.error });
});

app.post("/bookings/add", authenticateToken, (req, res) => {
  try {
    const { branch_id, customer_id, car_id, start_datetime, end_datetime, pickup_location, dropoff_location, total_price, deposit_amount } = req.body;
    const car = db.prepare("SELECT * FROM cars WHERE id = ?").get(car_id) as any;
    const result = db.prepare("INSERT INTO bookings (branch_id, customer_id, car_id, start_datetime, end_datetime, pickup_location, dropoff_location, base_daily_price, total_price, deposit_amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED')").run(branch_id || car?.branch_id || null, customer_id, car_id, start_datetime, end_datetime, pickup_location || null, dropoff_location || null, car?.daily_base_price || 0, parseFloat(total_price), parseFloat(deposit_amount) || 0);
    db.prepare("UPDATE cars SET status = 'BOOKED' WHERE id = ?").run(car_id);
    
    const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(result.lastInsertRowid) as any;
    const customer = db.prepare("SELECT * FROM customers WHERE id = ?").get(customer_id) as any;
    const branch = branch_id ? db.prepare("SELECT * FROM branches WHERE id = ?").get(branch_id) as any : null;
    const contract = generateContract(booking, customer, car, branch);
    db.prepare("UPDATE bookings SET contract_html = ? WHERE id = ?").run(contract, result.lastInsertRowid);
    
    res.redirect("/bookings?success=Booking created");
  } catch (error: any) {
    res.redirect("/bookings?error=" + encodeURIComponent(error.message));
  }
});

app.get("/booking/:id", authenticateToken, (req, res) => {
  const booking = db.prepare(`
    SELECT b.*, c.full_name as customer_name, c.phone as customer_phone, c.email as customer_email, c.license_number, c.license_country, car.brand, car.model, car.plate_number, car.category, br.name as branch_name
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    LEFT JOIN branches br ON b.branch_id = br.id
    WHERE b.id = ?
  `).get(req.params.id);
  if (!booking) return res.redirect("/bookings?error=Booking not found");
  const damages = db.prepare("SELECT * FROM damages WHERE booking_id = ? ORDER BY created_at DESC").all(req.params.id);
  const fines = db.prepare("SELECT * FROM fines WHERE booking_id = ? ORDER BY created_at DESC").all(req.params.id);
  res.render("booking_detail", { active: 'bookings', booking, damages, fines, statuses: BOOKING_STATUSES, success: req.query.success, error: req.query.error });
});

app.post("/booking/:id/status", authenticateToken, (req, res) => {
  try {
    const { status } = req.body;
    const booking = db.prepare("SELECT car_id FROM bookings WHERE id = ?").get(req.params.id) as any;
    db.prepare("UPDATE bookings SET status = ? WHERE id = ?").run(status, req.params.id);
    if (status === "COMPLETED" || status === "CANCELLED") {
      db.prepare("UPDATE cars SET status = 'AVAILABLE' WHERE id = ?").run(booking.car_id);
    } else if (status === "ACTIVE" || status === "CONFIRMED") {
      db.prepare("UPDATE cars SET status = 'BOOKED' WHERE id = ?").run(booking.car_id);
    }
    res.redirect("/booking/" + req.params.id + "?success=Status updated");
  } catch (error: any) {
    res.redirect("/booking/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

app.post("/booking/:id/damage", authenticateToken, (req, res) => {
  try {
    const { type, description, amount, photo_url } = req.body;
    db.prepare("INSERT INTO damages (booking_id, type, description, amount, photo_url, status) VALUES (?, ?, ?, ?, ?, 'reported')").run(req.params.id, type, description || null, parseFloat(amount) || 0, photo_url || null);
    res.redirect("/booking/" + req.params.id + "?success=Damage reported");
  } catch (error: any) {
    res.redirect("/booking/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

app.post("/booking/:id/generate-contract", authenticateToken, (req, res) => {
  try {
    const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(req.params.id) as any;
    if (!booking) return res.redirect("/booking/" + req.params.id + "?error=Booking not found");
    const customer = db.prepare("SELECT * FROM customers WHERE id = ?").get(booking.customer_id) as any;
    const car = db.prepare("SELECT * FROM cars WHERE id = ?").get(booking.car_id) as any;
    const branch = booking.branch_id ? db.prepare("SELECT * FROM branches WHERE id = ?").get(booking.branch_id) as any : null;
    const contract = generateContract(booking, customer, car, branch);
    db.prepare("UPDATE bookings SET contract_html = ? WHERE id = ?").run(contract, req.params.id);
    res.redirect("/booking/" + req.params.id + "?success=Contract generated");
  } catch (error: any) {
    res.redirect("/booking/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

// Maintenance
app.get("/maintenance", authenticateToken, (req, res) => {
  let query = `SELECT m.*, c.brand, c.model, c.plate_number, b.name as branch_name
    FROM maintenance m
    LEFT JOIN cars c ON m.car_id = c.id
    LEFT JOIN branches b ON c.branch_id = b.id`;
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (req.query.status) { conditions.push("m.status = ?"); params.push(req.query.status); }
  if (req.query.type) { conditions.push("m.type = ?"); params.push(req.query.type); }
  if (req.query.branch_id) { conditions.push("c.branch_id = ?"); params.push(req.query.branch_id); }
  
  if (conditions.length > 0) query += " WHERE " + conditions.join(" AND ");
  query += " ORDER BY m.created_at DESC";
  
  const records = db.prepare(query).all(...params);
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  
  res.render("maintenance_list", { active: 'maintenance', title: 'Maintenance', records, branches, filters: req.query, statuses: MAINTENANCE_STATUSES, types: MAINTENANCE_TYPES, success: req.query.success, error: req.query.error });
});

app.get("/maintenance/new", authenticateToken, (req, res) => {
  const cars = db.prepare("SELECT * FROM cars ORDER BY brand, model").all();
  res.render("maintenance_form", { active: 'maintenance', title: 'New Maintenance Record', record: req.query.car_id ? { car_id: req.query.car_id } : null, cars, types: MAINTENANCE_TYPES, statuses: MAINTENANCE_STATUSES, error: null });
});

app.get("/maintenance/:id/edit", authenticateToken, (req, res) => {
  const record = db.prepare("SELECT * FROM maintenance WHERE id = ?").get(req.params.id);
  if (!record) return res.redirect("/maintenance?error=Record not found");
  const cars = db.prepare("SELECT * FROM cars ORDER BY brand, model").all();
  res.render("maintenance_form", { active: 'maintenance', title: 'Edit Maintenance Record', record, cars, types: MAINTENANCE_TYPES, statuses: MAINTENANCE_STATUSES, error: null });
});

app.post("/maintenance", authenticateToken, (req, res) => {
  try {
    const { car_id, type, status, scheduled_date, odometer, cost, notes } = req.body;
    if (!car_id || !type) return res.redirect("/maintenance/new?error=Car and type are required");
    db.prepare("INSERT INTO maintenance (car_id, type, status, scheduled_date, odometer, cost, notes) VALUES (?, ?, ?, ?, ?, ?, ?)").run(parseInt(car_id), type, status || 'PLANNED', scheduled_date || null, odometer ? parseInt(odometer) : null, parseFloat(cost) || 0, notes || null);
    res.redirect("/maintenance?success=Record created");
  } catch (error: any) {
    res.redirect("/maintenance?error=" + encodeURIComponent(error.message));
  }
});

app.post("/maintenance/:id", authenticateToken, (req, res) => {
  try {
    const { type, status, scheduled_date, completed_date, odometer, cost, notes } = req.body;
    db.prepare("UPDATE maintenance SET type = ?, status = ?, scheduled_date = ?, completed_date = ?, odometer = ?, cost = ?, notes = ? WHERE id = ?").run(type, status, scheduled_date || null, completed_date || null, odometer ? parseInt(odometer) : null, parseFloat(cost) || 0, notes || null, req.params.id);
    res.redirect("/maintenance?success=Record updated");
  } catch (error: any) {
    res.redirect("/maintenance?error=" + encodeURIComponent(error.message));
  }
});

app.post("/maintenance/:id/complete", authenticateToken, (req, res) => {
  try {
    const record = db.prepare("SELECT car_id FROM maintenance WHERE id = ?").get(req.params.id) as any;
    db.prepare("UPDATE maintenance SET status = 'COMPLETED', completed_date = date('now') WHERE id = ?").run(req.params.id);
    db.prepare("UPDATE cars SET status = 'AVAILABLE' WHERE id = ?").run(record.car_id);
    res.redirect("/maintenance?success=Maintenance completed, car available");
  } catch (error: any) {
    res.redirect("/maintenance?error=" + encodeURIComponent(error.message));
  }
});

app.post("/maintenance/:id/start-workshop", authenticateToken, (req, res) => {
  try {
    const record = db.prepare("SELECT car_id FROM maintenance WHERE id = ?").get(req.params.id) as any;
    db.prepare("UPDATE maintenance SET status = 'IN_WORKSHOP' WHERE id = ?").run(req.params.id);
    db.prepare("UPDATE cars SET status = 'WORKSHOP' WHERE id = ?").run(record.car_id);
    res.redirect("/maintenance?success=Car sent to workshop");
  } catch (error: any) {
    res.redirect("/maintenance?error=" + encodeURIComponent(error.message));
  }
});

app.post("/maintenance/:id/delete", authenticateToken, (req, res) => {
  try {
    db.prepare("DELETE FROM maintenance WHERE id = ?").run(req.params.id);
    res.redirect("/maintenance?success=Record deleted");
  } catch (error: any) {
    res.redirect("/maintenance?error=" + encodeURIComponent(error.message));
  }
});

// Fines
app.get("/fines", authenticateToken, (req, res) => {
  let query = `SELECT f.*, c.full_name as customer_name, car.plate_number, car.brand, car.model
    FROM fines f
    LEFT JOIN customers c ON f.customer_id = c.id
    LEFT JOIN cars car ON f.car_id = car.id`;
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (req.query.status) { conditions.push("f.status = ?"); params.push(req.query.status); }
  if (req.query.branch_id) { conditions.push("car.branch_id = ?"); params.push(req.query.branch_id); }
  
  if (conditions.length > 0) query += " WHERE " + conditions.join(" AND ");
  query += " ORDER BY f.created_at DESC";
  
  const fines = db.prepare(query).all(...params);
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  
  res.render("fines_list", { active: 'fines', title: 'Fines', fines, branches, filters: req.query, statuses: FINE_STATUSES, success: req.query.success, error: req.query.error });
});

app.get("/fines/new", authenticateToken, (req, res) => {
  const customers = db.prepare("SELECT * FROM customers ORDER BY full_name, created_at DESC").all();
  const cars = db.prepare("SELECT * FROM cars ORDER BY brand, model").all();
  const bookings = db.prepare(`SELECT b.id, c.full_name as customer_name, car.plate_number
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    ORDER BY b.created_at DESC`).all();
  
  const prefill: any = {};
  if (req.query.booking_id) {
    const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(req.query.booking_id) as any;
    if (booking) {
      prefill.booking_id = booking.id;
      prefill.customer_id = booking.customer_id;
      prefill.car_id = booking.car_id;
    }
  }
  
  res.render("fine_form", { active: 'fines', title: 'New Fine', fine: prefill, customers, cars, bookings, statuses: FINE_STATUSES, error: null });
});

app.get("/fines/:id/edit", authenticateToken, (req, res) => {
  const fine = db.prepare("SELECT * FROM fines WHERE id = ?").get(req.params.id);
  if (!fine) return res.redirect("/fines?error=Fine not found");
  const customers = db.prepare("SELECT * FROM customers ORDER BY full_name, created_at DESC").all();
  const cars = db.prepare("SELECT * FROM cars ORDER BY brand, model").all();
  const bookings = db.prepare(`SELECT b.id, c.full_name as customer_name, car.plate_number
    FROM bookings b LEFT JOIN customers c ON b.customer_id = c.id LEFT JOIN cars car ON b.car_id = car.id
    ORDER BY b.created_at DESC`).all();
  res.render("fine_form", { active: 'fines', title: 'Edit Fine', fine, customers, cars, bookings, statuses: FINE_STATUSES, error: null });
});

app.post("/fines", authenticateToken, (req, res) => {
  try {
    const { booking_id, customer_id, car_id, fine_type, authority_name, fine_date, amount, status, document_url } = req.body;
    if (!customer_id || !car_id || !fine_type || !amount) return res.redirect("/fines/new?error=Customer, car, type, and amount are required");
    db.prepare("INSERT INTO fines (booking_id, customer_id, car_id, fine_type, authority_name, fine_date, amount, status, document_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(booking_id || null, parseInt(customer_id), parseInt(car_id), fine_type, authority_name || null, fine_date || null, parseFloat(amount), status || 'PENDING', document_url || null);
    res.redirect("/fines?success=Fine created");
  } catch (error: any) {
    res.redirect("/fines?error=" + encodeURIComponent(error.message));
  }
});

app.post("/fines/:id", authenticateToken, (req, res) => {
  try {
    const { fine_type, authority_name, fine_date, amount, status, document_url } = req.body;
    db.prepare("UPDATE fines SET fine_type = ?, authority_name = ?, fine_date = ?, amount = ?, status = ?, document_url = ? WHERE id = ?").run(fine_type, authority_name || null, fine_date || null, parseFloat(amount), status, document_url || null, req.params.id);
    res.redirect("/fines?success=Fine updated");
  } catch (error: any) {
    res.redirect("/fines?error=" + encodeURIComponent(error.message));
  }
});

app.post("/fines/:id/status", authenticateToken, (req, res) => {
  try {
    db.prepare("UPDATE fines SET status = ? WHERE id = ?").run(req.body.status, req.params.id);
    res.redirect("/fines?success=Fine status updated");
  } catch (error: any) {
    res.redirect("/fines?error=" + encodeURIComponent(error.message));
  }
});

app.post("/fines/:id/delete", authenticateToken, (req, res) => {
  try {
    db.prepare("DELETE FROM fines WHERE id = ?").run(req.params.id);
    res.redirect("/fines?success=Fine deleted");
  } catch (error: any) {
    res.redirect("/fines?error=" + encodeURIComponent(error.message));
  }
});

// Rates
app.get("/rates", authenticateToken, (req, res) => {
  const rates = db.prepare("SELECT * FROM rate_tables ORDER BY car_category, season, sales_channel").all();
  res.render("rates_list", { active: 'rates', title: 'Rate Tables', rates, categories: getCategories(), seasons: SEASONS, channels: CHANNELS, success: req.query.success, error: req.query.error });
});

app.get("/rates/new", authenticateToken, (req, res) => {
  res.render("rate_form", { active: 'rates', title: 'New Rate Rule', rate: null, categories: getCategories(), seasons: SEASONS, channels: CHANNELS, error: null });
});

app.get("/rates/:id/edit", authenticateToken, (req, res) => {
  const rate = db.prepare("SELECT * FROM rate_tables WHERE id = ?").get(req.params.id);
  if (!rate) return res.redirect("/rates?error=Rate not found");
  res.render("rate_form", { active: 'rates', title: 'Edit Rate Rule', rate, categories: getCategories(), seasons: SEASONS, channels: CHANNELS, error: null });
});

app.post("/rates", authenticateToken, (req, res) => {
  try {
    const { car_category, season, sales_channel, min_days, daily_rate, discount_percent, is_active } = req.body;
    if (!car_category || !season || !sales_channel || !daily_rate) return res.redirect("/rates/new?error=Category, season, channel, and rate are required");
    db.prepare("INSERT INTO rate_tables (car_category, season, sales_channel, min_days, daily_rate, discount_percent, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)").run(car_category, season, sales_channel, parseInt(min_days) || 1, parseFloat(daily_rate), parseFloat(discount_percent) || 0, is_active === 'on' ? 1 : 0);
    res.redirect("/rates?success=Rate rule created");
  } catch (error: any) {
    res.redirect("/rates?error=" + encodeURIComponent(error.message));
  }
});

app.post("/rates/:id", authenticateToken, (req, res) => {
  try {
    const { car_category, season, sales_channel, min_days, daily_rate, discount_percent, is_active } = req.body;
    db.prepare("UPDATE rate_tables SET car_category = ?, season = ?, sales_channel = ?, min_days = ?, daily_rate = ?, discount_percent = ?, is_active = ? WHERE id = ?").run(car_category, season, sales_channel, parseInt(min_days) || 1, parseFloat(daily_rate), parseFloat(discount_percent) || 0, is_active === 'on' ? 1 : 0, req.params.id);
    res.redirect("/rates?success=Rate rule updated");
  } catch (error: any) {
    res.redirect("/rates?error=" + encodeURIComponent(error.message));
  }
});

app.post("/rates/:id/toggle", authenticateToken, (req, res) => {
  try {
    db.prepare("UPDATE rate_tables SET is_active = NOT is_active WHERE id = ?").run(req.params.id);
    res.redirect("/rates?success=Rate status toggled");
  } catch (error: any) {
    res.redirect("/rates?error=" + encodeURIComponent(error.message));
  }
});

app.post("/rates/:id/delete", authenticateToken, (req, res) => {
  try {
    db.prepare("DELETE FROM rate_tables WHERE id = ?").run(req.params.id);
    res.redirect("/rates?success=Rate rule deleted");
  } catch (error: any) {
    res.redirect("/rates?error=" + encodeURIComponent(error.message));
  }
});

app.get("/api/rates/calculate", authenticateToken, (req, res) => {
  const { category, days, season, channel } = req.query;
  if (!category || !days) return res.status(400).json({ error: 'Category and days are required' });
  
  const rate = db.prepare(`SELECT * FROM rate_tables WHERE car_category = ? AND season = ? AND sales_channel = ? AND min_days <= ? AND is_active = 1 ORDER BY min_days DESC LIMIT 1`).get(category, season || 'REGULAR', channel || 'WALK_IN', parseInt(days as string)) as any;
  
  if (!rate) return res.status(404).json({ error: 'No matching rate found' });
  
  const effectiveDaily = rate.daily_rate * (1 - rate.discount_percent / 100);
  res.json({
    daily_rate: rate.daily_rate,
    discount_percent: rate.discount_percent,
    effective_daily_rate: effectiveDaily,
    total: effectiveDaily * parseInt(days as string)
  });
});

// Reports
app.get("/reports", authenticateToken, (req, res) => {
  const totalRevenue30Days = (db.prepare(`SELECT COALESCE(SUM(total_price), 0) as revenue FROM bookings WHERE status IN ('ACTIVE', 'COMPLETED') AND created_at >= datetime('now', '-30 days')`).get() as any).revenue;
  
  const revenueByBranch = db.prepare(`SELECT COALESCE(br.name, 'No Branch') as branch_name, COUNT(b.id) as booking_count, COALESCE(SUM(b.total_price), 0) as revenue FROM bookings b LEFT JOIN branches br ON b.branch_id = br.id WHERE b.status IN ('ACTIVE', 'COMPLETED') AND b.created_at >= datetime('now', '-30 days') GROUP BY b.branch_id ORDER BY revenue DESC`).all();
  
  const topCarsByRevenue = db.prepare(`SELECT c.brand || ' ' || c.model as car_name, c.plate_number, COUNT(b.id) as booking_count, COALESCE(SUM(b.total_price), 0) as revenue FROM bookings b JOIN cars c ON b.car_id = c.id WHERE b.status IN ('ACTIVE', 'COMPLETED') GROUP BY b.car_id ORDER BY revenue DESC LIMIT 5`).all();
  
  const topCarsByUtilization = db.prepare(`SELECT c.brand || ' ' || c.model as car_name, c.plate_number, COUNT(b.id) as booking_count, COALESCE(SUM(CAST((julianday(b.end_datetime) - julianday(b.start_datetime)) AS INTEGER)), 0) as booked_days FROM cars c LEFT JOIN bookings b ON b.car_id = c.id AND b.status IN ('ACTIVE', 'COMPLETED') GROUP BY c.id ORDER BY booked_days DESC LIMIT 5`).all();
  
  const finesStats = db.prepare(`SELECT COUNT(*) as total_fines, COALESCE(SUM(amount), 0) as total_amount, SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending_count, SUM(CASE WHEN status = 'PAID' THEN 1 ELSE 0 END) as paid_count FROM fines`).get();
  
  const maintenanceStats = db.prepare(`SELECT COUNT(*) as total_records, COALESCE(SUM(cost), 0) as total_cost, SUM(CASE WHEN status = 'PLANNED' THEN 1 ELSE 0 END) as planned_count, SUM(CASE WHEN status = 'IN_WORKSHOP' THEN 1 ELSE 0 END) as in_workshop_count FROM maintenance`).get();
  
  const fleetStats = db.prepare(`SELECT COUNT(*) as total_cars, SUM(CASE WHEN status = 'AVAILABLE' THEN 1 ELSE 0 END) as available_count, SUM(CASE WHEN status = 'BOOKED' THEN 1 ELSE 0 END) as booked_count, SUM(CASE WHEN status = 'WORKSHOP' THEN 1 ELSE 0 END) as workshop_count, SUM(CASE WHEN status = 'ACCIDENT' THEN 1 ELSE 0 END) as accident_count, SUM(CASE WHEN status = 'IDLE' THEN 1 ELSE 0 END) as idle_count FROM cars`).get();
  
  const bookingsByStatus = db.prepare(`SELECT status, COUNT(*) as count FROM bookings GROUP BY status ORDER BY count DESC`).all();
  
  const monthlyRevenue = db.prepare(`SELECT strftime('%Y-%m', created_at) as month, COUNT(*) as booking_count, COALESCE(SUM(total_price), 0) as revenue FROM bookings WHERE status IN ('ACTIVE', 'COMPLETED') AND created_at >= datetime('now', '-6 months') GROUP BY strftime('%Y-%m', created_at) ORDER BY month DESC`).all();

  res.render("reports_overview", { active: 'reports', title: 'Reports', totalRevenue30Days, revenueByBranch, topCarsByRevenue, topCarsByUtilization, finesStats, maintenanceStats, fleetStats, bookingsByStatus, monthlyRevenue });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`RentOS v2 running at http://0.0.0.0:${PORT}`);
  console.log("Login with: admin@rentcar.com / admin123");
});

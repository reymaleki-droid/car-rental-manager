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

function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      country TEXT,
      license_number TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS cars (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      year INTEGER NOT NULL,
      plate_number TEXT UNIQUE NOT NULL,
      category TEXT NOT NULL,
      daily_price REAL NOT NULL,
      min_days INTEGER DEFAULT 1,
      status TEXT DEFAULT 'available',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      car_id INTEGER NOT NULL,
      start_datetime DATETIME NOT NULL,
      end_datetime DATETIME NOT NULL,
      pickup_location TEXT,
      dropoff_location TEXT,
      total_price REAL NOT NULL,
      deposit_amount REAL DEFAULT 0,
      status TEXT DEFAULT 'active',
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
  if (!token) {
    return res.redirect("/login");
  }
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
  if (!token) {
    return res.status(401).json({ error: "Access token required" });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.admin = decoded;
    next();
  } catch (error) {
    return res.status(403).json({ error: "Invalid or expired token" });
  }
}

initializeDatabase();

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "..", "src", "views"));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "..", "src", "public")));

// API Routes
app.post("/api/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }
  const admin = db.prepare("SELECT * FROM admins WHERE email = ?").get(email) as any;
  if (!admin) {
    return res.status(401).json({ error: "Invalid credentials" });
  }
  const validPassword = bcrypt.compareSync(password, admin.password);
  if (!validPassword) {
    return res.status(401).json({ error: "Invalid credentials" });
  }
  const token = jwt.sign({ id: admin.id, email: admin.email }, JWT_SECRET, { expiresIn: "24h" });
  res.json({ token, message: "Login successful" });
});

app.post("/api/customers", authenticateAPI, (req, res) => {
  const { name, phone, email, country, license_number } = req.body;
  if (!name || !phone || !license_number) {
    return res.status(400).json({ error: "Name, phone, and license number are required" });
  }
  try {
    const result = db.prepare("INSERT INTO customers (name, phone, email, country, license_number) VALUES (?, ?, ?, ?, ?)").run(name, phone, email || null, country || null, license_number);
    const customer = db.prepare("SELECT * FROM customers WHERE id = ?").get(result.lastInsertRowid);
    res.status(201).json(customer);
  } catch (error: any) {
    res.status(500).json({ error: "Failed to create customer", details: error.message });
  }
});

app.get("/api/customers", authenticateAPI, (req, res) => {
  try {
    const customers = db.prepare("SELECT * FROM customers ORDER BY created_at DESC").all();
    res.json(customers);
  } catch (error: any) {
    res.status(500).json({ error: "Failed to fetch customers", details: error.message });
  }
});

app.post("/api/cars", authenticateAPI, (req, res) => {
  const { brand, model, year, plate_number, category, daily_price, min_days, status } = req.body;
  if (!brand || !model || !year || !plate_number || !category || !daily_price) {
    return res.status(400).json({ error: "Brand, model, year, plate number, category, and daily price are required" });
  }
  try {
    const result = db.prepare("INSERT INTO cars (brand, model, year, plate_number, category, daily_price, min_days, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(brand, model, year, plate_number, category, daily_price, min_days || 1, status || "available");
    const car = db.prepare("SELECT * FROM cars WHERE id = ?").get(result.lastInsertRowid);
    res.status(201).json(car);
  } catch (error: any) {
    if (error.message.includes("UNIQUE constraint failed")) {
      return res.status(400).json({ error: "A car with this plate number already exists" });
    }
    res.status(500).json({ error: "Failed to create car", details: error.message });
  }
});

app.get("/api/cars", authenticateAPI, (req, res) => {
  try {
    const cars = db.prepare("SELECT * FROM cars ORDER BY created_at DESC").all();
    res.json(cars);
  } catch (error: any) {
    res.status(500).json({ error: "Failed to fetch cars", details: error.message });
  }
});

app.put("/api/cars/:id", authenticateAPI, (req, res) => {
  const { brand, model, year, plate_number, category, daily_price, min_days, status } = req.body;
  try {
    const existingCar = db.prepare("SELECT * FROM cars WHERE id = ?").get(req.params.id);
    if (!existingCar) {
      return res.status(404).json({ error: "Car not found" });
    }
    db.prepare("UPDATE cars SET brand = COALESCE(?, brand), model = COALESCE(?, model), year = COALESCE(?, year), plate_number = COALESCE(?, plate_number), category = COALESCE(?, category), daily_price = COALESCE(?, daily_price), min_days = COALESCE(?, min_days), status = COALESCE(?, status) WHERE id = ?").run(brand, model, year, plate_number, category, daily_price, min_days, status, req.params.id);
    const car = db.prepare("SELECT * FROM cars WHERE id = ?").get(req.params.id);
    res.json(car);
  } catch (error: any) {
    res.status(500).json({ error: "Failed to update car", details: error.message });
  }
});

app.post("/api/bookings", authenticateAPI, (req, res) => {
  const { customer_id, car_id, start_datetime, end_datetime, pickup_location, dropoff_location, total_price, deposit_amount, status } = req.body;
  if (!customer_id || !car_id || !start_datetime || !end_datetime || total_price === undefined) {
    return res.status(400).json({ error: "Customer ID, car ID, start/end datetime, and total price are required" });
  }
  try {
    const result = db.prepare("INSERT INTO bookings (customer_id, car_id, start_datetime, end_datetime, pickup_location, dropoff_location, total_price, deposit_amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(customer_id, car_id, start_datetime, end_datetime, pickup_location || null, dropoff_location || null, total_price, deposit_amount || 0, status || "active");
    db.prepare("UPDATE cars SET status = ? WHERE id = ?").run("rented", car_id);
    const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(result.lastInsertRowid);
    res.status(201).json(booking);
  } catch (error: any) {
    res.status(500).json({ error: "Failed to create booking", details: error.message });
  }
});

app.get("/api/bookings", authenticateAPI, (req, res) => {
  try {
    const bookings = db.prepare(`
      SELECT b.*, c.name as customer_name, c.phone as customer_phone, car.brand, car.model, car.plate_number
      FROM bookings b
      LEFT JOIN customers c ON b.customer_id = c.id
      LEFT JOIN cars car ON b.car_id = car.id
      ORDER BY b.created_at DESC
    `).all();
    res.json(bookings);
  } catch (error: any) {
    res.status(500).json({ error: "Failed to fetch bookings", details: error.message });
  }
});

app.get("/api/bookings/:id", authenticateAPI, (req, res) => {
  try {
    const booking = db.prepare(`
      SELECT b.*, c.name as customer_name, c.phone as customer_phone, c.email as customer_email, c.license_number, car.brand, car.model, car.plate_number, car.category, car.daily_price
      FROM bookings b
      LEFT JOIN customers c ON b.customer_id = c.id
      LEFT JOIN cars car ON b.car_id = car.id
      WHERE b.id = ?
    `).get(req.params.id) as any;
    if (!booking) {
      return res.status(404).json({ error: "Booking not found" });
    }
    booking.damages = db.prepare("SELECT * FROM damages WHERE booking_id = ? ORDER BY created_at DESC").all(req.params.id);
    res.json(booking);
  } catch (error: any) {
    res.status(500).json({ error: "Failed to fetch booking", details: error.message });
  }
});

app.post("/api/bookings/:id/damages", authenticateAPI, (req, res) => {
  const bookingId = req.params.id;
  const { type, description, amount, photo_url, status } = req.body;
  if (!type) {
    return res.status(400).json({ error: "Damage type is required" });
  }
  try {
    const booking = db.prepare("SELECT id FROM bookings WHERE id = ?").get(bookingId);
    if (!booking) {
      return res.status(404).json({ error: "Booking not found" });
    }
    const result = db.prepare("INSERT INTO damages (booking_id, type, description, amount, photo_url, status) VALUES (?, ?, ?, ?, ?, ?)").run(bookingId, type, description || null, amount || 0, photo_url || null, status || "reported");
    const damage = db.prepare("SELECT * FROM damages WHERE id = ?").get(result.lastInsertRowid);
    res.status(201).json(damage);
  } catch (error: any) {
    res.status(500).json({ error: "Failed to create damage report", details: error.message });
  }
});

// Admin Panel Routes
app.get("/login", (req, res) => {
  res.render("login", { error: null });
});

app.post("/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.render("login", { error: "Email and password are required" });
  }
  const admin = db.prepare("SELECT * FROM admins WHERE email = ?").get(email) as any;
  if (!admin) {
    return res.render("login", { error: "Invalid credentials" });
  }
  const validPassword = bcrypt.compareSync(password, admin.password);
  if (!validPassword) {
    return res.render("login", { error: "Invalid credentials" });
  }
  const token = jwt.sign({ id: admin.id, email: admin.email }, JWT_SECRET, { expiresIn: "24h" });
  res.cookie("token", token, { httpOnly: true, maxAge: 24 * 60 * 60 * 1000 });
  res.redirect("/dashboard");
});

app.get("/logout", (req, res) => {
  res.clearCookie("token");
  res.redirect("/login");
});

app.get("/", (req, res) => {
  res.redirect("/dashboard");
});

app.get("/dashboard", authenticateToken, (req, res) => {
  const totalCars = (db.prepare("SELECT COUNT(*) as count FROM cars").get() as any).count;
  const availableCars = (db.prepare("SELECT COUNT(*) as count FROM cars WHERE status = 'available'").get() as any).count;
  const totalBookings = (db.prepare("SELECT COUNT(*) as count FROM bookings").get() as any).count;
  const activeBookings = (db.prepare("SELECT COUNT(*) as count FROM bookings WHERE status = 'active'").get() as any).count;
  const revenue = (db.prepare("SELECT COALESCE(SUM(total_price), 0) as total FROM bookings WHERE status = 'completed'").get() as any).total;
  const totalCustomers = (db.prepare("SELECT COUNT(*) as count FROM customers").get() as any).count;
  const recentBookings = db.prepare(`
    SELECT b.*, c.name as customer_name, car.brand, car.model
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    ORDER BY b.created_at DESC
    LIMIT 5
  `).all();

  res.render("dashboard", {
    stats: { totalCars, availableCars, totalBookings, activeBookings, revenue, totalCustomers },
    recentBookings
  });
});

app.get("/cars", authenticateToken, (req, res) => {
  const cars = db.prepare("SELECT * FROM cars ORDER BY created_at DESC").all();
  res.render("cars", { cars, success: req.query.success, error: req.query.error });
});

app.post("/cars/add", authenticateToken, (req, res) => {
  const { brand, model, year, plate_number, category, daily_price, min_days, status } = req.body;
  try {
    db.prepare("INSERT INTO cars (brand, model, year, plate_number, category, daily_price, min_days, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(brand, model, year, plate_number, category, daily_price, min_days || 1, status || "available");
    res.redirect("/cars?success=Car added successfully");
  } catch (error: any) {
    res.redirect("/cars?error=" + encodeURIComponent(error.message));
  }
});

app.post("/cars/edit", authenticateToken, (req, res) => {
  const { id, brand, model, year, plate_number, category, daily_price, min_days, status } = req.body;
  try {
    db.prepare("UPDATE cars SET brand = ?, model = ?, year = ?, plate_number = ?, category = ?, daily_price = ?, min_days = ?, status = ? WHERE id = ?").run(brand, model, year, plate_number, category, daily_price, min_days, status, id);
    res.redirect("/cars?success=Car updated successfully");
  } catch (error: any) {
    res.redirect("/cars?error=" + encodeURIComponent(error.message));
  }
});

app.get("/customers", authenticateToken, (req, res) => {
  const customers = db.prepare("SELECT * FROM customers ORDER BY created_at DESC").all();
  res.render("customers", { customers, success: req.query.success, error: req.query.error });
});

app.post("/customers/add", authenticateToken, (req, res) => {
  const { name, phone, email, country, license_number } = req.body;
  try {
    db.prepare("INSERT INTO customers (name, phone, email, country, license_number) VALUES (?, ?, ?, ?, ?)").run(name, phone, email || null, country || null, license_number);
    res.redirect("/customers?success=Customer added successfully");
  } catch (error: any) {
    res.redirect("/customers?error=" + encodeURIComponent(error.message));
  }
});

app.get("/bookings", authenticateToken, (req, res) => {
  const bookings = db.prepare(`
    SELECT b.*, c.name as customer_name, car.brand, car.model, car.plate_number
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    ORDER BY b.created_at DESC
  `).all();
  const customers = db.prepare("SELECT * FROM customers ORDER BY name").all();
  const availableCars = db.prepare("SELECT * FROM cars WHERE status = 'available' ORDER BY brand, model").all();
  res.render("bookings", { bookings, customers, availableCars, success: req.query.success, error: req.query.error });
});

app.post("/bookings/add", authenticateToken, (req, res) => {
  const { customer_id, car_id, start_datetime, end_datetime, pickup_location, dropoff_location, total_price, deposit_amount } = req.body;
  try {
    db.prepare("INSERT INTO bookings (customer_id, car_id, start_datetime, end_datetime, pickup_location, dropoff_location, total_price, deposit_amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')").run(customer_id, car_id, start_datetime, end_datetime, pickup_location || null, dropoff_location || null, total_price, deposit_amount || 0);
    db.prepare("UPDATE cars SET status = 'rented' WHERE id = ?").run(car_id);
    res.redirect("/bookings?success=Booking created successfully");
  } catch (error: any) {
    res.redirect("/bookings?error=" + encodeURIComponent(error.message));
  }
});

app.get("/booking/:id", authenticateToken, (req, res) => {
  const booking = db.prepare(`
    SELECT b.*, c.name as customer_name, c.phone as customer_phone, c.email as customer_email, c.license_number, car.brand, car.model, car.plate_number, car.category, car.daily_price
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    WHERE b.id = ?
  `).get(req.params.id);
  if (!booking) {
    return res.redirect("/bookings?error=Booking not found");
  }
  const damages = db.prepare("SELECT * FROM damages WHERE booking_id = ? ORDER BY created_at DESC").all(req.params.id);
  res.render("booking_detail", { booking, damages, success: req.query.success, error: req.query.error });
});

app.post("/booking/:id/status", authenticateToken, (req, res) => {
  const { status } = req.body;
  const bookingId = req.params.id;
  try {
    const booking = db.prepare("SELECT car_id FROM bookings WHERE id = ?").get(bookingId) as any;
    db.prepare("UPDATE bookings SET status = ? WHERE id = ?").run(status, bookingId);
    if (status === "completed" || status === "cancelled") {
      db.prepare("UPDATE cars SET status = 'available' WHERE id = ?").run(booking.car_id);
    }
    res.redirect("/booking/" + bookingId + "?success=Booking status updated");
  } catch (error: any) {
    res.redirect("/booking/" + bookingId + "?error=" + encodeURIComponent(error.message));
  }
});

app.post("/booking/:id/damage", authenticateToken, (req, res) => {
  const { type, description, amount, photo_url } = req.body;
  const bookingId = req.params.id;
  try {
    db.prepare("INSERT INTO damages (booking_id, type, description, amount, photo_url, status) VALUES (?, ?, ?, ?, ?, 'reported')").run(bookingId, type, description || null, amount || 0, photo_url || null);
    res.redirect("/booking/" + bookingId + "?success=Damage reported successfully");
  } catch (error: any) {
    res.redirect("/booking/" + bookingId + "?error=" + encodeURIComponent(error.message));
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`RentCar Admin running at http://0.0.0.0:${PORT}`);
  console.log("Login with: admin@rentcar.com / admin123");
});

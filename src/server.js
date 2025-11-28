import express from 'express';
import path from 'path';
import cookieParser from 'cookie-parser';
import { fileURLToPath } from 'url';
import { db, initializeDatabase } from './db.js';
import { authenticateToken } from './middleware/auth.js';

import authRoutes from './routes/auth.js';
import customersRoutes from './routes/customers.js';
import carsRoutes from './routes/cars.js';
import bookingsRoutes from './routes/bookings.js';
import damagesRoutes from './routes/damages.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

initializeDatabase();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

app.use(authRoutes);
app.use(customersRoutes);
app.use(carsRoutes);
app.use(bookingsRoutes);
app.use(damagesRoutes);

app.get('/login', (req, res) => {
  res.render('login', { error: null });
});

app.get('/', (req, res) => {
  res.redirect('/dashboard');
});

app.get('/dashboard', authenticateToken, (req, res) => {
  const totalCars = db.prepare('SELECT COUNT(*) as count FROM cars').get().count;
  const availableCars = db.prepare("SELECT COUNT(*) as count FROM cars WHERE status = 'available'").get().count;
  const totalBookings = db.prepare('SELECT COUNT(*) as count FROM bookings').get().count;
  const activeBookings = db.prepare("SELECT COUNT(*) as count FROM bookings WHERE status = 'active'").get().count;
  const revenue = db.prepare("SELECT COALESCE(SUM(total_price), 0) as total FROM bookings WHERE status = 'completed'").get().total;
  const totalCustomers = db.prepare('SELECT COUNT(*) as count FROM customers').get().count;

  const recentBookings = db.prepare(`
    SELECT 
      b.*,
      c.name as customer_name,
      car.brand,
      car.model
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    ORDER BY b.created_at DESC
    LIMIT 5
  `).all();

  res.render('dashboard', {
    stats: {
      totalCars,
      availableCars,
      totalBookings,
      activeBookings,
      revenue,
      totalCustomers
    },
    recentBookings
  });
});

app.get('/cars', authenticateToken, (req, res) => {
  const cars = db.prepare('SELECT * FROM cars ORDER BY created_at DESC').all();
  res.render('cars', { cars, success: req.query.success, error: req.query.error });
});

app.post('/cars/add', authenticateToken, (req, res) => {
  const { brand, model, year, plate_number, category, daily_price, min_days, status } = req.body;

  try {
    db.prepare(`
      INSERT INTO cars (brand, model, year, plate_number, category, daily_price, min_days, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(brand, model, year, plate_number, category, daily_price, min_days || 1, status || 'available');

    res.redirect('/cars?success=Car added successfully');
  } catch (error) {
    res.redirect('/cars?error=' + encodeURIComponent(error.message));
  }
});

app.post('/cars/edit', authenticateToken, (req, res) => {
  const { id, brand, model, year, plate_number, category, daily_price, min_days, status } = req.body;

  try {
    db.prepare(`
      UPDATE cars SET brand = ?, model = ?, year = ?, plate_number = ?, category = ?, daily_price = ?, min_days = ?, status = ?
      WHERE id = ?
    `).run(brand, model, year, plate_number, category, daily_price, min_days, status, id);

    res.redirect('/cars?success=Car updated successfully');
  } catch (error) {
    res.redirect('/cars?error=' + encodeURIComponent(error.message));
  }
});

app.get('/customers', authenticateToken, (req, res) => {
  const customers = db.prepare('SELECT * FROM customers ORDER BY created_at DESC').all();
  res.render('customers', { customers, success: req.query.success, error: req.query.error });
});

app.post('/customers/add', authenticateToken, (req, res) => {
  const { name, phone, email, country, license_number } = req.body;

  try {
    db.prepare(`
      INSERT INTO customers (name, phone, email, country, license_number)
      VALUES (?, ?, ?, ?, ?)
    `).run(name, phone, email || null, country || null, license_number);

    res.redirect('/customers?success=Customer added successfully');
  } catch (error) {
    res.redirect('/customers?error=' + encodeURIComponent(error.message));
  }
});

app.get('/bookings', authenticateToken, (req, res) => {
  const bookings = db.prepare(`
    SELECT 
      b.*,
      c.name as customer_name,
      car.brand,
      car.model,
      car.plate_number
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    ORDER BY b.created_at DESC
  `).all();

  const customers = db.prepare('SELECT * FROM customers ORDER BY name').all();
  const availableCars = db.prepare("SELECT * FROM cars WHERE status = 'available' ORDER BY brand, model").all();

  res.render('bookings', { bookings, customers, availableCars, success: req.query.success, error: req.query.error });
});

app.post('/bookings/add', authenticateToken, (req, res) => {
  const { customer_id, car_id, start_datetime, end_datetime, pickup_location, dropoff_location, total_price, deposit_amount } = req.body;

  try {
    db.prepare(`
      INSERT INTO bookings (customer_id, car_id, start_datetime, end_datetime, pickup_location, dropoff_location, total_price, deposit_amount, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `).run(customer_id, car_id, start_datetime, end_datetime, pickup_location || null, dropoff_location || null, total_price, deposit_amount || 0);

    db.prepare("UPDATE cars SET status = 'rented' WHERE id = ?").run(car_id);

    res.redirect('/bookings?success=Booking created successfully');
  } catch (error) {
    res.redirect('/bookings?error=' + encodeURIComponent(error.message));
  }
});

app.get('/booking/:id', authenticateToken, (req, res) => {
  const booking = db.prepare(`
    SELECT 
      b.*,
      c.name as customer_name,
      c.phone as customer_phone,
      c.email as customer_email,
      c.license_number,
      car.brand,
      car.model,
      car.plate_number,
      car.category,
      car.daily_price
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    WHERE b.id = ?
  `).get(req.params.id);

  if (!booking) {
    return res.redirect('/bookings?error=Booking not found');
  }

  const damages = db.prepare('SELECT * FROM damages WHERE booking_id = ? ORDER BY created_at DESC').all(req.params.id);

  res.render('booking_detail', { booking, damages, success: req.query.success, error: req.query.error });
});

app.post('/booking/:id/status', authenticateToken, (req, res) => {
  const { status } = req.body;
  const bookingId = req.params.id;

  try {
    const booking = db.prepare('SELECT car_id FROM bookings WHERE id = ?').get(bookingId);
    
    db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(status, bookingId);

    if (status === 'completed' || status === 'cancelled') {
      db.prepare("UPDATE cars SET status = 'available' WHERE id = ?").run(booking.car_id);
    }

    res.redirect('/booking/' + bookingId + '?success=Booking status updated');
  } catch (error) {
    res.redirect('/booking/' + bookingId + '?error=' + encodeURIComponent(error.message));
  }
});

app.post('/booking/:id/damage', authenticateToken, (req, res) => {
  const { type, description, amount, photo_url } = req.body;
  const bookingId = req.params.id;

  try {
    db.prepare(`
      INSERT INTO damages (booking_id, type, description, amount, photo_url, status)
      VALUES (?, ?, ?, ?, ?, 'reported')
    `).run(bookingId, type, description || null, amount || 0, photo_url || null);

    res.redirect('/booking/' + bookingId + '?success=Damage reported successfully');
  } catch (error) {
    res.redirect('/booking/' + bookingId + '?error=' + encodeURIComponent(error.message));
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`RentCar Admin running at http://0.0.0.0:${PORT}`);
  console.log('Login with: admin@rentcar.com / admin123');
});

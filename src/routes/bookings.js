import express from 'express';
import { db } from '../db.js';
import { authenticateAPI } from '../middleware/auth.js';

const router = express.Router();

router.post('/api/bookings', authenticateAPI, (req, res) => {
  const { customer_id, car_id, start_datetime, end_datetime, pickup_location, dropoff_location, total_price, deposit_amount, status } = req.body;

  if (!customer_id || !car_id || !start_datetime || !end_datetime || total_price === undefined) {
    return res.status(400).json({ error: 'Customer ID, car ID, start/end datetime, and total price are required' });
  }

  try {
    const customer = db.prepare('SELECT id FROM customers WHERE id = ?').get(customer_id);
    if (!customer) {
      return res.status(400).json({ error: 'Customer not found' });
    }

    const car = db.prepare('SELECT id, status FROM cars WHERE id = ?').get(car_id);
    if (!car) {
      return res.status(400).json({ error: 'Car not found' });
    }

    const result = db.prepare(`
      INSERT INTO bookings (customer_id, car_id, start_datetime, end_datetime, pickup_location, dropoff_location, total_price, deposit_amount, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(customer_id, car_id, start_datetime, end_datetime, pickup_location || null, dropoff_location || null, total_price, deposit_amount || 0, status || 'active');

    db.prepare('UPDATE cars SET status = ? WHERE id = ?').run('rented', car_id);

    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(booking);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create booking', details: error.message });
  }
});

router.get('/api/bookings', authenticateAPI, (req, res) => {
  try {
    const { status, customer_id, car_id } = req.query;
    let query = `
      SELECT 
        b.*,
        c.name as customer_name,
        c.phone as customer_phone,
        car.brand,
        car.model,
        car.plate_number
      FROM bookings b
      LEFT JOIN customers c ON b.customer_id = c.id
      LEFT JOIN cars car ON b.car_id = car.id
    `;
    const params = [];
    const conditions = [];

    if (status) {
      conditions.push('b.status = ?');
      params.push(status);
    }
    if (customer_id) {
      conditions.push('b.customer_id = ?');
      params.push(customer_id);
    }
    if (car_id) {
      conditions.push('b.car_id = ?');
      params.push(car_id);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }
    query += ' ORDER BY b.created_at DESC';

    const bookings = db.prepare(query).all(...params);
    res.json(bookings);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch bookings', details: error.message });
  }
});

router.get('/api/bookings/:id', authenticateAPI, (req, res) => {
  try {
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
      return res.status(404).json({ error: 'Booking not found' });
    }

    const damages = db.prepare('SELECT * FROM damages WHERE booking_id = ? ORDER BY created_at DESC').all(req.params.id);
    booking.damages = damages;

    res.json(booking);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch booking', details: error.message });
  }
});

router.put('/api/bookings/:id', authenticateAPI, (req, res) => {
  const { status, pickup_location, dropoff_location, total_price, deposit_amount } = req.body;

  try {
    const existingBooking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
    if (!existingBooking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    db.prepare(`
      UPDATE bookings SET
        status = COALESCE(?, status),
        pickup_location = COALESCE(?, pickup_location),
        dropoff_location = COALESCE(?, dropoff_location),
        total_price = COALESCE(?, total_price),
        deposit_amount = COALESCE(?, deposit_amount)
      WHERE id = ?
    `).run(status, pickup_location, dropoff_location, total_price, deposit_amount, req.params.id);

    if (status === 'completed' || status === 'cancelled') {
      db.prepare('UPDATE cars SET status = ? WHERE id = ?').run('available', existingBooking.car_id);
    }

    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
    res.json(booking);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update booking', details: error.message });
  }
});

export default router;

import express from 'express';
import { db } from '../db.js';
import { authenticateAPI } from '../middleware/auth.js';

const router = express.Router();

router.post('/api/cars', authenticateAPI, (req, res) => {
  const { brand, model, year, plate_number, category, daily_price, min_days, status } = req.body;

  if (!brand || !model || !year || !plate_number || !category || !daily_price) {
    return res.status(400).json({ error: 'Brand, model, year, plate number, category, and daily price are required' });
  }

  try {
    const result = db.prepare(`
      INSERT INTO cars (brand, model, year, plate_number, category, daily_price, min_days, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(brand, model, year, plate_number, category, daily_price, min_days || 1, status || 'available');

    const car = db.prepare('SELECT * FROM cars WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(car);
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: 'A car with this plate number already exists' });
    }
    res.status(500).json({ error: 'Failed to create car', details: error.message });
  }
});

router.get('/api/cars', authenticateAPI, (req, res) => {
  try {
    const { status, category } = req.query;
    let query = 'SELECT * FROM cars';
    const params = [];
    const conditions = [];

    if (status) {
      conditions.push('status = ?');
      params.push(status);
    }
    if (category) {
      conditions.push('category = ?');
      params.push(category);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }
    query += ' ORDER BY created_at DESC';

    const cars = db.prepare(query).all(...params);
    res.json(cars);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch cars', details: error.message });
  }
});

router.get('/api/cars/:id', authenticateAPI, (req, res) => {
  try {
    const car = db.prepare('SELECT * FROM cars WHERE id = ?').get(req.params.id);
    if (!car) {
      return res.status(404).json({ error: 'Car not found' });
    }
    res.json(car);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch car', details: error.message });
  }
});

router.put('/api/cars/:id', authenticateAPI, (req, res) => {
  const { brand, model, year, plate_number, category, daily_price, min_days, status } = req.body;

  try {
    const existingCar = db.prepare('SELECT * FROM cars WHERE id = ?').get(req.params.id);
    if (!existingCar) {
      return res.status(404).json({ error: 'Car not found' });
    }

    db.prepare(`
      UPDATE cars SET
        brand = COALESCE(?, brand),
        model = COALESCE(?, model),
        year = COALESCE(?, year),
        plate_number = COALESCE(?, plate_number),
        category = COALESCE(?, category),
        daily_price = COALESCE(?, daily_price),
        min_days = COALESCE(?, min_days),
        status = COALESCE(?, status)
      WHERE id = ?
    `).run(brand, model, year, plate_number, category, daily_price, min_days, status, req.params.id);

    const car = db.prepare('SELECT * FROM cars WHERE id = ?').get(req.params.id);
    res.json(car);
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: 'A car with this plate number already exists' });
    }
    res.status(500).json({ error: 'Failed to update car', details: error.message });
  }
});

export default router;

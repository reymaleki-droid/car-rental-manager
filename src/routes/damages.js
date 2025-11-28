import express from 'express';
import { db } from '../db.js';
import { authenticateAPI } from '../middleware/auth.js';

const router = express.Router();

router.post('/api/bookings/:id/damages', authenticateAPI, (req, res) => {
  const bookingId = req.params.id;
  const { type, description, amount, photo_url, status } = req.body;

  if (!type) {
    return res.status(400).json({ error: 'Damage type is required' });
  }

  try {
    const booking = db.prepare('SELECT id FROM bookings WHERE id = ?').get(bookingId);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const result = db.prepare(`
      INSERT INTO damages (booking_id, type, description, amount, photo_url, status)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(bookingId, type, description || null, amount || 0, photo_url || null, status || 'reported');

    const damage = db.prepare('SELECT * FROM damages WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(damage);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create damage report', details: error.message });
  }
});

router.get('/api/bookings/:id/damages', authenticateAPI, (req, res) => {
  const bookingId = req.params.id;

  try {
    const booking = db.prepare('SELECT id FROM bookings WHERE id = ?').get(bookingId);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const damages = db.prepare('SELECT * FROM damages WHERE booking_id = ? ORDER BY created_at DESC').all(bookingId);
    res.json(damages);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch damages', details: error.message });
  }
});

router.put('/api/damages/:id', authenticateAPI, (req, res) => {
  const { type, description, amount, photo_url, status } = req.body;

  try {
    const existingDamage = db.prepare('SELECT * FROM damages WHERE id = ?').get(req.params.id);
    if (!existingDamage) {
      return res.status(404).json({ error: 'Damage report not found' });
    }

    db.prepare(`
      UPDATE damages SET
        type = COALESCE(?, type),
        description = COALESCE(?, description),
        amount = COALESCE(?, amount),
        photo_url = COALESCE(?, photo_url),
        status = COALESCE(?, status)
      WHERE id = ?
    `).run(type, description, amount, photo_url, status, req.params.id);

    const damage = db.prepare('SELECT * FROM damages WHERE id = ?').get(req.params.id);
    res.json(damage);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update damage report', details: error.message });
  }
});

export default router;

import express from 'express';
import { db } from '../db.js';
import { authenticateAPI } from '../middleware/auth.js';

const router = express.Router();

router.post('/api/customers', authenticateAPI, (req, res) => {
  const { name, phone, email, country, license_number } = req.body;

  if (!name || !phone || !license_number) {
    return res.status(400).json({ error: 'Name, phone, and license number are required' });
  }

  try {
    const result = db.prepare(`
      INSERT INTO customers (name, phone, email, country, license_number)
      VALUES (?, ?, ?, ?, ?)
    `).run(name, phone, email || null, country || null, license_number);

    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(customer);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create customer', details: error.message });
  }
});

router.get('/api/customers', authenticateAPI, (req, res) => {
  try {
    const customers = db.prepare('SELECT * FROM customers ORDER BY created_at DESC').all();
    res.json(customers);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch customers', details: error.message });
  }
});

router.get('/api/customers/:id', authenticateAPI, (req, res) => {
  try {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    res.json(customer);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch customer', details: error.message });
  }
});

export default router;

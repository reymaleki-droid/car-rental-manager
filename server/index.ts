import express from "express";
import path from "path";
import cookieParser from "cookie-parser";
import { fileURLToPath } from "url";
import fs from "fs";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { PNG } from "pngjs";

// Handle both ESM and CJS environments
let __filename: string;
let __dirname: string;

if (typeof import.meta !== 'undefined' && import.meta.url) {
  // ESM environment
  __filename = fileURLToPath(import.meta.url);
  __dirname = path.dirname(__filename);
} else {
  // CJS environment - fallback to process.cwd()
  __dirname = process.cwd();
  __filename = path.join(__dirname, 'index.cjs');
}

// Load translations - always relative to project root
const localesPath = path.join(process.cwd(), "src", "locales");
const defaultLocale = 'en';
const translations: Record<string, any> = {};

try {
  const enPath = path.join(localesPath, "en.json");
  const arPath = path.join(localesPath, "ar.json");
  if (fs.existsSync(enPath)) translations.en = JSON.parse(fs.readFileSync(enPath, 'utf-8'));
  if (fs.existsSync(arPath)) translations.ar = JSON.parse(fs.readFileSync(arPath, 'utf-8'));
  console.log(`Translations loaded from: ${localesPath}`);
} catch (err) {
  console.log("Translations not loaded:", err);
  translations.en = {};
}

function t(key: string, locale: string = defaultLocale): string {
  const keys = key.split('.');
  let value: any = translations[locale] || translations[defaultLocale] || {};
  
  for (const k of keys) {
    if (value && typeof value === 'object' && k in value) {
      value = value[k];
    } else {
      return key;
    }
  }
  
  return typeof value === 'string' ? value : key;
}

const app = express();
const PORT = parseInt(process.env.PORT || "5000", 10);
const JWT_SECRET = process.env.JWT_SECRET || "rentcar-secret-key-change-in-production";

// Database path - configurable for Docker deployment
const dbPath = process.env.DATABASE_PATH || path.join(__dirname, "..", "rentcar.db");
const db = new Database(dbPath);
db.pragma("foreign_keys = ON");
db.pragma("encoding = 'UTF-8'");
console.log(`Database initialized at: ${dbPath}`);
console.log(`Database encoding: UTF-8`);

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

  // Customer migrations
  renameColumnIfExists('customers', 'name', 'full_name');
  addColumnIfMissing('customers', 'full_name', 'TEXT', "'Unknown'");
  addColumnIfMissing('customers', 'license_country', 'TEXT', 'NULL');
  addColumnIfMissing('customers', 'license_expiry', 'DATE', 'NULL');
  addColumnIfMissing('customers', 'passport_number', 'TEXT', 'NULL');
  addColumnIfMissing('customers', 'passport_expiry', 'DATE', 'NULL');
  addColumnIfMissing('customers', 'emirates_id_number', 'TEXT', 'NULL');
  addColumnIfMissing('customers', 'emirates_id_expiry', 'DATE', 'NULL');
  addColumnIfMissing('customers', 'residency_status', 'TEXT', 'NULL');
  addColumnIfMissing('customers', 'license_type', 'TEXT', 'NULL');
  addColumnIfMissing('customers', 'nationality', 'TEXT', 'NULL');
  addColumnIfMissing('customers', 'date_of_birth', 'DATE', 'NULL');
  addColumnIfMissing('customers', 'address', 'TEXT', 'NULL');
  addColumnIfMissing('customers', 'company_name', 'TEXT', 'NULL');
  addColumnIfMissing('customers', 'is_corporate', 'INTEGER', '0');
  addColumnIfMissing('customers', 'document_url', 'TEXT', 'NULL');
  addColumnIfMissing('customers', 'risk_score', 'INTEGER', '0');
  addColumnIfMissing('customers', 'total_bookings', 'INTEGER', '0');
  addColumnIfMissing('customers', 'total_revenue', 'REAL', '0');
  addColumnIfMissing('customers', 'notes', 'TEXT', 'NULL');
  addColumnIfMissing('customers', 'is_blacklisted', 'INTEGER', '0');
  addColumnIfMissing('customers', 'tags', 'TEXT', 'NULL');

  // Booking migrations
  addColumnIfMissing('bookings', 'booking_number', 'TEXT', 'NULL');
  addColumnIfMissing('bookings', 'branch_id', 'INTEGER', 'NULL');
  addColumnIfMissing('bookings', 'pickup_branch_id', 'INTEGER', 'NULL');
  addColumnIfMissing('bookings', 'dropoff_branch_id', 'INTEGER', 'NULL');
  addColumnIfMissing('bookings', 'actual_pickup_datetime', 'DATETIME', 'NULL');
  addColumnIfMissing('bookings', 'actual_return_datetime', 'DATETIME', 'NULL');
  addColumnIfMissing('bookings', 'pickup_odometer', 'INTEGER', 'NULL');
  addColumnIfMissing('bookings', 'return_odometer', 'INTEGER', 'NULL');
  addColumnIfMissing('bookings', 'pickup_fuel_level', 'INTEGER', 'NULL');
  addColumnIfMissing('bookings', 'return_fuel_level', 'INTEGER', 'NULL');
  addColumnIfMissing('bookings', 'contract_html', 'TEXT', 'NULL');
  addColumnIfMissing('bookings', 'base_daily_price', 'REAL', '0');
  addColumnIfMissing('bookings', 'total_days', 'INTEGER', 'NULL');
  addColumnIfMissing('bookings', 'subtotal', 'REAL', '0');
  addColumnIfMissing('bookings', 'discount_amount', 'REAL', '0');
  addColumnIfMissing('bookings', 'addon_total', 'REAL', '0');
  addColumnIfMissing('bookings', 'tax_amount', 'REAL', '0');
  addColumnIfMissing('bookings', 'deposit_amount', 'REAL', '0');
  addColumnIfMissing('bookings', 'deposit_status', 'TEXT', "'pending'");
  addColumnIfMissing('bookings', 'insurance_package', 'TEXT', "'BASIC'");
  addColumnIfMissing('bookings', 'excess_amount', 'REAL', '0');
  addColumnIfMissing('bookings', 'extra_km_charge', 'REAL', '0');
  addColumnIfMissing('bookings', 'refuel_charge', 'REAL', '0');
  addColumnIfMissing('bookings', 'toll_charges', 'REAL', '0');
  addColumnIfMissing('bookings', 'payment_status', 'TEXT', "'pending'");
  addColumnIfMissing('bookings', 'amount_paid', 'REAL', '0');
  addColumnIfMissing('bookings', 'balance_due', 'REAL', '0');
  addColumnIfMissing('bookings', 'voucher_code', 'TEXT', 'NULL');
  addColumnIfMissing('bookings', 'voucher_discount', 'REAL', '0');
  addColumnIfMissing('bookings', 'sales_channel', 'TEXT', "'walk-in'");
  addColumnIfMissing('bookings', 'rate_type', 'TEXT', "'daily'");
  addColumnIfMissing('bookings', 'is_non_revenue', 'INTEGER', '0');
  addColumnIfMissing('bookings', 'non_revenue_reason', 'TEXT', 'NULL');
  addColumnIfMissing('bookings', 'contract_signed', 'INTEGER', '0');
  addColumnIfMissing('bookings', 'signature_data', 'TEXT', 'NULL');
  addColumnIfMissing('bookings', 'signed_at', 'TEXT', 'NULL');
  addColumnIfMissing('bookings', 'signed_by', 'TEXT', 'NULL');
  addColumnIfMissing('bookings', 'witnessed_by', 'TEXT', 'NULL');
  addColumnIfMissing('bookings', 'customer_signature', 'TEXT', 'NULL');
  addColumnIfMissing('bookings', 'notes', 'TEXT', 'NULL');
  addColumnIfMissing('bookings', 'internal_notes', 'TEXT', 'NULL');
  addColumnIfMissing('bookings', 'created_by', 'INTEGER', 'NULL');
  addColumnIfMissing('bookings', 'updated_by', 'INTEGER', 'NULL');
  addColumnIfMissing('bookings', 'updated_at', 'DATETIME', 'NULL');

  // Car migrations
  addColumnIfMissing('cars', 'branch_id', 'INTEGER', 'NULL');
  addColumnIfMissing('cars', 'vin_number', 'TEXT', 'NULL');
  addColumnIfMissing('cars', 'color', 'TEXT', 'NULL');
  addColumnIfMissing('cars', 'seats', 'INTEGER', '5');
  addColumnIfMissing('cars', 'transmission', 'TEXT', "'automatic'");
  addColumnIfMissing('cars', 'fuel_type', 'TEXT', "'petrol'");
  addColumnIfMissing('cars', 'engine_size', 'TEXT', 'NULL');
  addColumnIfMissing('cars', 'weekly_rate', 'REAL', 'NULL');
  addColumnIfMissing('cars', 'monthly_rate', 'REAL', 'NULL');
  addColumnIfMissing('cars', 'deposit_amount', 'REAL', '0');
  addColumnIfMissing('cars', 'purchase_date', 'DATE', 'NULL');
  addColumnIfMissing('cars', 'purchase_price', 'REAL', 'NULL');
  addColumnIfMissing('cars', 'current_odometer', 'INTEGER', '0');
  addColumnIfMissing('cars', 'last_odometer_update', 'DATETIME', 'NULL');
  addColumnIfMissing('cars', 'insurance_company', 'TEXT', 'NULL');
  addColumnIfMissing('cars', 'insurance_policy', 'TEXT', 'NULL');
  addColumnIfMissing('cars', 'insurance_expiry', 'DATE', 'NULL');
  addColumnIfMissing('cars', 'registration_expiry', 'DATE', 'NULL');
  addColumnIfMissing('cars', 'next_service_date', 'DATE', 'NULL');
  addColumnIfMissing('cars', 'next_service_odometer', 'INTEGER', 'NULL');
  addColumnIfMissing('cars', 'depreciation_rate', 'REAL', '0');
  addColumnIfMissing('cars', 'current_value', 'REAL', 'NULL');
  addColumnIfMissing('cars', 'notes', 'TEXT', 'NULL');
  addColumnIfMissing('cars', 'is_active', 'INTEGER', '1');

  // Admin migrations
  addColumnIfMissing('admins', 'full_name', 'TEXT', 'NULL');
  addColumnIfMissing('admins', 'role_id', 'INTEGER', '1');
  addColumnIfMissing('admins', 'branch_id', 'INTEGER', 'NULL');
  addColumnIfMissing('admins', 'avatar_url', 'TEXT', 'NULL');
  addColumnIfMissing('admins', 'is_active', 'INTEGER', '1');
  addColumnIfMissing('admins', 'last_login', 'DATETIME', 'NULL');

  // Branch migrations
  addColumnIfMissing('branches', 'phone', 'TEXT', 'NULL');
  addColumnIfMissing('branches', 'email', 'TEXT', 'NULL');
  addColumnIfMissing('branches', 'manager_id', 'INTEGER', 'NULL');
  addColumnIfMissing('branches', 'timezone', 'TEXT', "'Asia/Dubai'");
  addColumnIfMissing('branches', 'currency', 'TEXT', "'AED'");
  addColumnIfMissing('branches', 'is_active', 'INTEGER', '1');

  // Maintenance migrations
  addColumnIfMissing('maintenance', 'priority', 'TEXT', "'normal'");
  addColumnIfMissing('maintenance', 'started_date', 'TEXT', 'NULL');
  addColumnIfMissing('maintenance', 'odometer_at_service', 'INTEGER', 'NULL');
  addColumnIfMissing('maintenance', 'labor_cost', 'REAL', '0');
  addColumnIfMissing('maintenance', 'parts_cost', 'REAL', '0');
  addColumnIfMissing('maintenance', 'external_cost', 'REAL', '0');
  addColumnIfMissing('maintenance', 'total_cost', 'REAL', '0');
  addColumnIfMissing('maintenance', 'vendor_name', 'TEXT', 'NULL');
  addColumnIfMissing('maintenance', 'invoice_number', 'TEXT', 'NULL');
  addColumnIfMissing('maintenance', 'invoice_url', 'TEXT', 'NULL');
  addColumnIfMissing('maintenance', 'downtime_hours', 'REAL', '0');
  addColumnIfMissing('maintenance', 'created_by', 'INTEGER', 'NULL');
  addColumnIfMissing('maintenance', 'completed_by', 'INTEGER', 'NULL');

  // Fines migrations
  addColumnIfMissing('fines', 'fine_reference', 'TEXT', 'NULL');
  addColumnIfMissing('fines', 'violation_location', 'TEXT', 'NULL');
  addColumnIfMissing('fines', 'surcharge_amount', 'REAL', '0');
  addColumnIfMissing('fines', 'surcharge_applied_at', 'DATETIME', 'NULL');
  addColumnIfMissing('fines', 'total_amount', 'REAL', 'NULL');
  addColumnIfMissing('fines', 'payment_date', 'DATE', 'NULL');
  addColumnIfMissing('fines', 'payment_reference', 'TEXT', 'NULL');
  addColumnIfMissing('fines', 'notes', 'TEXT', 'NULL');
  addColumnIfMissing('fines', 'notified_customer', 'INTEGER', '0');
  addColumnIfMissing('fines', 'created_by', 'INTEGER', 'NULL');

  // Damages migrations - fix booking_id to be nullable
  try {
    // Check if damages table needs to be recreated (booking_id should be nullable)
    const tableInfo = db.prepare("PRAGMA table_info(damages)").all() as any[];
    const bookingIdCol = tableInfo.find((c: any) => c.name === 'booking_id');
    if (bookingIdCol && bookingIdCol.notnull === 1) {
      console.log("Migrating damages table to allow NULL booking_id...");
      // Backup and recreate
      db.exec(`
        CREATE TABLE IF NOT EXISTS damages_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          booking_id INTEGER,
          car_id INTEGER NOT NULL,
          inspection_id INTEGER,
          type TEXT NOT NULL,
          location TEXT,
          severity TEXT DEFAULT 'minor',
          description TEXT,
          repair_cost_estimate REAL DEFAULT 0,
          actual_repair_cost REAL,
          photo_url TEXT,
          annotation_data TEXT,
          customer_acknowledged INTEGER DEFAULT 0,
          customer_signature TEXT,
          status TEXT DEFAULT 'reported',
          linked_maintenance_id INTEGER,
          resolved_at DATETIME,
          resolved_by INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (booking_id) REFERENCES bookings(id),
          FOREIGN KEY (car_id) REFERENCES cars(id),
          FOREIGN KEY (inspection_id) REFERENCES inspections(id)
        );
        INSERT INTO damages_new SELECT * FROM damages;
        DROP TABLE damages;
        ALTER TABLE damages_new RENAME TO damages;
      `);
      console.log("Damages table migrated successfully");
    }
  } catch (e) {
    console.log("Damages migration skipped or already applied");
  }

  addColumnIfMissing('damages', 'car_id', 'INTEGER', 'NULL');
  addColumnIfMissing('damages', 'inspection_id', 'INTEGER', 'NULL');
  addColumnIfMissing('damages', 'location', 'TEXT', 'NULL');
  addColumnIfMissing('damages', 'severity', 'TEXT', "'minor'");
  addColumnIfMissing('damages', 'repair_cost_estimate', 'REAL', '0');
  addColumnIfMissing('damages', 'actual_repair_cost', 'REAL', 'NULL');
  addColumnIfMissing('damages', 'annotation_data', 'TEXT', 'NULL');
  addColumnIfMissing('damages', 'customer_acknowledged', 'INTEGER', '0');
  addColumnIfMissing('damages', 'customer_signature', 'TEXT', 'NULL');
  addColumnIfMissing('damages', 'linked_maintenance_id', 'INTEGER', 'NULL');
  addColumnIfMissing('damages', 'resolved_at', 'DATETIME', 'NULL');
  addColumnIfMissing('damages', 'resolved_by', 'INTEGER', 'NULL');

  // Rate tables migrations
  addColumnIfMissing('rate_tables', 'name', 'TEXT', 'NULL');
  addColumnIfMissing('rate_tables', 'car_id', 'INTEGER', 'NULL');
  addColumnIfMissing('rate_tables', 'rate_type', 'TEXT', "'daily'");
  addColumnIfMissing('rate_tables', 'max_days', 'INTEGER', 'NULL');
  addColumnIfMissing('rate_tables', 'weekly_rate', 'REAL', 'NULL');
  addColumnIfMissing('rate_tables', 'monthly_rate', 'REAL', 'NULL');
  addColumnIfMissing('rate_tables', 'weekend_multiplier', 'REAL', '1.0');
  addColumnIfMissing('rate_tables', 'priority', 'INTEGER', '0');
  addColumnIfMissing('rate_tables', 'valid_from', 'DATE', 'NULL');
  addColumnIfMissing('rate_tables', 'valid_until', 'DATE', 'NULL');

  console.log("Migrations completed");
}

function initializeDatabase() {
  db.exec(`
    -- ==================== CORE TABLES ====================
    
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      full_name TEXT,
      role_id INTEGER DEFAULT 1,
      branch_id INTEGER,
      avatar_url TEXT,
      is_active INTEGER DEFAULT 1,
      last_login DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      description TEXT,
      permissions TEXT,
      is_system INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      old_values TEXT,
      new_values TEXT,
      ip_address TEXT,
      user_agent TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT UNIQUE NOT NULL,
      value TEXT,
      category TEXT DEFAULT 'general',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- ==================== BRANCHES ====================
    
    CREATE TABLE IF NOT EXISTS branches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      city TEXT NOT NULL,
      address TEXT,
      phone TEXT,
      email TEXT,
      manager_id INTEGER,
      timezone TEXT DEFAULT 'Asia/Dubai',
      currency TEXT DEFAULT 'AED',
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- ==================== CUSTOMERS & CRM ====================
    
    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      license_number TEXT NOT NULL,
      license_country TEXT,
      license_expiry DATE,
      license_type TEXT,
      passport_number TEXT,
      passport_expiry DATE,
      emirates_id_number TEXT,
      emirates_id_expiry DATE,
      residency_status TEXT,
      nationality TEXT,
      date_of_birth DATE,
      address TEXT,
      company_name TEXT,
      is_corporate INTEGER DEFAULT 0,
      document_url TEXT,
      risk_score INTEGER DEFAULT 0,
      total_bookings INTEGER DEFAULT 0,
      total_revenue REAL DEFAULT 0,
      notes TEXT,
      is_blacklisted INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS customer_tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      tag TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS customer_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      document_type TEXT NOT NULL,
      document_number TEXT,
      document_url TEXT,
      expiry_date DATE,
      is_verified INTEGER DEFAULT 0,
      verified_by INTEGER,
      verified_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS customer_timeline (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      event_title TEXT NOT NULL,
      event_description TEXT,
      related_entity_type TEXT,
      related_entity_id INTEGER,
      created_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS customer_communications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      channel TEXT NOT NULL,
      direction TEXT NOT NULL,
      subject TEXT,
      content TEXT,
      status TEXT DEFAULT 'sent',
      sent_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    -- ==================== FLEET MANAGEMENT ====================
    
    CREATE TABLE IF NOT EXISTS cars (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branch_id INTEGER REFERENCES branches(id),
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      year INTEGER NOT NULL,
      plate_number TEXT UNIQUE NOT NULL,
      vin_number TEXT,
      category TEXT NOT NULL,
      color TEXT,
      seats INTEGER DEFAULT 5,
      transmission TEXT DEFAULT 'automatic',
      fuel_type TEXT DEFAULT 'petrol',
      engine_size TEXT,
      daily_base_price REAL NOT NULL,
      weekly_rate REAL,
      monthly_rate REAL,
      deposit_amount REAL DEFAULT 0,
      purchase_date DATE,
      purchase_price REAL,
      current_odometer INTEGER DEFAULT 0,
      last_odometer_update DATETIME,
      insurance_company TEXT,
      insurance_policy TEXT,
      insurance_expiry DATE,
      registration_expiry DATE,
      next_service_date DATE,
      next_service_odometer INTEGER,
      depreciation_rate REAL DEFAULT 0,
      current_value REAL,
      status TEXT DEFAULT 'AVAILABLE',
      notes TEXT,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS vehicle_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_id INTEGER NOT NULL,
      document_type TEXT NOT NULL,
      document_number TEXT,
      document_url TEXT,
      issue_date DATE,
      expiry_date DATE,
      reminder_sent INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (car_id) REFERENCES cars(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS odometer_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_id INTEGER NOT NULL,
      reading INTEGER NOT NULL,
      source TEXT DEFAULT 'manual',
      recorded_by INTEGER,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (car_id) REFERENCES cars(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS vehicle_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_id INTEGER NOT NULL,
      photo_url TEXT NOT NULL,
      photo_type TEXT DEFAULT 'general',
      caption TEXT,
      is_primary INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (car_id) REFERENCES cars(id) ON DELETE CASCADE
    );

    -- ==================== MAINTENANCE & WORKSHOP ====================
    
    CREATE TABLE IF NOT EXISTS maintenance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      priority TEXT DEFAULT 'normal',
      status TEXT DEFAULT 'PLANNED',
      scheduled_date TEXT,
      started_date TEXT,
      completed_date TEXT,
      odometer_at_service INTEGER,
      labor_cost REAL DEFAULT 0,
      parts_cost REAL DEFAULT 0,
      external_cost REAL DEFAULT 0,
      total_cost REAL DEFAULT 0,
      vendor_name TEXT,
      invoice_number TEXT,
      invoice_url TEXT,
      notes TEXT,
      downtime_hours REAL DEFAULT 0,
      created_by INTEGER,
      completed_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (car_id) REFERENCES cars(id)
    );

    CREATE TABLE IF NOT EXISTS maintenance_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      maintenance_id INTEGER NOT NULL,
      task_name TEXT NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'pending',
      estimated_hours REAL,
      actual_hours REAL,
      technician_id INTEGER,
      completed_at DATETIME,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (maintenance_id) REFERENCES maintenance(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS maintenance_parts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      maintenance_id INTEGER NOT NULL,
      part_name TEXT NOT NULL,
      part_number TEXT,
      quantity INTEGER DEFAULT 1,
      unit_cost REAL DEFAULT 0,
      total_cost REAL DEFAULT 0,
      vendor TEXT,
      warranty_until DATE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (maintenance_id) REFERENCES maintenance(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS preventive_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_id INTEGER,
      car_category TEXT,
      service_type TEXT NOT NULL,
      interval_days INTEGER,
      interval_km INTEGER,
      estimated_cost REAL,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (car_id) REFERENCES cars(id) ON DELETE SET NULL
    );

    -- ==================== INSPECTIONS & DAMAGE ====================
    
    CREATE TABLE IF NOT EXISTS inspections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER,
      car_id INTEGER NOT NULL,
      inspection_type TEXT NOT NULL,
      inspector_id INTEGER,
      odometer_reading INTEGER,
      fuel_level INTEGER,
      cleanliness_score INTEGER,
      overall_condition TEXT,
      customer_signature TEXT,
      inspector_signature TEXT,
      notes TEXT,
      photos TEXT,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (booking_id) REFERENCES bookings(id),
      FOREIGN KEY (car_id) REFERENCES cars(id)
    );

    CREATE TABLE IF NOT EXISTS inspection_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inspection_id INTEGER NOT NULL,
      item_name TEXT NOT NULL,
      item_category TEXT,
      condition TEXT,
      has_damage INTEGER DEFAULT 0,
      damage_description TEXT,
      damage_photo_url TEXT,
      repair_cost_estimate REAL,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (inspection_id) REFERENCES inspections(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS damages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER,
      car_id INTEGER NOT NULL,
      inspection_id INTEGER,
      type TEXT NOT NULL,
      location TEXT,
      severity TEXT DEFAULT 'minor',
      description TEXT,
      repair_cost_estimate REAL DEFAULT 0,
      actual_repair_cost REAL,
      photo_url TEXT,
      annotation_data TEXT,
      customer_acknowledged INTEGER DEFAULT 0,
      customer_signature TEXT,
      status TEXT DEFAULT 'reported',
      linked_maintenance_id INTEGER,
      resolved_at DATETIME,
      resolved_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (booking_id) REFERENCES bookings(id),
      FOREIGN KEY (car_id) REFERENCES cars(id),
      FOREIGN KEY (inspection_id) REFERENCES inspections(id)
    );

    -- ==================== BOOKINGS & RENTALS ====================
    
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_number TEXT UNIQUE,
      branch_id INTEGER REFERENCES branches(id),
      pickup_branch_id INTEGER,
      dropoff_branch_id INTEGER,
      customer_id INTEGER NOT NULL,
      car_id INTEGER NOT NULL,
      start_datetime DATETIME NOT NULL,
      end_datetime DATETIME NOT NULL,
      actual_pickup_datetime DATETIME,
      actual_return_datetime DATETIME,
      pickup_location TEXT,
      dropoff_location TEXT,
      pickup_odometer INTEGER,
      return_odometer INTEGER,
      pickup_fuel_level INTEGER,
      return_fuel_level INTEGER,
      base_daily_price REAL DEFAULT 0,
      total_days INTEGER,
      subtotal REAL DEFAULT 0,
      discount_amount REAL DEFAULT 0,
      addon_total REAL DEFAULT 0,
      tax_amount REAL DEFAULT 0,
      total_price REAL NOT NULL,
      deposit_amount REAL DEFAULT 0,
      deposit_status TEXT DEFAULT 'pending',
      insurance_package TEXT DEFAULT 'BASIC',
      excess_amount REAL DEFAULT 0,
      extra_km_charge REAL DEFAULT 0,
      refuel_charge REAL DEFAULT 0,
      toll_charges REAL DEFAULT 0,
      payment_status TEXT DEFAULT 'pending',
      amount_paid REAL DEFAULT 0,
      balance_due REAL DEFAULT 0,
      voucher_code TEXT,
      voucher_discount REAL DEFAULT 0,
      sales_channel TEXT DEFAULT 'walk-in',
      rate_type TEXT DEFAULT 'daily',
      is_non_revenue INTEGER DEFAULT 0,
      non_revenue_reason TEXT,
      status TEXT DEFAULT 'DRAFT',
      contract_html TEXT,
      contract_signed INTEGER DEFAULT 0,
      customer_signature TEXT,
      notes TEXT,
      internal_notes TEXT,
      created_by INTEGER,
      updated_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id),
      FOREIGN KEY (car_id) REFERENCES cars(id)
    );

    CREATE TABLE IF NOT EXISTS addon_catalog (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      category TEXT,
      price_type TEXT DEFAULT 'per_day',
      price REAL NOT NULL,
      max_quantity INTEGER DEFAULT 1,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS booking_addons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL,
      addon_id INTEGER,
      addon_name TEXT NOT NULL,
      quantity INTEGER DEFAULT 1,
      unit_price REAL NOT NULL,
      total_price REAL NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
      FOREIGN KEY (addon_id) REFERENCES addon_catalog(id)
    );

    CREATE TABLE IF NOT EXISTS deposit_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL,
      transaction_type TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_method TEXT,
      reference_number TEXT,
      notes TEXT,
      processed_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (booking_id) REFERENCES bookings(id)
    );

    -- ==================== PRICING ENGINE ====================
    
    CREATE TABLE IF NOT EXISTS rate_tables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      car_category TEXT NOT NULL,
      car_id INTEGER,
      season TEXT NOT NULL,
      sales_channel TEXT NOT NULL,
      rate_type TEXT DEFAULT 'daily',
      min_days INTEGER DEFAULT 1,
      max_days INTEGER,
      daily_rate REAL NOT NULL,
      weekly_rate REAL,
      monthly_rate REAL,
      discount_percent REAL DEFAULT 0,
      weekend_multiplier REAL DEFAULT 1.0,
      priority INTEGER DEFAULT 0,
      valid_from DATE,
      valid_until DATE,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS vouchers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT,
      description TEXT,
      discount_type TEXT DEFAULT 'percent',
      discount_value REAL NOT NULL,
      min_rental_days INTEGER DEFAULT 1,
      min_rental_amount REAL,
      max_discount_amount REAL,
      valid_from DATE,
      valid_until DATE,
      usage_limit INTEGER,
      times_used INTEGER DEFAULT 0,
      applicable_categories TEXT,
      applicable_channels TEXT,
      is_active INTEGER DEFAULT 1,
      created_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS corporate_rates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_name TEXT NOT NULL,
      contact_person TEXT,
      contact_email TEXT,
      contact_phone TEXT,
      discount_percent REAL DEFAULT 0,
      credit_limit REAL,
      payment_terms INTEGER DEFAULT 30,
      contract_start DATE,
      contract_end DATE,
      notes TEXT,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- ==================== FINES & VIOLATIONS ====================
    
    CREATE TABLE IF NOT EXISTS fines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER,
      customer_id INTEGER NOT NULL,
      car_id INTEGER NOT NULL,
      fine_type TEXT NOT NULL,
      authority_name TEXT,
      fine_reference TEXT,
      fine_date TEXT,
      violation_location TEXT,
      amount REAL NOT NULL,
      surcharge_amount REAL DEFAULT 0,
      surcharge_applied_at DATETIME,
      total_amount REAL,
      status TEXT DEFAULT 'PENDING',
      payment_date DATE,
      payment_reference TEXT,
      document_url TEXT,
      notes TEXT,
      notified_customer INTEGER DEFAULT 0,
      created_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (booking_id) REFERENCES bookings(id),
      FOREIGN KEY (customer_id) REFERENCES customers(id),
      FOREIGN KEY (car_id) REFERENCES cars(id)
    );

    CREATE TABLE IF NOT EXISTS tolls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER,
      car_id INTEGER NOT NULL,
      toll_date DATE NOT NULL,
      gate_name TEXT,
      amount REAL NOT NULL,
      toll_type TEXT DEFAULT 'SALIK',
      description TEXT,
      status TEXT DEFAULT 'PENDING',
      charged_to_customer INTEGER DEFAULT 1,
      payment_date DATE,
      created_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (booking_id) REFERENCES bookings(id),
      FOREIGN KEY (car_id) REFERENCES cars(id)
    );

    -- ==================== GPS & TELEMATICS (PREPARATION) ====================
    
    CREATE TABLE IF NOT EXISTS gps_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_id INTEGER NOT NULL,
      device_id TEXT UNIQUE,
      provider TEXT,
      sim_number TEXT,
      is_active INTEGER DEFAULT 1,
      last_sync DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (car_id) REFERENCES cars(id)
    );

    CREATE TABLE IF NOT EXISTS gps_data (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_id INTEGER NOT NULL,
      latitude REAL,
      longitude REAL,
      speed REAL,
      heading INTEGER,
      altitude REAL,
      odometer INTEGER,
      fuel_level REAL,
      engine_status TEXT,
      ignition_on INTEGER,
      recorded_at DATETIME NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (car_id) REFERENCES cars(id)
    );

    CREATE TABLE IF NOT EXISTS geofences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      fence_type TEXT DEFAULT 'circle',
      coordinates TEXT NOT NULL,
      radius_meters REAL,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS geofence_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_id INTEGER NOT NULL,
      geofence_id INTEGER NOT NULL,
      alert_type TEXT NOT NULL,
      triggered_at DATETIME NOT NULL,
      acknowledged INTEGER DEFAULT 0,
      acknowledged_by INTEGER,
      acknowledged_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (car_id) REFERENCES cars(id),
      FOREIGN KEY (geofence_id) REFERENCES geofences(id)
    );

    CREATE TABLE IF NOT EXISTS internal_uses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_id INTEGER NOT NULL,
      branch_id INTEGER REFERENCES branches(id),
      use_type TEXT NOT NULL,
      purpose TEXT,
      authorized_by INTEGER REFERENCES admins(id),
      driver_name TEXT,
      driver_phone TEXT,
      start_datetime DATETIME NOT NULL,
      end_datetime DATETIME,
      planned_end_datetime DATETIME,
      start_odometer INTEGER,
      end_odometer INTEGER,
      fuel_provided REAL DEFAULT 0,
      notes TEXT,
      status TEXT DEFAULT 'ACTIVE',
      created_by INTEGER REFERENCES admins(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (car_id) REFERENCES cars(id)
    );
  `);

  // Seed default roles
  const rolesExist = db.prepare("SELECT COUNT(*) as count FROM roles").get() as any;
  if (rolesExist.count === 0) {
    const roles = [
      { name: 'Admin', description: 'Full system access', permissions: JSON.stringify(['*']), is_system: 1 },
      { name: 'Branch Manager', description: 'Manage branch operations', permissions: JSON.stringify(['fleet', 'rentals', 'customers', 'reports.branch']), is_system: 1 },
      { name: 'Workshop Technician', description: 'Manage maintenance and repairs', permissions: JSON.stringify(['fleet.view', 'maintenance', 'inspections']), is_system: 1 },
      { name: 'Accountant', description: 'Financial operations', permissions: JSON.stringify(['finance', 'reports.financial', 'fines']), is_system: 1 },
      { name: 'Front-desk Agent', description: 'Customer service and bookings', permissions: JSON.stringify(['bookings', 'customers', 'inspections']), is_system: 1 }
    ];
    const insertRole = db.prepare("INSERT INTO roles (name, description, permissions, is_system) VALUES (?, ?, ?, ?)");
    roles.forEach(r => insertRole.run(r.name, r.description, r.permissions, r.is_system));
    console.log("Default roles created");
  }

  // Seed default admin and test users for each role
  const adminExists = db.prepare("SELECT id FROM admins WHERE email = ?").get("admin@rentcar.com");
  if (!adminExists) {
    const hashedPassword = bcrypt.hashSync("admin123", 10);
    db.prepare("INSERT INTO admins (email, password, full_name, role_id) VALUES (?, ?, ?, ?)").run("admin@rentcar.com", hashedPassword, "System Administrator", 1);
    console.log("Default admin created: admin@rentcar.com / admin123");
  }
  
  // Seed test users for each role (for testing RBAC)
  const testUsers = [
    { email: 'manager@rentcar.com', name: 'Branch Manager User', role_id: 2 },
    { email: 'workshop@rentcar.com', name: 'Workshop Technician User', role_id: 3 },
    { email: 'accountant@rentcar.com', name: 'Accountant User', role_id: 4 },
    { email: 'agent@rentcar.com', name: 'Front-desk Agent User', role_id: 5 }
  ];
  const testPassword = bcrypt.hashSync("test123", 10);
  testUsers.forEach(user => {
    const exists = db.prepare("SELECT id FROM admins WHERE email = ?").get(user.email);
    if (!exists) {
      db.prepare("INSERT INTO admins (email, password, full_name, role_id, branch_id, is_active) VALUES (?, ?, ?, ?, 1, 1)").run(user.email, testPassword, user.name, user.role_id);
      console.log(`Test user created: ${user.email} / test123`);
    }
  });

  // Seed default add-ons catalog
  const addonsExist = db.prepare("SELECT COUNT(*) as count FROM addon_catalog").get() as any;
  if (addonsExist.count === 0) {
    const addons = [
      { name: 'GPS Navigation', description: 'Portable GPS device', category: 'equipment', price_type: 'per_day', price: 25, max_quantity: 1 },
      { name: 'Baby Seat', description: 'Child safety seat (0-3 years)', category: 'equipment', price_type: 'per_day', price: 20, max_quantity: 2 },
      { name: 'Booster Seat', description: 'Booster seat (4-8 years)', category: 'equipment', price_type: 'per_day', price: 15, max_quantity: 2 },
      { name: 'WiFi Hotspot', description: 'Mobile WiFi device', category: 'equipment', price_type: 'per_day', price: 30, max_quantity: 1 },
      { name: 'Additional Driver', description: 'Add extra authorized driver', category: 'service', price_type: 'per_day', price: 35, max_quantity: 3 },
      { name: 'Roadside Assistance Premium', description: 'Enhanced roadside coverage', category: 'insurance', price_type: 'one_time', price: 50, max_quantity: 1 },
      { name: 'Full Insurance Coverage', description: 'Zero deductible insurance', category: 'insurance', price_type: 'per_day', price: 45, max_quantity: 1 },
      { name: 'Airport Delivery', description: 'Vehicle delivery to airport', category: 'service', price_type: 'one_time', price: 75, max_quantity: 1 },
      { name: 'Airport Pickup', description: 'Vehicle pickup from airport', category: 'service', price_type: 'one_time', price: 75, max_quantity: 1 }
    ];
    const insertAddon = db.prepare("INSERT INTO addon_catalog (name, description, category, price_type, price, max_quantity) VALUES (?, ?, ?, ?, ?, ?)");
    addons.forEach(a => insertAddon.run(a.name, a.description, a.category, a.price_type, a.price, a.max_quantity));
    console.log("Default add-ons catalog created");
  }

  // Seed default settings
  const settingsExist = db.prepare("SELECT COUNT(*) as count FROM settings").get() as any;
  if (settingsExist.count === 0) {
    const settings = [
      { key: 'company_name', value: 'RentOS Car Rental', category: 'general' },
      { key: 'default_currency', value: 'AED', category: 'general' },
      { key: 'default_timezone', value: 'Asia/Dubai', category: 'general' },
      { key: 'tax_rate', value: '5', category: 'finance' },
      { key: 'deposit_percentage', value: '20', category: 'finance' },
      { key: 'extra_km_rate', value: '1.5', category: 'finance' },
      { key: 'refuel_fee', value: '50', category: 'finance' },
      { key: 'fine_surcharge_days', value: '14', category: 'fines' },
      { key: 'fine_surcharge_percent', value: '25', category: 'fines' },
      { key: 'booking_auto_cancel_hours', value: '24', category: 'bookings' },
      { key: 'overdue_grace_hours', value: '2', category: 'bookings' }
    ];
    const insertSetting = db.prepare("INSERT INTO settings (key, value, category) VALUES (?, ?, ?)");
    settings.forEach(s => insertSetting.run(s.key, s.value, s.category));
    console.log("Default settings created");
  }

  // Seed default branch
  const branchesExist = db.prepare("SELECT COUNT(*) as count FROM branches").get() as any;
  if (branchesExist.count === 0) {
    db.prepare("INSERT INTO branches (name, code, city, address) VALUES (?, ?, ?, ?)").run('Main Branch', 'MAIN', 'Dubai', 'Business Bay, Dubai, UAE');
    console.log("Default branch created");
  }

  // Seed sample cars
  const carsExist = db.prepare("SELECT COUNT(*) as count FROM cars").get() as any;
  if (carsExist.count === 0) {
    const cars = [
      { brand: 'Toyota', model: 'Camry', year: 2023, plate: 'DXB-A-12345', category: 'SEDAN', price: 180 },
      { brand: 'Toyota', model: 'Land Cruiser', year: 2023, plate: 'DXB-B-23456', category: 'SUV', price: 350 },
      { brand: 'Nissan', model: 'Patrol', year: 2022, plate: 'DXB-C-34567', category: 'SUV', price: 400 },
      { brand: 'Honda', model: 'Civic', year: 2023, plate: 'DXB-D-45678', category: 'SEDAN', price: 150 },
      { brand: 'BMW', model: '5 Series', year: 2023, plate: 'DXB-E-56789', category: 'LUXURY', price: 450 }
    ];
    const insertCar = db.prepare("INSERT INTO cars (branch_id, brand, model, year, plate_number, category, daily_base_price, status, current_odometer) VALUES (1, ?, ?, ?, ?, ?, ?, 'AVAILABLE', 5000)");
    cars.forEach(c => insertCar.run(c.brand, c.model, c.year, c.plate, c.category, c.price));
    console.log("Sample cars created");
  }

  // Seed sample customer
  const customersExist = db.prepare("SELECT COUNT(*) as count FROM customers").get() as any;
  if (customersExist.count === 0) {
    db.prepare("INSERT INTO customers (full_name, phone, email, license_number, license_country, nationality) VALUES (?, ?, ?, ?, ?, ?)").run('John Smith', '+971501234567', 'john.smith@email.com', 'DL-12345678', 'UAE', 'British');
    console.log("Sample customer created");
  }

  console.log("Database initialized successfully");
}

// RBAC Permission definitions
const PERMISSIONS = {
  // Fleet management
  'fleet.view': 'View vehicles',
  'fleet.create': 'Add vehicles',
  'fleet.edit': 'Edit vehicles',
  'fleet.delete': 'Delete vehicles',
  // Branches
  'branches.view': 'View branches',
  'branches.create': 'Add branches',
  'branches.edit': 'Edit branches',
  'branches.delete': 'Delete branches',
  // Bookings
  'bookings.view': 'View bookings',
  'bookings.create': 'Create bookings',
  'bookings.edit': 'Edit bookings',
  'bookings.delete': 'Delete bookings',
  'bookings.status': 'Change booking status',
  // Customers
  'customers.view': 'View customers',
  'customers.create': 'Add customers',
  'customers.edit': 'Edit customers',
  'customers.delete': 'Delete customers',
  // Maintenance
  'maintenance.view': 'View maintenance',
  'maintenance.create': 'Create maintenance records',
  'maintenance.edit': 'Edit maintenance records',
  'maintenance.delete': 'Delete maintenance records',
  // Fines
  'fines.view': 'View fines',
  'fines.create': 'Create fines',
  'fines.edit': 'Edit fines',
  'fines.delete': 'Delete fines',
  // Rates
  'rates.view': 'View rate tables',
  'rates.create': 'Create rate rules',
  'rates.edit': 'Edit rate rules',
  'rates.delete': 'Delete rate rules',
  // Reports
  'reports.view': 'View reports',
  'reports.export': 'Export reports',
  // Users & Roles (admin only)
  'users.view': 'View users',
  'users.create': 'Create users',
  'users.edit': 'Edit users',
  'users.delete': 'Delete users',
  'roles.view': 'View roles',
  'roles.create': 'Create roles',
  'roles.edit': 'Edit roles',
  'roles.delete': 'Delete roles',
  // Settings
  'settings.view': 'View settings',
  'settings.edit': 'Edit settings',
  // Audit
  'audit.view': 'View audit logs'
};

// Helper to get user with role and permissions
function getUserWithPermissions(userId: number): any {
  const user = db.prepare(`
    SELECT a.*, r.name as role_name, r.permissions as role_permissions
    FROM admins a
    LEFT JOIN roles r ON a.role_id = r.id
    WHERE a.id = ?
  `).get(userId) as any;
  
  if (user && user.role_permissions) {
    try {
      user.permissions = JSON.parse(user.role_permissions);
    } catch {
      user.permissions = [];
    }
  } else {
    user.permissions = [];
  }
  return user;
}

// Check if user has permission
function hasPermission(permissions: string[], required: string): boolean {
  if (!permissions || permissions.length === 0) return false;
  if (permissions.includes('*')) return true; // Admin has all permissions
  
  // Check exact match
  if (permissions.includes(required)) return true;
  
  // Check wildcard (e.g., 'fleet' matches 'fleet.view', 'fleet.edit', etc.)
  const parts = required.split('.');
  for (const perm of permissions) {
    if (!perm.includes('.') && required.startsWith(perm + '.')) return true;
  }
  
  return false;
}

// Audit logging helper
function logAudit(userId: number, action: string, entityType: string, entityId: number | null, oldValues: any, newValues: any, req: any) {
  try {
    db.prepare(`
      INSERT INTO audit_log (user_id, action, entity_type, entity_id, old_values, new_values, ip_address, user_agent)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      userId,
      action,
      entityType,
      entityId,
      oldValues ? JSON.stringify(oldValues) : null,
      newValues ? JSON.stringify(newValues) : null,
      req?.ip || req?.connection?.remoteAddress || null,
      req?.headers?.['user-agent'] || null
    );
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

function authenticateToken(req: any, res: any, next: any) {
  const token = req.cookies?.token;
  if (!token) return res.redirect("/login");
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    // Load full user with permissions
    const user = getUserWithPermissions(decoded.id);
    if (!user || !user.is_active) {
      res.clearCookie("token");
      return res.redirect("/login");
    }
    req.admin = user;
    // Make user permissions available in all views
    res.locals.userPermissions = user.permissions || [];
    res.locals.currentUser = user;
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
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    const user = getUserWithPermissions(decoded.id);
    if (!user || !user.is_active) {
      return res.status(403).json({ error: "User account is inactive" });
    }
    req.admin = user;
    next();
  } catch (error) {
    return res.status(403).json({ error: "Invalid or expired token" });
  }
}

// Permission middleware for web routes
function requirePermission(...requiredPermissions: string[]) {
  return (req: any, res: any, next: any) => {
    const user = req.admin;
    if (!user) return res.redirect("/login");
    
    const hasAccess = requiredPermissions.some(perm => hasPermission(user.permissions, perm));
    if (!hasAccess) {
      return res.status(403).render("error", { 
        title: 'Access Denied',
        message: 'You do not have permission to access this resource.',
        active: 'dashboard',
        userPermissions: user.permissions || []
      });
    }
    next();
  };
}

// Permission middleware for API routes
function requireAPIPermission(...requiredPermissions: string[]) {
  return (req: any, res: any, next: any) => {
    const user = req.admin;
    if (!user) return res.status(401).json({ error: "Authentication required" });
    
    const hasAccess = requiredPermissions.some(perm => hasPermission(user.permissions, perm));
    if (!hasAccess) {
      return res.status(403).json({ error: "Permission denied" });
    }
    next();
  };
}

runMigrations();
initializeDatabase();

app.set("view engine", "ejs");
// Views are always relative to project root
const viewsPath = path.join(process.cwd(), "src", "views");
app.set("views", viewsPath);
console.log(`Views directory: ${viewsPath}`);

// Make translation function available to all EJS templates
app.locals.supportedLocales = ['en', 'ar'];

// Enable UTF-8 encoding
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(cookieParser());

// Set UTF-8 charset for all responses
app.use((req: any, res: any, next: any) => {
  const originalRender = res.render;
  const originalJson = res.json;
  
  // Ensure UTF-8 for HTML responses
  res.render = function(view: string, options?: any, callback?: any) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return originalRender.call(this, view, options, callback);
  };
  
  // Ensure UTF-8 for JSON responses
  res.json = function(obj: any) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return originalJson.call(this, obj);
  };
  
  next();
});
// PWA: Cache-Control headers for specific PWA assets
app.use('/sw.js', (req: any, res: any, next: any) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Content-Type', 'application/javascript');
  next();
});
app.use('/manifest.json', (req: any, res: any, next: any) => {
  res.setHeader('Cache-Control', 'no-cache');
  next();
});
app.use('/icons', (req: any, res: any, next: any) => {
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  next();
});
app.use(express.static(path.join(__dirname, "..", "src", "public")));

// Locale selection middleware - uses ?lang query param, lang cookie, or Accept-Language header
// Must be after cookieParser()
app.use((req: any, res: any, next: any) => {
  // Priority: 1) Query param, 2) Cookie, 3) Accept-Language header, 4) Default
  let locale = defaultLocale;
  
  if (req.query.lang && app.locals.supportedLocales.includes(req.query.lang)) {
    locale = req.query.lang;
    // Set cookie to remember preference
    res.cookie('locale', locale, { maxAge: 365 * 24 * 60 * 60 * 1000, httpOnly: true });
  } else if (req.cookies && req.cookies.locale && app.locals.supportedLocales.includes(req.cookies.locale)) {
    locale = req.cookies.locale;
  } else if (req.headers['accept-language']) {
    const acceptLang = req.headers['accept-language'].split(',')[0].split('-')[0];
    if (app.locals.supportedLocales.includes(acceptLang)) {
      locale = acceptLang;
    }
  }
  
  // Set locale in request and response locals for templates
  req.locale = locale;
  res.locals.currentLocale = locale;
  res.locals.isRTL = locale === 'ar';
  
  // Create a locale-bound translation function for this request
  res.locals.t = (key: string) => t(key, locale);
  
  // Add formatting helper functions
  res.locals.formatCurrency = (amount: number) => {
    const localeMap: Record<string, string> = { en: 'en-AE', ar: 'ar-AE' };
    return new Intl.NumberFormat(localeMap[locale] || 'en-AE', { 
      style: 'currency', 
      currency: 'AED', 
      minimumFractionDigits: 0, 
      maximumFractionDigits: 0 
    }).format(amount || 0);
  };
  
  res.locals.formatDate = (dateStr: string | Date) => {
    if (!dateStr) return '';
    const date = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
    if (isNaN(date.getTime())) return '';
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };
  
  res.locals.formatDateTime = (dateStr: string | Date) => {
    if (!dateStr) return '';
    const date = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
    if (isNaN(date.getTime())) return '';
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${minutes}`;
  };
  
  next();
});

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

function formatDateTime(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

function generateContract(booking: any, customer: any, car: any, branch: any, locale: string = 'en', bilingual: boolean = false) {
  const isRTL = locale === 'ar';
  const templateName = bilingual ? 'contract_bilingual' : 'contract';
  
  // Helper functions for the template
  const formatCurrency = (amount: number) => {
    const localeMap: Record<string, string> = { en: 'en-AE', ar: 'ar-AE' };
    return new Intl.NumberFormat(localeMap[locale] || 'en-AE', { style: 'currency', currency: 'AED', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(amount);
  };
  
  const formatDate = (date: Date) => {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };
  
  const t = (key: string) => {
    const translations: Record<string, any> = locale === 'ar' ? require('../src/locales/ar.json') : require('../src/locales/en.json');
    const keys = key.split('.');
    let value: any = translations;
    for (const k of keys) {
      value = value?.[k];
      if (value === undefined) return key;
    }
    return value || key;
  };
  
  try {
    return ejs.render(fs.readFileSync(path.join(__dirname, '../src/views', `${templateName}.ejs`), 'utf8'), {
      booking,
      customer,
      car,
      branch,
      isRTL,
      formatCurrency,
      formatDate,
      t
    });
  } catch (error) {
    console.error('Contract generation error:', error);
    // Fallback to simple HTML
    return `<div style="padding: 2rem;"><h1>Contract #${booking.id}</h1><p>Customer: ${customer?.full_name}</p><p>Vehicle: ${car?.brand} ${car?.model}</p><p>Total: ${formatCurrency(booking.total_price || 0)}</p></div>`;
  }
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

app.get("/logout", (req, res) => {
  res.clearCookie("token");
  // PWA: serve a page that clears caches/IndexedDB before redirecting
  res.send(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Logging out...</title></head><body>
    <script>
      (async function() {
        try {
          // Clear PWA caches
          var names = await caches.keys();
          await Promise.all(names.filter(function(n){return n.startsWith('pwa-')}).map(function(n){return caches.delete(n)}));
          // Clear sync queue
          indexedDB.deleteDatabase('pwa-sync-queue');
          // Notify SW to clear
          if ('BroadcastChannel' in window) {
            var ch = new BroadcastChannel('pwa-channel');
            ch.postMessage({ type: 'clear-all' });
          }
        } catch(e) {}
        window.location.href = '/login';
      })();
    </script>
    <noscript><meta http-equiv="refresh" content="0;url=/login"></noscript>
  </body></html>`);
});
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
  const branches = (db.prepare("SELECT COUNT(*) as count FROM branches").get() as any).count;

  const recentBookings = db.prepare(`
    SELECT b.*, c.full_name as customer_name, car.brand, car.model, br.name as branch_name
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    LEFT JOIN branches br ON b.branch_id = br.id
    ORDER BY b.created_at DESC LIMIT 5
  `).all();

  res.render("dashboard", { active: 'dashboard', stats: { totalCars, availableCars, totalBookings, activeBookings, revenue, totalCustomers, pendingFines, inWorkshop, branches }, recentBookings });
});

// Branches
app.get("/branches", authenticateToken, requirePermission('branches.view'), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 25));
  const offset = (page - 1) * limit;
  const search = (req.query.search as string || '').trim();
  const sort = ['name', 'code', 'city', 'created_at'].includes(req.query.sort as string) ? req.query.sort as string : 'name';
  const dir = req.query.dir === 'desc' ? 'DESC' : 'ASC';

  let whereClause = '';
  const params: any[] = [];
  if (search) {
    whereClause = "WHERE name LIKE ? OR code LIKE ? OR city LIKE ? OR address LIKE ?";
    const searchPattern = `%${search}%`;
    params.push(searchPattern, searchPattern, searchPattern, searchPattern);
  }

  const total = (db.prepare(`SELECT COUNT(*) as count FROM branches ${whereClause}`).get(...params) as any).count;
  const branches = db.prepare(`SELECT * FROM branches ${whereClause} ORDER BY ${sort} ${dir} LIMIT ? OFFSET ?`).all(...params, limit, offset);

  const filters = { search, sort, dir, page, limit };
  const pagination = { page, limit, total, totalPages: Math.ceil(total / limit) };
  res.render("branches", { active: 'branches', title: 'Branches', branches, filters, pagination, success: req.query.success, error: req.query.error });
});

app.get("/branches/new", authenticateToken, requirePermission('branches.create'), (req, res) => {
  res.render("branch_form", { active: 'branches', title: 'Add Branch', branch: null, error: null });
});

app.get("/branches/:id/edit", authenticateToken, requirePermission('branches.edit'), (req, res) => {
  const branch = db.prepare("SELECT * FROM branches WHERE id = ?").get(req.params.id);
  if (!branch) return res.redirect("/branches?error=Branch not found");
  res.render("branch_form", { active: 'branches', title: 'Edit Branch', branch, error: null });
});

app.post("/branches", authenticateToken, requirePermission('branches.create'), (req, res) => {
  try {
    const { name, code, city, address } = req.body;
    if (!name || !code || !city) return res.render("branch_form", { active: 'branches', title: 'Add Branch', branch: req.body, error: 'Name, code, and city are required' });
    const result = db.prepare("INSERT INTO branches (name, code, city, address) VALUES (?, ?, ?, ?)").run(name, code.toUpperCase(), city, address || null);
    logAudit(req.admin.id, 'create', 'branch', result.lastInsertRowid as number, null, { name, code, city }, req);
    res.redirect("/branches?success=Branch created successfully");
  } catch (err: any) {
    res.render("branch_form", { active: 'branches', title: 'Add Branch', branch: req.body, error: err.message });
  }
});

app.post("/branches/:id", authenticateToken, requirePermission('branches.edit'), (req, res) => {
  try {
    const { name, code, city, address } = req.body;
    const oldBranch = db.prepare("SELECT * FROM branches WHERE id = ?").get(req.params.id);
    db.prepare("UPDATE branches SET name = ?, code = ?, city = ?, address = ? WHERE id = ?").run(name, code.toUpperCase(), city, address || null, req.params.id);
    logAudit(req.admin.id, 'update', 'branch', parseInt(req.params.id), oldBranch, { name, code, city }, req);
    res.redirect("/branches?success=Branch updated");
  } catch (err: any) {
    res.redirect("/branches?error=" + encodeURIComponent(err.message));
  }
});

app.post("/branches/:id/delete", authenticateToken, requirePermission('branches.delete'), (req, res) => {
  try {
    const oldBranch = db.prepare("SELECT * FROM branches WHERE id = ?").get(req.params.id);
    db.prepare("DELETE FROM branches WHERE id = ?").run(req.params.id);
    logAudit(req.admin.id, 'delete', 'branch', parseInt(req.params.id), oldBranch, null, req);
    res.redirect("/branches?success=Branch deleted");
  } catch (err: any) {
    res.redirect("/branches?error=" + encodeURIComponent(err.message));
  }
});

// Cars
app.get("/cars", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(10, parseInt(req.query.limit as string) || 25));
  const offset = (page - 1) * limit;
  const sortBy = (req.query.sort as string) || 'created_at';
  const sortDir = (req.query.dir as string) === 'asc' ? 'ASC' : 'DESC';
  const search = (req.query.search as string) || '';
  
  const validSortColumns = ['brand', 'model', 'plate_number', 'category', 'daily_price', 'status', 'created_at'];
  const orderColumn = validSortColumns.includes(sortBy) ? `c.${sortBy}` : 'c.created_at';
  
  let baseQuery = `FROM cars c LEFT JOIN branches b ON c.branch_id = b.id`;
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (req.query.branch_id) { conditions.push("c.branch_id = ?"); params.push(req.query.branch_id); }
  if (req.query.status) { conditions.push("c.status = ?"); params.push(req.query.status); }
  if (req.query.category) { conditions.push("c.category = ?"); params.push(req.query.category); }
  if (search) {
    conditions.push("(c.brand LIKE ? OR c.model LIKE ? OR c.plate_number LIKE ? OR b.name LIKE ?)");
    const searchPattern = `%${search}%`;
    params.push(searchPattern, searchPattern, searchPattern, searchPattern);
  }
  
  if (conditions.length > 0) baseQuery += " WHERE " + conditions.join(" AND ");
  
  const countResult = db.prepare(`SELECT COUNT(*) as total ${baseQuery}`).get(...params) as any;
  const total = countResult.total;
  const totalPages = Math.ceil(total / limit);
  
  const cars = db.prepare(`SELECT c.*, b.name as branch_name ${baseQuery} ORDER BY ${orderColumn} ${sortDir} LIMIT ? OFFSET ?`).all(...params, limit, offset);
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  
  const pagination = { page, limit, total, totalPages };
  res.render("cars", { active: 'cars', cars, branches, categories: getCategories(), statuses: CAR_STATUSES, filters: req.query, pagination, success: req.query.success, error: req.query.error });
});

app.get("/cars/new", authenticateToken, requirePermission('fleet.create'), (req, res) => {
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  res.render("car_form", { active: 'cars', title: 'Add Vehicle', car: null, branches, statuses: CAR_STATUSES, error: null });
});

app.get("/cars/:id/edit", authenticateToken, requirePermission('fleet.edit'), (req, res) => {
  const car = db.prepare("SELECT * FROM cars WHERE id = ?").get(req.params.id);
  if (!car) return res.redirect("/cars?error=Car not found");
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  res.render("car_form", { active: 'cars', title: 'Edit Vehicle', car, branches, statuses: CAR_STATUSES, error: null });
});

// Vehicle Detail Page
app.get("/cars/:id", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  const car = db.prepare("SELECT c.*, b.name as branch_name FROM cars c LEFT JOIN branches b ON c.branch_id = b.id WHERE c.id = ?").get(req.params.id) as any;
  if (!car) return res.redirect("/cars?error=Vehicle not found");
  
  // Get recent bookings for this vehicle
  const recentBookings = db.prepare(`
    SELECT b.*, c.full_name as customer_name 
    FROM bookings b 
    LEFT JOIN customers c ON b.customer_id = c.id 
    WHERE b.car_id = ? 
    ORDER BY b.start_datetime DESC 
    LIMIT 10
  `).all(req.params.id) as any[];
  
  // Get odometer history
  const odometerHistory = db.prepare(`
    SELECT * FROM odometer_history 
    WHERE car_id = ? 
    ORDER BY created_at DESC 
    LIMIT 20
  `).all(req.params.id) as any[];
  
  // Get maintenance history
  const maintenanceHistory = db.prepare(`
    SELECT * FROM maintenance 
    WHERE car_id = ? 
    ORDER BY scheduled_date DESC 
    LIMIT 10
  `).all(req.params.id) as any[];
  
  // Calculate utilization (last 30 days)
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const utilizationData = db.prepare(`
    SELECT 
      SUM(CASE 
        WHEN end_datetime > start_datetime 
        THEN CAST((julianday(MIN(end_datetime, datetime('now'))) - julianday(MAX(start_datetime, ?))) AS INTEGER)
        ELSE 0 
      END) as booked_days
    FROM bookings 
    WHERE car_id = ? 
    AND status NOT IN ('CANCELLED', 'NO_SHOW')
    AND start_datetime >= ?
  `).get(thirtyDaysAgo.toISOString(), req.params.id, thirtyDaysAgo.toISOString()) as any;
  
  const bookedDays = Math.max(0, utilizationData?.booked_days || 0);
  const totalDays = 30;
  const utilizationRate = Math.round((bookedDays / totalDays) * 100);
  const utilization = { rate: utilizationRate, bookedDays, totalDays };
  
  // Calculate revenue (last 30 days)
  const revenueData = db.prepare(`
    SELECT COALESCE(SUM(total_price), 0) as revenue 
    FROM bookings 
    WHERE car_id = ? 
    AND status NOT IN ('CANCELLED', 'NO_SHOW')
    AND start_datetime >= ?
  `).get(req.params.id, thirtyDaysAgo.toISOString()) as any;
  const revenue = revenueData?.revenue || 0;
  
  res.render("car_detail", { 
    active: 'cars', 
    car, 
    recentBookings, 
    odometerHistory, 
    maintenanceHistory,
    utilization,
    revenue,
    success: req.query.success, 
    error: req.query.error 
  });
});

app.post("/cars/add", authenticateToken, requirePermission('fleet.create'), (req, res) => {
  try {
    const { 
      branch_id, brand, model, year, plate_number, vin_number, category, 
      color, seats, transmission, fuel_type, engine_size,
      daily_base_price, weekly_rate, monthly_rate, deposit_amount,
      current_odometer, next_service_date, next_service_odometer,
      insurance_company, insurance_policy, insurance_expiry, registration_expiry,
      purchase_date, purchase_price, current_value, depreciation_rate,
      status, notes
    } = req.body;
    
    const result = db.prepare(`
      INSERT INTO cars (
        branch_id, brand, model, year, plate_number, vin_number, category,
        color, seats, transmission, fuel_type, engine_size,
        daily_price, weekly_rate, monthly_rate, deposit_amount,
        current_odometer, last_odometer_update, next_service_date, next_service_odometer,
        insurance_company, insurance_policy, insurance_expiry, registration_expiry,
        purchase_date, purchase_price, current_value, depreciation_rate,
        status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      branch_id || null, brand, model, parseInt(year), plate_number, vin_number || null, category,
      color || null, parseInt(seats) || 5, transmission || 'automatic', fuel_type || 'petrol', engine_size || null,
      parseFloat(daily_base_price), weekly_rate ? parseFloat(weekly_rate) : null, monthly_rate ? parseFloat(monthly_rate) : null, parseFloat(deposit_amount) || 0,
      parseInt(current_odometer) || 0, next_service_date || null, next_service_odometer ? parseInt(next_service_odometer) : null,
      insurance_company || null, insurance_policy || null, insurance_expiry || null, registration_expiry || null,
      purchase_date || null, purchase_price ? parseFloat(purchase_price) : null, current_value ? parseFloat(current_value) : null, parseFloat(depreciation_rate) || 0,
      status || 'AVAILABLE', notes || null
    );
    
    // Add initial odometer reading to history
    if (current_odometer && parseInt(current_odometer) > 0) {
      db.prepare(`INSERT INTO odometer_history (car_id, reading, source, recorded_by, notes) VALUES (?, ?, 'initial', ?, 'Initial odometer reading')`)
        .run(result.lastInsertRowid, parseInt(current_odometer), req.admin.id);
    }
    
    logAudit(req.admin.id, 'create', 'car', result.lastInsertRowid as number, null, { brand, model, plate_number }, req);
    res.redirect("/cars/" + result.lastInsertRowid + "?success=Vehicle added successfully");
  } catch (error: any) {
    res.redirect("/cars?error=" + encodeURIComponent(error.message));
  }
});

app.post("/cars/:id/edit", authenticateToken, requirePermission('fleet.edit'), (req, res) => {
  try {
    const { 
      branch_id, brand, model, year, plate_number, vin_number, category, 
      color, seats, transmission, fuel_type, engine_size,
      daily_base_price, weekly_rate, monthly_rate, deposit_amount,
      current_odometer, next_service_date, next_service_odometer,
      insurance_company, insurance_policy, insurance_expiry, registration_expiry,
      purchase_date, purchase_price, current_value, depreciation_rate,
      status, notes
    } = req.body;
    
    const oldCar = db.prepare("SELECT * FROM cars WHERE id = ?").get(req.params.id) as any;
    if (!oldCar) return res.redirect("/cars?error=Vehicle not found");
    
    // Check if odometer changed
    const newOdometer = parseInt(current_odometer) || 0;
    const odometerChanged = newOdometer !== (oldCar.current_odometer || 0);
    
    db.prepare(`
      UPDATE cars SET 
        branch_id = ?, brand = ?, model = ?, year = ?, plate_number = ?, vin_number = ?, category = ?,
        color = ?, seats = ?, transmission = ?, fuel_type = ?, engine_size = ?,
        daily_price = ?, weekly_rate = ?, monthly_rate = ?, deposit_amount = ?,
        current_odometer = ?, last_odometer_update = CASE WHEN ? != current_odometer THEN datetime('now') ELSE last_odometer_update END,
        next_service_date = ?, next_service_odometer = ?,
        insurance_company = ?, insurance_policy = ?, insurance_expiry = ?, registration_expiry = ?,
        purchase_date = ?, purchase_price = ?, current_value = ?, depreciation_rate = ?,
        status = ?, notes = ?
      WHERE id = ?
    `).run(
      branch_id || null, brand, model, parseInt(year), plate_number, vin_number || null, category,
      color || null, parseInt(seats) || 5, transmission || 'automatic', fuel_type || 'petrol', engine_size || null,
      parseFloat(daily_base_price), weekly_rate ? parseFloat(weekly_rate) : null, monthly_rate ? parseFloat(monthly_rate) : null, parseFloat(deposit_amount) || 0,
      newOdometer, newOdometer,
      next_service_date || null, next_service_odometer ? parseInt(next_service_odometer) : null,
      insurance_company || null, insurance_policy || null, insurance_expiry || null, registration_expiry || null,
      purchase_date || null, purchase_price ? parseFloat(purchase_price) : null, current_value ? parseFloat(current_value) : null, parseFloat(depreciation_rate) || 0,
      status, notes || null,
      req.params.id
    );
    
    // Log odometer change to history
    if (odometerChanged && newOdometer > (oldCar.current_odometer || 0)) {
      db.prepare(`INSERT INTO odometer_history (car_id, reading, source, recorded_by, notes) VALUES (?, ?, 'manual', ?, 'Updated via vehicle form')`)
        .run(req.params.id, newOdometer, req.admin.id);
    }
    
    logAudit(req.admin.id, 'update', 'car', parseInt(req.params.id), oldCar, { brand, model, plate_number, status }, req);
    res.redirect("/cars/" + req.params.id + "?success=Vehicle updated");
  } catch (error: any) {
    res.redirect("/cars/" + req.params.id + "/edit?error=" + encodeURIComponent(error.message));
  }
});

// Odometer Update
app.post("/cars/:id/odometer", authenticateToken, requirePermission('fleet.edit'), (req, res) => {
  try {
    const { reading, source, notes } = req.body;
    const car = db.prepare("SELECT * FROM cars WHERE id = ?").get(req.params.id) as any;
    if (!car) return res.redirect("/cars?error=Vehicle not found");
    
    const newReading = parseInt(reading);
    if (isNaN(newReading) || newReading < (car.current_odometer || 0)) {
      return res.redirect("/cars/" + req.params.id + "?error=Odometer reading must be greater than current reading");
    }
    
    // Update car odometer
    db.prepare("UPDATE cars SET current_odometer = ?, last_odometer_update = datetime('now') WHERE id = ?")
      .run(newReading, req.params.id);
    
    // Add to history
    db.prepare("INSERT INTO odometer_history (car_id, reading, source, recorded_by, notes) VALUES (?, ?, ?, ?, ?)")
      .run(req.params.id, newReading, source || 'manual', req.admin.id, notes || null);
    
    logAudit(req.admin.id, 'update', 'car', parseInt(req.params.id), { current_odometer: car.current_odometer }, { current_odometer: newReading }, req);
    res.redirect("/cars/" + req.params.id + "?success=Odometer updated to " + newReading.toLocaleString() + " km");
  } catch (error: any) {
    res.redirect("/cars/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

// Status Update
app.post("/cars/:id/status", authenticateToken, requirePermission('fleet.edit'), (req, res) => {
  try {
    const { status } = req.body;
    const oldCar = db.prepare("SELECT * FROM cars WHERE id = ?").get(req.params.id) as any;
    if (!oldCar) return res.redirect("/cars?error=Vehicle not found");
    
    if (!CAR_STATUSES.includes(status)) {
      return res.redirect("/cars/" + req.params.id + "?error=Invalid status");
    }
    
    db.prepare("UPDATE cars SET status = ? WHERE id = ?").run(status, req.params.id);
    logAudit(req.admin.id, 'update', 'car', parseInt(req.params.id), { status: oldCar.status }, { status }, req);
    res.redirect("/cars/" + req.params.id + "?success=Status updated to " + status);
  } catch (error: any) {
    res.redirect("/cars/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

app.post("/cars/:id/delete", authenticateToken, requirePermission('fleet.delete'), (req, res) => {
  try {
    const oldCar = db.prepare("SELECT * FROM cars WHERE id = ?").get(req.params.id);
    db.prepare("DELETE FROM cars WHERE id = ?").run(req.params.id);
    logAudit(req.admin.id, 'delete', 'car', parseInt(req.params.id), oldCar, null, req);
    res.redirect("/cars?success=Vehicle deleted");
  } catch (error: any) {
    res.redirect("/cars?error=" + encodeURIComponent(error.message));
  }
});

// Customers
app.get("/customers", authenticateToken, requirePermission('customers.view'), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(10, parseInt(req.query.limit as string) || 25));
  const offset = (page - 1) * limit;
  const sortBy = (req.query.sort as string) || 'created_at';
  const sortDir = (req.query.dir as string) === 'asc' ? 'ASC' : 'DESC';
  const search = (req.query.search as string) || '';
  
  const validSortColumns = ['full_name', 'phone', 'email', 'license_number', 'risk_score', 'total_bookings', 'total_revenue', 'created_at'];
  const orderColumn = validSortColumns.includes(sortBy) ? sortBy : 'created_at';
  
  let baseQuery = `FROM customers`;
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (search) {
    conditions.push("(full_name LIKE ? OR phone LIKE ? OR email LIKE ? OR license_number LIKE ?)");
    const searchPattern = `%${search}%`;
    params.push(searchPattern, searchPattern, searchPattern, searchPattern);
  }
  
  // Risk level filter
  const riskLevel = req.query.risk_level as string;
  if (riskLevel === 'low') {
    conditions.push("risk_score <= 25 AND is_blacklisted = 0");
  } else if (riskLevel === 'medium') {
    conditions.push("risk_score > 25 AND risk_score <= 50 AND is_blacklisted = 0");
  } else if (riskLevel === 'high') {
    conditions.push("risk_score > 50 AND is_blacklisted = 0");
  } else if (riskLevel === 'blacklisted') {
    conditions.push("is_blacklisted = 1");
  }
  
  // Customer type filter
  const customerType = req.query.customer_type as string;
  if (customerType === 'individual') {
    conditions.push("is_corporate = 0");
  } else if (customerType === 'corporate') {
    conditions.push("is_corporate = 1");
  }
  
  if (conditions.length > 0) baseQuery += " WHERE " + conditions.join(" AND ");
  
  const countResult = db.prepare(`SELECT COUNT(*) as total ${baseQuery}`).get(...params) as any;
  const total = countResult.total;
  const totalPages = Math.ceil(total / limit);
  
  const customers = db.prepare(`SELECT * ${baseQuery} ORDER BY ${orderColumn} ${sortDir} LIMIT ? OFFSET ?`).all(...params, limit, offset);
  
  const pagination = { page, limit, total, totalPages };
  res.render("customers", { active: 'customers', customers, filters: req.query, pagination, success: req.query.success, error: req.query.error });
});

app.post("/customers/add", authenticateToken, requirePermission('customers.create'), (req, res) => {
  try {
    const { full_name, phone, email, license_number, license_country, license_expiry, license_type, 
            emirates_id_number, emirates_id_expiry, residency_status, passport_number, passport_expiry, 
            document_url, risk_score, tags } = req.body;
    const result = db.prepare(`INSERT INTO customers (
      full_name, phone, email, license_number, license_country, license_expiry, license_type,
      emirates_id_number, emirates_id_expiry, residency_status, passport_number, passport_expiry,
      document_url, risk_score, tags
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      full_name, phone, email || null, license_number, license_country || null, license_expiry || null, license_type || null,
      emirates_id_number || null, emirates_id_expiry || null, residency_status || null, passport_number || null, passport_expiry || null,
      document_url || null, parseInt(risk_score) || 0, tags || null
    );
    logAudit(req.admin.id, 'create', 'customer', result.lastInsertRowid as number, null, { full_name, email, tags }, req);
    res.redirect("/customers?success=Customer added");
  } catch (error: any) {
    res.redirect("/customers?error=" + encodeURIComponent(error.message));
  }
});

// Bookings
app.get("/bookings", authenticateToken, requirePermission('bookings.view'), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(10, parseInt(req.query.limit as string) || 25));
  const offset = (page - 1) * limit;
  const sortBy = (req.query.sort as string) || 'created_at';
  const sortDir = (req.query.dir as string) === 'asc' ? 'ASC' : 'DESC';
  const search = (req.query.search as string) || '';
  
  const validSortColumns = ['id', 'start_datetime', 'end_datetime', 'total_price', 'status', 'created_at'];
  const orderColumn = validSortColumns.includes(sortBy) ? `b.${sortBy}` : 'b.created_at';
  
  let baseQuery = `FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    LEFT JOIN branches br ON b.branch_id = br.id`;
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (req.query.branch_id) { conditions.push("b.branch_id = ?"); params.push(req.query.branch_id); }
  if (req.query.status) { conditions.push("b.status = ?"); params.push(req.query.status); }
  if (search) {
    conditions.push("(c.full_name LIKE ? OR car.brand LIKE ? OR car.model LIKE ? OR car.plate_number LIKE ? OR CAST(b.id AS TEXT) LIKE ?)");
    const searchPattern = `%${search}%`;
    params.push(searchPattern, searchPattern, searchPattern, searchPattern, searchPattern);
  }
  
  if (conditions.length > 0) baseQuery += " WHERE " + conditions.join(" AND ");
  
  const countResult = db.prepare(`SELECT COUNT(*) as total ${baseQuery}`).get(...params) as any;
  const total = countResult.total;
  const totalPages = Math.ceil(total / limit);
  
  const bookings = db.prepare(`SELECT b.*, c.full_name as customer_name, car.brand, car.model, car.plate_number, br.name as branch_name ${baseQuery} ORDER BY ${orderColumn} ${sortDir} LIMIT ? OFFSET ?`).all(...params, limit, offset);
  const customers = db.prepare("SELECT * FROM customers ORDER BY full_name, created_at DESC").all();
  const availableCars = db.prepare("SELECT * FROM cars WHERE status = 'AVAILABLE' ORDER BY brand, model").all();
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();

  const pagination = { page, limit, total, totalPages };
  res.render("bookings", { active: 'bookings', bookings, customers, availableCars, branches, statuses: BOOKING_STATUSES, filters: req.query, pagination, success: req.query.success, error: req.query.error });
});

app.post("/bookings/add", authenticateToken, requirePermission('bookings.create'), (req, res) => {
  try {
    const { branch_id, customer_id, car_id, start_datetime, end_datetime, pickup_location, dropoff_location, total_price, deposit_amount, force_overlap } = req.body;
    
    // Validate customer documents before booking
    const customer = db.prepare("SELECT * FROM customers WHERE id = ?").get(customer_id) as any;
    if (!customer) {
      return res.redirect("/bookings?error=" + encodeURIComponent("Customer not found"));
    }
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    // Check Emirates ID expiry
    if (customer.emirates_id_expiry) {
      const emiratesIdExpiry = new Date(customer.emirates_id_expiry);
      if (emiratesIdExpiry < today) {
        const t = req.t || ((key: string) => key);
        return res.redirect("/bookings?error=" + encodeURIComponent(t('errors.emirates_id_expired')));
      }
    }
    
    // Check passport expiry
    if (customer.passport_expiry) {
      const passportExpiry = new Date(customer.passport_expiry);
      if (passportExpiry < today) {
        const t = req.t || ((key: string) => key);
        return res.redirect("/bookings?error=" + encodeURIComponent(t('errors.passport_expired')));
      }
    }
    
    // Check license expiry
    if (customer.license_expiry) {
      const licenseExpiry = new Date(customer.license_expiry);
      if (licenseExpiry < today) {
        const t = req.t || ((key: string) => key);
        return res.redirect("/bookings?error=" + encodeURIComponent(t('errors.license_expired')));
      }
    }
    
    // Check for overlapping bookings unless force_overlap is set
    if (!force_overlap) {
      const overlapping = db.prepare(`SELECT b.id, c.full_name as customer_name FROM bookings b 
        LEFT JOIN customers c ON b.customer_id = c.id
        WHERE b.car_id = ? 
        AND b.status IN ('CONFIRMED', 'ACTIVE') 
        AND b.start_datetime < ? 
        AND b.end_datetime > ?`).all(car_id, end_datetime, start_datetime) as any[];
      
      if (overlapping.length > 0) {
        const conflicts = overlapping.map(b => `#${b.id} (${b.customer_name})`).join(', ');
        return res.redirect("/bookings?error=" + encodeURIComponent(`Booking conflicts with existing reservations: ${conflicts}. Check availability before booking.`));
      }
    }
    
    const car = db.prepare("SELECT * FROM cars WHERE id = ?").get(car_id) as any;
    
    // Calculate subtotal and tax
    const taxRateSetting = db.prepare("SELECT value FROM settings WHERE key = 'tax_rate'").get() as any;
    const taxRate = taxRateSetting ? parseFloat(taxRateSetting.value) : 5;
    const totalPriceFloat = parseFloat(total_price);
    const subtotal = totalPriceFloat / (1 + taxRate / 100);
    const taxAmount = totalPriceFloat - subtotal;
    
    // Get insurance excess amount from settings
    const insurancePackage = req.body.insurance_package || 'BASIC';
    const excessSettingKey = insurancePackage === 'PREMIUM' ? 'premium_insurance_excess' : 'basic_insurance_excess';
    const excessSetting = db.prepare("SELECT value FROM settings WHERE key = ?").get(excessSettingKey) as any;
    const excessAmount = excessSetting ? parseFloat(excessSetting.value) : (insurancePackage === 'PREMIUM' ? 1000 : 3000);
    
    const result = db.prepare("INSERT INTO bookings (branch_id, customer_id, car_id, start_datetime, end_datetime, pickup_location, dropoff_location, base_daily_price, subtotal, tax_amount, total_price, deposit_amount, insurance_package, excess_amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED')").run(branch_id || car?.branch_id || null, customer_id, car_id, start_datetime, end_datetime, pickup_location || null, dropoff_location || null, car?.daily_price || 0, subtotal, taxAmount, totalPriceFloat, parseFloat(deposit_amount) || 0, insurancePackage, excessAmount);
    db.prepare("UPDATE cars SET status = 'BOOKED' WHERE id = ?").run(car_id);
    
    // Update customer stats
    db.prepare("UPDATE customers SET total_bookings = total_bookings + 1, total_revenue = total_revenue + ? WHERE id = ?").run(totalPriceFloat || 0, customer_id);
    
    const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(result.lastInsertRowid) as any;
    const branch = branch_id ? db.prepare("SELECT * FROM branches WHERE id = ?").get(branch_id) as any : null;
    const locale = (req as any).locale || 'en';
    const contract = generateContract(booking, customer, car, branch, locale, false);
    db.prepare("UPDATE bookings SET contract_html = ? WHERE id = ?").run(contract, result.lastInsertRowid);
    logAudit(req.admin.id, 'create', 'booking', result.lastInsertRowid as number, null, { customer_id, car_id }, req);
    
    res.redirect("/bookings?success=Booking created");
  } catch (error: any) {
    res.redirect("/bookings?error=" + encodeURIComponent(error.message));
  }
});

app.get("/booking/:id", authenticateToken, requirePermission('bookings.view'), (req, res) => {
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
  const tolls = db.prepare("SELECT * FROM tolls WHERE booking_id = ? ORDER BY toll_date DESC").all(req.params.id);
  const tollTotal = tolls.reduce((sum: number, toll: any) => toll.status !== 'WAIVED' ? sum + toll.amount : sum, 0);
  res.render("booking_detail", { active: 'bookings', booking, damages, fines, tolls, tollTotal, statuses: BOOKING_STATUSES, success: req.query.success, error: req.query.error });
});

app.post("/booking/:id/status", authenticateToken, requirePermission('bookings.status'), (req, res) => {
  try {
    const { status } = req.body;
    const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(req.params.id) as any;
    db.prepare("UPDATE bookings SET status = ? WHERE id = ?").run(status, req.params.id);
    if (status === "COMPLETED" || status === "CANCELLED") {
      db.prepare("UPDATE cars SET status = 'AVAILABLE' WHERE id = ?").run(booking.car_id);
    } else if (status === "ACTIVE" || status === "CONFIRMED") {
      db.prepare("UPDATE cars SET status = 'BOOKED' WHERE id = ?").run(booking.car_id);
    }
    logAudit(req.admin.id, 'status_change', 'booking', parseInt(req.params.id), { status: booking.status }, { status }, req);
    res.redirect("/booking/" + req.params.id + "?success=Status updated");
  } catch (error: any) {
    res.redirect("/booking/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

app.post("/booking/:id/damage", authenticateToken, requirePermission('bookings.edit'), (req, res) => {
  try {
    const { type, description, amount, photo_url } = req.body;
    const result = db.prepare("INSERT INTO damages (booking_id, type, description, amount, photo_url, status) VALUES (?, ?, ?, ?, ?, 'reported')").run(req.params.id, type, description || null, parseFloat(amount) || 0, photo_url || null);
    logAudit(req.admin.id, 'create', 'damage', result.lastInsertRowid as number, null, { booking_id: req.params.id, type, amount }, req);
    res.redirect("/booking/" + req.params.id + "?success=Damage reported");
  } catch (error: any) {
    res.redirect("/booking/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

app.post("/booking/:id/generate-contract", authenticateToken, requirePermission('bookings.edit'), (req, res) => {
  try {
    const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(req.params.id) as any;
    if (!booking) return res.redirect("/booking/" + req.params.id + "?error=Booking not found");
    const customer = db.prepare("SELECT * FROM customers WHERE id = ?").get(booking.customer_id) as any;
    const car = db.prepare("SELECT * FROM cars WHERE id = ?").get(booking.car_id) as any;
    const branch = booking.branch_id ? db.prepare("SELECT * FROM branches WHERE id = ?").get(booking.branch_id) as any : null;
    const locale = (req as any).locale || 'en';
    const contract = generateContract(booking, customer, car, branch, locale, false);
    db.prepare("UPDATE bookings SET contract_html = ? WHERE id = ?").run(contract, req.params.id);
    res.redirect("/booking/" + req.params.id + "?success=Contract generated");
  } catch (error: any) {
    res.redirect("/booking/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

app.post("/booking/:id/sign-contract", authenticateToken, requirePermission('bookings.edit'), (req, res) => {
  try {
    const { signature_data, signature_drawn } = req.body;
    if (!signature_data) return res.redirect("/booking/" + req.params.id + "?error=Signature is required");
    
    // Validate signature was actually drawn (client-side flag)
    if (signature_drawn !== 'true') {
      return res.redirect("/booking/" + req.params.id + "?error=Please draw your signature on the canvas");
    }
    
    // Validate signature data format
    if (!signature_data.startsWith('data:image/png;base64,')) {
      return res.redirect("/booking/" + req.params.id + "?error=Invalid signature format");
    }
    
    // Validate signature is not a blank canvas (check data URL size)
    const base64Data = signature_data.split(',')[1] || '';
    if (base64Data.length < 3000) {
      return res.redirect("/booking/" + req.params.id + "?error=Please draw your signature on the canvas");
    }
    
    // Validate PNG and check for actual drawing content (non-transparent pixels)
    try {
      const buffer = Buffer.from(base64Data, 'base64');
      
      // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
      const pngMagic = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
      const headerValid = pngMagic.every((byte, i) => buffer[i] === byte);
      if (!headerValid) {
        return res.redirect("/booking/" + req.params.id + "?error=Invalid signature image format");
      }
      
      // Parse PNG and count non-transparent pixels (alpha > 0)
      const png = PNG.sync.read(buffer);
      let inkedPixels = 0;
      for (let i = 0; i < png.data.length; i += 4) {
        const alpha = png.data[i + 3]; // Alpha channel
        if (alpha > 0) {
          inkedPixels++;
        }
      }
      
      // Require at least 100 non-transparent pixels (roughly a few strokes)
      // Canvas is 450x150 = 67,500 pixels total
      const minInkedPixels = 100;
      if (inkedPixels < minInkedPixels) {
        return res.redirect("/booking/" + req.params.id + "?error=Please draw a valid signature on the canvas");
      }
    } catch (pngErr) {
      console.error("PNG validation error:", pngErr);
      return res.redirect("/booking/" + req.params.id + "?error=Invalid signature data");
    }
    
    const booking = db.prepare("SELECT b.*, c.full_name as customer_name FROM bookings b LEFT JOIN customers c ON b.customer_id = c.id WHERE b.id = ?").get(req.params.id) as any;
    if (!booking) return res.redirect("/booking/" + req.params.id + "?error=Booking not found");
    if (!booking.contract_html) return res.redirect("/booking/" + req.params.id + "?error=Generate contract first");
    
    const signedAt = new Date().toISOString();
    // Use customer name from database, not client input
    const signerName = booking.customer_name || 'Customer';
    const witnessedBy = req.admin.full_name || req.admin.email;
    
    // Persist witnessed_by in the database
    db.prepare("UPDATE bookings SET contract_signed = 1, signature_data = ?, signed_at = ?, signed_by = ?, witnessed_by = ? WHERE id = ?")
      .run(signature_data, signedAt, signerName, witnessedBy, req.params.id);
    
    logAudit(req.admin.id, 'update', 'booking', parseInt(req.params.id), { contract_signed: 0 }, { contract_signed: 1, signed_at: signedAt, signed_by: signerName, witnessed_by: witnessedBy }, req);
    res.redirect("/booking/" + req.params.id + "?success=Contract signed successfully");
  } catch (error: any) {
    res.redirect("/booking/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

app.get("/booking/:id/download-contract", authenticateToken, requirePermission('bookings.view'), (req, res) => {
  try {
    const booking = db.prepare(`
      SELECT b.*, c.full_name as customer_name, c.phone as customer_phone, c.email as customer_email,
             c.license_number, c.license_country,
             car.brand, car.model, car.plate_number, car.category,
             br.name as branch_name
      FROM bookings b
      LEFT JOIN customers c ON b.customer_id = c.id
      LEFT JOIN cars car ON b.car_id = car.id
      LEFT JOIN branches br ON b.branch_id = br.id
      WHERE b.id = ?
    `).get(req.params.id) as any;
    
    if (!booking || !booking.contract_html) {
      return res.status(404).send("Contract not found");
    }
    
    const signatureSection = booking.signature_data ? `
      <div style="margin-top: 40px; padding: 20px; border-top: 2px solid #e5e7eb;">
        <h3 style="margin: 0 0 15px 0; color: #1f2937;">Customer Signature</h3>
        <img src="${booking.signature_data}" alt="Customer Signature" style="max-width: 300px; height: auto; border: 1px solid #e5e7eb;"/>
        <p style="margin: 10px 0 0 0; font-size: 12px; color: #6b7280;">
          Signed by: ${booking.signed_by || 'Customer'}<br/>
          Date: ${formatDateTime(new Date(booking.signed_at))}${booking.witnessed_by ? `<br/>Witnessed by: ${booking.witnessed_by}` : ''}
        </p>
      </div>
    ` : '';
    
    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Rental Contract #${booking.id}</title>
        <style>
          body { font-family: 'Segoe UI', Arial, sans-serif; padding: 40px; margin: 0; color: #1f2937; }
          @media print { body { padding: 20px; } }
        </style>
      </head>
      <body>
        ${booking.contract_html}
        ${signatureSection}
        <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #e5e7eb; font-size: 11px; color: #9ca3af; text-align: center;">
          Generated on ${formatDateTime(new Date())} | Contract ID: ${booking.id}
        </div>
      </body>
      </html>
    `;
    
    res.setHeader('Content-Type', 'text/html');
    res.setHeader('Content-Disposition', `inline; filename="contract-${booking.id}.html"`);
    res.send(htmlContent);
  } catch (error: any) {
    res.status(500).send("Error generating contract: " + error.message);
  }
});

// Maintenance
app.get("/maintenance", authenticateToken, requirePermission('maintenance.view'), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(10, parseInt(req.query.limit as string) || 25));
  const offset = (page - 1) * limit;
  const sortBy = (req.query.sort as string) || 'created_at';
  const sortDir = (req.query.dir as string) === 'asc' ? 'ASC' : 'DESC';
  const search = (req.query.search as string) || '';
  
  const validSortColumns = ['type', 'status', 'scheduled_date', 'cost', 'created_at'];
  const orderColumn = validSortColumns.includes(sortBy) ? `m.${sortBy}` : 'm.created_at';
  
  let baseQuery = `FROM maintenance m
    LEFT JOIN cars c ON m.car_id = c.id
    LEFT JOIN branches b ON c.branch_id = b.id`;
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (req.query.status) { conditions.push("m.status = ?"); params.push(req.query.status); }
  if (req.query.type) { conditions.push("m.type = ?"); params.push(req.query.type); }
  if (req.query.branch_id) { conditions.push("c.branch_id = ?"); params.push(req.query.branch_id); }
  if (search) {
    conditions.push("(c.brand LIKE ? OR c.model LIKE ? OR c.plate_number LIKE ? OR m.notes LIKE ?)");
    const searchPattern = `%${search}%`;
    params.push(searchPattern, searchPattern, searchPattern, searchPattern);
  }
  
  if (conditions.length > 0) baseQuery += " WHERE " + conditions.join(" AND ");
  
  const countResult = db.prepare(`SELECT COUNT(*) as total ${baseQuery}`).get(...params) as any;
  const total = countResult.total;
  const totalPages = Math.ceil(total / limit);
  
  const records = db.prepare(`SELECT m.*, c.brand, c.model, c.plate_number, b.name as branch_name ${baseQuery} ORDER BY ${orderColumn} ${sortDir} LIMIT ? OFFSET ?`).all(...params, limit, offset);
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  
  const pagination = { page, limit, total, totalPages };
  res.render("maintenance_list", { active: 'maintenance', title: 'Maintenance', records, branches, filters: req.query, pagination, statuses: MAINTENANCE_STATUSES, types: MAINTENANCE_TYPES, success: req.query.success, error: req.query.error });
});

app.get("/maintenance/new", authenticateToken, requirePermission('maintenance.create'), (req, res) => {
  const cars = db.prepare("SELECT * FROM cars ORDER BY brand, model").all();
  res.render("maintenance_form", { active: 'maintenance', title: 'New Maintenance Record', record: req.query.car_id ? { car_id: req.query.car_id } : null, cars, types: MAINTENANCE_TYPES, statuses: MAINTENANCE_STATUSES, error: null });
});

app.get("/maintenance/:id/edit", authenticateToken, requirePermission('maintenance.edit'), (req, res) => {
  const record = db.prepare("SELECT * FROM maintenance WHERE id = ?").get(req.params.id);
  if (!record) return res.redirect("/maintenance?error=Record not found");
  const cars = db.prepare("SELECT * FROM cars ORDER BY brand, model").all();
  res.render("maintenance_form", { active: 'maintenance', title: 'Edit Maintenance Record', record, cars, types: MAINTENANCE_TYPES, statuses: MAINTENANCE_STATUSES, error: null });
});

app.post("/maintenance", authenticateToken, requirePermission('maintenance.create'), (req, res) => {
  try {
    const { 
      car_id, type, status, priority, scheduled_date, 
      odometer_at_service, downtime_hours, labor_cost, parts_cost, external_cost, cost,
      vendor_name, invoice_number, invoice_url, notes 
    } = req.body;
    if (!car_id || !type) return res.redirect("/maintenance/new?error=Car and type are required");
    
    const result = db.prepare(`
      INSERT INTO maintenance (
        car_id, type, status, priority, scheduled_date,
        odometer_at_service, downtime_hours, labor_cost, parts_cost, external_cost, cost,
        vendor_name, invoice_number, invoice_url, notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      parseInt(car_id), type, status || 'PLANNED', priority || 'normal', scheduled_date || null,
      odometer_at_service ? parseInt(odometer_at_service) : null, parseFloat(downtime_hours) || 0,
      parseFloat(labor_cost) || 0, parseFloat(parts_cost) || 0, parseFloat(external_cost) || 0, parseFloat(cost) || 0,
      vendor_name || null, invoice_number || null, invoice_url || null, notes || null, req.admin.id
    );
    
    logAudit(req.admin.id, 'create', 'maintenance', result.lastInsertRowid as number, null, { car_id, type, status, priority }, req);
    res.redirect("/maintenance/" + result.lastInsertRowid + "?success=Work order created");
  } catch (error: any) {
    res.redirect("/maintenance?error=" + encodeURIComponent(error.message));
  }
});

app.post("/maintenance/:id", authenticateToken, requirePermission('maintenance.edit'), (req, res) => {
  try {
    const { 
      type, status, priority, scheduled_date, started_date, completed_date, 
      odometer_at_service, downtime_hours, labor_cost, parts_cost, external_cost, cost,
      vendor_name, invoice_number, invoice_url, notes 
    } = req.body;
    
    const oldRecord = db.prepare("SELECT * FROM maintenance WHERE id = ?").get(req.params.id);
    
    db.prepare(`
      UPDATE maintenance SET 
        type = ?, status = ?, priority = ?, scheduled_date = ?, started_date = ?, completed_date = ?,
        odometer_at_service = ?, downtime_hours = ?, labor_cost = ?, parts_cost = ?, external_cost = ?, cost = ?,
        vendor_name = ?, invoice_number = ?, invoice_url = ?, notes = ?
      WHERE id = ?
    `).run(
      type, status, priority || 'normal', scheduled_date || null, started_date || null, completed_date || null,
      odometer_at_service ? parseInt(odometer_at_service) : null, parseFloat(downtime_hours) || 0,
      parseFloat(labor_cost) || 0, parseFloat(parts_cost) || 0, parseFloat(external_cost) || 0, parseFloat(cost) || 0,
      vendor_name || null, invoice_number || null, invoice_url || null, notes || null,
      req.params.id
    );
    
    logAudit(req.admin.id, 'update', 'maintenance', parseInt(req.params.id), oldRecord, { type, status, priority, cost }, req);
    res.redirect("/maintenance/" + req.params.id + "?success=Work order updated");
  } catch (error: any) {
    res.redirect("/maintenance?error=" + encodeURIComponent(error.message));
  }
});

app.post("/maintenance/:id/complete", authenticateToken, requirePermission('maintenance.edit'), (req, res) => {
  try {
    const record = db.prepare("SELECT * FROM maintenance WHERE id = ?").get(req.params.id) as any;
    db.prepare("UPDATE maintenance SET status = 'COMPLETED', completed_date = date('now'), completed_by = ? WHERE id = ?").run(req.admin.id, req.params.id);
    db.prepare("UPDATE cars SET status = 'AVAILABLE' WHERE id = ?").run(record.car_id);
    logAudit(req.admin.id, 'status_change', 'maintenance', parseInt(req.params.id), { status: record.status }, { status: 'COMPLETED' }, req);
    
    // Redirect back to detail if coming from there, otherwise list
    const referer = req.headers.referer || '';
    if (referer.includes('/maintenance/' + req.params.id)) {
      res.redirect("/maintenance/" + req.params.id + "?success=Work completed");
    } else {
      res.redirect("/maintenance?success=Maintenance completed, car available");
    }
  } catch (error: any) {
    res.redirect("/maintenance?error=" + encodeURIComponent(error.message));
  }
});

app.post("/maintenance/:id/start-workshop", authenticateToken, requirePermission('maintenance.edit'), (req, res) => {
  try {
    const record = db.prepare("SELECT * FROM maintenance WHERE id = ?").get(req.params.id) as any;
    db.prepare("UPDATE maintenance SET status = 'IN_WORKSHOP', started_date = date('now') WHERE id = ?").run(req.params.id);
    db.prepare("UPDATE cars SET status = 'WORKSHOP' WHERE id = ?").run(record.car_id);
    logAudit(req.admin.id, 'status_change', 'maintenance', parseInt(req.params.id), { status: record.status }, { status: 'IN_WORKSHOP' }, req);
    
    // Redirect back to detail if coming from there, otherwise list
    const referer = req.headers.referer || '';
    if (referer.includes('/maintenance/' + req.params.id)) {
      res.redirect("/maintenance/" + req.params.id + "?success=Work started");
    } else {
      res.redirect("/maintenance?success=Car sent to workshop");
    }
  } catch (error: any) {
    res.redirect("/maintenance?error=" + encodeURIComponent(error.message));
  }
});

app.post("/maintenance/:id/delete", authenticateToken, requirePermission('maintenance.delete'), (req, res) => {
  try {
    const oldRecord = db.prepare("SELECT * FROM maintenance WHERE id = ?").get(req.params.id);
    db.prepare("DELETE FROM maintenance WHERE id = ?").run(req.params.id);
    logAudit(req.admin.id, 'delete', 'maintenance', parseInt(req.params.id), oldRecord, null, req);
    res.redirect("/maintenance?success=Record deleted");
  } catch (error: any) {
    res.redirect("/maintenance?error=" + encodeURIComponent(error.message));
  }
});

// Maintenance Detail View
app.get("/maintenance/:id", authenticateToken, requirePermission('maintenance.view'), (req, res) => {
  const record = db.prepare(`
    SELECT m.*, c.brand, c.model, c.plate_number, c.current_odometer, b.name as branch_name
    FROM maintenance m
    LEFT JOIN cars c ON m.car_id = c.id
    LEFT JOIN branches b ON c.branch_id = b.id
    WHERE m.id = ?
  `).get(req.params.id) as any;
  
  if (!record) return res.redirect("/maintenance?error=Record not found");
  
  const parts = db.prepare("SELECT * FROM maintenance_parts WHERE maintenance_id = ? ORDER BY id").all(req.params.id);
  const tasks = db.prepare("SELECT * FROM maintenance_tasks WHERE maintenance_id = ? ORDER BY id").all(req.params.id);
  
  res.render("maintenance_detail", { 
    active: 'maintenance', 
    title: 'Work Order #' + record.id, 
    record, 
    parts, 
    tasks,
    success: req.query.success, 
    error: req.query.error 
  });
});

// Maintenance Parts
app.post("/maintenance/:id/parts", authenticateToken, requirePermission('maintenance.edit'), (req, res) => {
  try {
    const { part_name, part_number, quantity, unit_cost, supplier } = req.body;
    if (!part_name || !quantity || !unit_cost) {
      return res.redirect("/maintenance/" + req.params.id + "?error=Part name, quantity and cost are required");
    }
    
    db.prepare(`
      INSERT INTO maintenance_parts (maintenance_id, part_name, part_number, quantity, unit_cost, vendor)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(req.params.id, part_name, part_number || null, parseInt(quantity), parseFloat(unit_cost), supplier || null);
    
    // Update parts_cost on maintenance record
    const partsTotal = db.prepare("SELECT SUM(quantity * unit_cost) as total FROM maintenance_parts WHERE maintenance_id = ?").get(req.params.id) as any;
    db.prepare("UPDATE maintenance SET parts_cost = ? WHERE id = ?").run(partsTotal.total || 0, req.params.id);
    
    res.redirect("/maintenance/" + req.params.id + "?success=Part added");
  } catch (error: any) {
    res.redirect("/maintenance/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

app.post("/maintenance/:id/parts/:partId/delete", authenticateToken, requirePermission('maintenance.edit'), (req, res) => {
  try {
    db.prepare("DELETE FROM maintenance_parts WHERE id = ? AND maintenance_id = ?").run(req.params.partId, req.params.id);
    
    // Update parts_cost on maintenance record
    const partsTotal = db.prepare("SELECT SUM(quantity * unit_cost) as total FROM maintenance_parts WHERE maintenance_id = ?").get(req.params.id) as any;
    db.prepare("UPDATE maintenance SET parts_cost = ? WHERE id = ?").run(partsTotal.total || 0, req.params.id);
    
    res.redirect("/maintenance/" + req.params.id + "?success=Part removed");
  } catch (error: any) {
    res.redirect("/maintenance/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

// Maintenance Tasks
app.post("/maintenance/:id/tasks", authenticateToken, requirePermission('maintenance.edit'), (req, res) => {
  try {
    const { description, labor_hours, technician_name } = req.body;
    if (!description) {
      return res.redirect("/maintenance/" + req.params.id + "?error=Task description is required");
    }
    
    db.prepare(`
      INSERT INTO maintenance_tasks (maintenance_id, task_name, description, estimated_hours, status)
      VALUES (?, ?, ?, ?, 'pending')
    `).run(req.params.id, description, technician_name ? 'Assigned to: ' + technician_name : null, parseFloat(labor_hours) || null);
    
    res.redirect("/maintenance/" + req.params.id + "?success=Task added");
  } catch (error: any) {
    res.redirect("/maintenance/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

app.post("/maintenance/:id/tasks/:taskId/toggle", authenticateToken, requirePermission('maintenance.edit'), (req, res) => {
  try {
    const task = db.prepare("SELECT * FROM maintenance_tasks WHERE id = ? AND maintenance_id = ?").get(req.params.taskId, req.params.id) as any;
    if (task) {
      const newStatus = task.status === 'completed' ? 'pending' : 'completed';
      db.prepare("UPDATE maintenance_tasks SET status = ?, completed_at = ? WHERE id = ?").run(newStatus, newStatus === 'completed' ? new Date().toISOString() : null, req.params.taskId);
    }
    res.redirect("/maintenance/" + req.params.id);
  } catch (error: any) {
    res.redirect("/maintenance/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

app.post("/maintenance/:id/tasks/:taskId/delete", authenticateToken, requirePermission('maintenance.edit'), (req, res) => {
  try {
    db.prepare("DELETE FROM maintenance_tasks WHERE id = ? AND maintenance_id = ?").run(req.params.taskId, req.params.id);
    res.redirect("/maintenance/" + req.params.id + "?success=Task deleted");
  } catch (error: any) {
    res.redirect("/maintenance/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

// ==================== INSPECTIONS ====================

app.get("/inspections", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(10, parseInt(req.query.limit as string) || 25));
  const offset = (page - 1) * limit;
  const sort = (req.query.sort as string) || 'created_at';
  const dir = (req.query.dir as string) === 'asc' ? 'ASC' : 'DESC';
  const search = (req.query.search as string) || '';
  const typeFilter = (req.query.type as string) || '';
  const statusFilter = (req.query.status as string) || '';

  const validSortColumns = ['id', 'created_at', 'inspection_type', 'status'];
  const orderColumn = validSortColumns.includes(sort) ? `i.${sort}` : 'i.created_at';

  let baseQuery = `FROM inspections i
    LEFT JOIN cars c ON i.car_id = c.id`;
  const conditions: string[] = [];
  const params: any[] = [];

  if (typeFilter) { conditions.push("i.inspection_type = ?"); params.push(typeFilter); }
  if (statusFilter) { conditions.push("i.status = ?"); params.push(statusFilter); }
  if (search) {
    conditions.push("(c.brand LIKE ? OR c.model LIKE ? OR c.plate_number LIKE ?)");
    const searchPattern = `%${search}%`;
    params.push(searchPattern, searchPattern, searchPattern);
  }

  if (conditions.length > 0) baseQuery += " WHERE " + conditions.join(" AND ");

  const countResult = db.prepare(`SELECT COUNT(*) as total ${baseQuery}`).get(...params) as any;
  const total = countResult.total;
  const totalPages = Math.ceil(total / limit);

  const inspections = db.prepare(`SELECT i.*, c.brand, c.model, c.plate_number ${baseQuery} ORDER BY ${orderColumn} ${dir} LIMIT ? OFFSET ?`).all(...params, limit, offset);

  res.render("inspections_list", {
    active: 'inspections',
    title: 'Inspections',
    admin: (req as any).admin,
    inspections,
    page, limit, total, totalPages,
    search, typeFilter, statusFilter,
    sort, dir,
    success: req.query.success,
    error: req.query.error
  });
});

app.get("/inspections/new", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  const cars = db.prepare("SELECT * FROM cars ORDER BY brand, model").all();
  const bookings = db.prepare(`SELECT b.id, c.full_name as customer_name, car.plate_number
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    WHERE b.status IN ('ACTIVE', 'CONFIRMED')
    ORDER BY b.created_at DESC`).all();

  res.render("inspection_form", {
    active: 'inspections',
    title: 'New Inspection',
    admin: (req as any).admin,
    inspection: null,
    cars,
    bookings,
    error: req.query.error
  });
});

app.get("/inspections/:id", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  const inspection = db.prepare(`SELECT i.*, c.brand, c.model, c.plate_number
    FROM inspections i
    LEFT JOIN cars c ON i.car_id = c.id
    WHERE i.id = ?`).get(req.params.id) as any;

  if (!inspection) return res.redirect("/inspections?error=Inspection not found");

  const damages = db.prepare("SELECT * FROM damages WHERE inspection_id = ? ORDER BY created_at DESC").all(req.params.id);
  const items = db.prepare("SELECT * FROM inspection_items WHERE inspection_id = ? ORDER BY id").all(req.params.id);

  res.render("inspection_detail", {
    active: 'inspections',
    title: 'Inspection #' + inspection.id,
    admin: (req as any).admin,
    inspection,
    damages,
    items,
    success: req.query.success,
    error: req.query.error
  });
});

app.get("/inspections/:id/edit", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  const inspection = db.prepare("SELECT * FROM inspections WHERE id = ?").get(req.params.id);
  if (!inspection) return res.redirect("/inspections?error=Inspection not found");

  const cars = db.prepare("SELECT * FROM cars ORDER BY brand, model").all();
  const bookings = db.prepare(`SELECT b.id, c.full_name as customer_name, car.plate_number
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    ORDER BY b.created_at DESC`).all();

  res.render("inspection_form", {
    active: 'inspections',
    title: 'Edit Inspection',
    admin: (req as any).admin,
    inspection,
    cars,
    bookings,
    error: req.query.error
  });
});

app.post("/inspections", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  try {
    const { car_id, booking_id, inspection_type, status, overall_condition, odometer_reading, fuel_level, cleanliness_score, notes } = req.body;

    if (!car_id || !inspection_type) {
      return res.redirect("/inspections/new?error=Vehicle and type are required");
    }

    const result = db.prepare(`
      INSERT INTO inspections (car_id, booking_id, inspection_type, status, overall_condition, odometer_reading, fuel_level, cleanliness_score, notes, inspector_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      car_id,
      booking_id || null,
      inspection_type,
      status || 'pending',
      overall_condition || null,
      odometer_reading ? parseInt(odometer_reading) : null,
      fuel_level ? parseInt(fuel_level) : null,
      cleanliness_score ? parseInt(cleanliness_score) : null,
      notes || null,
      (req as any).admin?.id || null
    );

    // Update car odometer if provided
    if (odometer_reading) {
      db.prepare("UPDATE cars SET current_odometer = ? WHERE id = ? AND (current_odometer IS NULL OR current_odometer < ?)").run(parseInt(odometer_reading), car_id, parseInt(odometer_reading));
    }

    logAudit(db, (req as any).admin?.id, 'create', 'inspection', result.lastInsertRowid, null, req.body, req.ip);
    res.redirect("/inspections/" + result.lastInsertRowid + "?success=Inspection created");
  } catch (error: any) {
    res.redirect("/inspections/new?error=" + encodeURIComponent(error.message));
  }
});

app.post("/inspections/:id", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  try {
    const inspection = db.prepare("SELECT * FROM inspections WHERE id = ?").get(req.params.id) as any;
    if (!inspection) return res.redirect("/inspections?error=Inspection not found");

    const { car_id, booking_id, inspection_type, status, overall_condition, odometer_reading, fuel_level, cleanliness_score, notes } = req.body;

    db.prepare(`
      UPDATE inspections SET car_id = ?, booking_id = ?, inspection_type = ?, status = ?, overall_condition = ?, odometer_reading = ?, fuel_level = ?, cleanliness_score = ?, notes = ?
      WHERE id = ?
    `).run(
      car_id,
      booking_id || null,
      inspection_type,
      status || 'pending',
      overall_condition || null,
      odometer_reading ? parseInt(odometer_reading) : null,
      fuel_level ? parseInt(fuel_level) : null,
      cleanliness_score ? parseInt(cleanliness_score) : null,
      notes || null,
      req.params.id
    );

    logAudit(db, (req as any).admin?.id, 'update', 'inspection', req.params.id, inspection, req.body, req.ip);
    res.redirect("/inspections/" + req.params.id + "?success=Inspection updated");
  } catch (error: any) {
    res.redirect("/inspections/" + req.params.id + "/edit?error=" + encodeURIComponent(error.message));
  }
});

app.post("/inspections/:id/complete", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  try {
    const inspection = db.prepare("SELECT * FROM inspections WHERE id = ?").get(req.params.id) as any;
    
    if (!inspection) {
      return res.redirect("/inspections?error=Inspection not found");
    }
    
    // If this is a return inspection with a booking, calculate operational charges
    if (inspection.booking_id && inspection.inspection_type === 'RETURN') {
      const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(inspection.booking_id) as any;
      
      if (booking) {
        // Get pickup inspection
        const pickupInspection = db.prepare("SELECT * FROM inspections WHERE booking_id = ? AND inspection_type = 'PICKUP' ORDER BY created_at ASC LIMIT 1").get(inspection.booking_id) as any;
        
        let extraKmCharged = 0;
        let refuelCharged = 0;
        
        // Calculate extra km charge
        if (pickupInspection && inspection.odometer_reading && pickupInspection.odometer_reading) {
          const totalDays = Math.ceil((new Date(booking.end_datetime).getTime() - new Date(booking.start_datetime).getTime()) / (1000 * 60 * 60 * 24));
          const allowedKm = totalDays * 200; // 200 km per day standard
          const actualKm = inspection.odometer_reading - pickupInspection.odometer_reading;
          const extraKm = Math.max(0, actualKm - allowedKm);
          
          if (extraKm > 0) {
            const extraKmRateSetting = db.prepare("SELECT value FROM settings WHERE key = 'extra_km_rate'").get() as any;
            const extraKmRate = extraKmRateSetting ? parseFloat(extraKmRateSetting.value) : 1.5;
            extraKmCharged = extraKm * extraKmRate;
          }
        }
        
        // Calculate refuel charge
        if (pickupInspection && inspection.fuel_level !== null && pickupInspection.fuel_level !== null) {
          if (inspection.fuel_level < pickupInspection.fuel_level) {
            const refuelFeeSetting = db.prepare("SELECT value FROM settings WHERE key = 'refuel_fee'").get() as any;
            refuelCharged = refuelFeeSetting ? parseFloat(refuelFeeSetting.value) : 150;
          }
        }
        
        // Update booking with operational charges
        if (extraKmCharged > 0 || refuelCharged > 0) {
          db.prepare("UPDATE bookings SET extra_km_charged = ?, refuel_charged = ? WHERE id = ?").run(extraKmCharged, refuelCharged, inspection.booking_id);
        }
      }
    }
    
    db.prepare("UPDATE inspections SET status = 'completed' WHERE id = ?").run(req.params.id);
    logAudit(db, (req as any).admin?.id, 'update', 'inspection', req.params.id, { status: 'pending' }, { status: 'completed' }, req.ip);
    res.redirect("/inspections/" + req.params.id + "?success=Inspection completed");
  } catch (error: any) {
    res.redirect("/inspections/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

// Inspection Damages
app.post("/inspections/:id/damages", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  try {
    const inspection = db.prepare("SELECT * FROM inspections WHERE id = ?").get(req.params.id) as any;
    if (!inspection) return res.redirect("/inspections?error=Inspection not found");

    const { type, location, severity, repair_cost_estimate, description } = req.body;

    if (!type) {
      return res.redirect("/inspections/" + req.params.id + "?error=Damage type is required");
    }

    db.prepare(`
      INSERT INTO damages (car_id, booking_id, inspection_id, type, location, severity, repair_cost_estimate, description, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'reported')
    `).run(
      inspection.car_id,
      inspection.booking_id || null,
      req.params.id,
      type,
      location || null,
      severity || 'minor',
      repair_cost_estimate ? parseFloat(repair_cost_estimate) : 0,
      description || null
    );

    res.redirect("/inspections/" + req.params.id + "?success=Damage reported");
  } catch (error: any) {
    res.redirect("/inspections/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

app.post("/inspections/:id/damages/:damageId/status", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['reported', 'assessed', 'repaired', 'billed'];
    if (!validStatuses.includes(status)) {
      return res.redirect("/inspections/" + req.params.id + "?error=Invalid status");
    }

    const updateFields = status === 'repaired' 
      ? "status = ?, resolved_at = datetime('now'), resolved_by = ?" 
      : "status = ?";
    const updateParams = status === 'repaired' 
      ? [status, (req as any).admin?.id, req.params.damageId] 
      : [status, req.params.damageId];

    db.prepare(`UPDATE damages SET ${updateFields} WHERE id = ?`).run(...updateParams);
    res.redirect("/inspections/" + req.params.id + "?success=Damage status updated");
  } catch (error: any) {
    res.redirect("/inspections/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

app.post("/inspections/:id/damages/:damageId/delete", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  try {
    db.prepare("DELETE FROM damages WHERE id = ? AND inspection_id = ?").run(req.params.damageId, req.params.id);
    res.redirect("/inspections/" + req.params.id + "?success=Damage deleted");
  } catch (error: any) {
    res.redirect("/inspections/" + req.params.id + "?error=" + encodeURIComponent(error.message));
  }
});

// Fines
app.get("/fines", authenticateToken, requirePermission('fines.view'), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(10, parseInt(req.query.limit as string) || 25));
  const offset = (page - 1) * limit;
  const sortBy = (req.query.sort as string) || 'created_at';
  const sortDir = (req.query.dir as string) === 'asc' ? 'ASC' : 'DESC';
  const search = (req.query.search as string) || '';
  
  const validSortColumns = ['fine_type', 'amount', 'status', 'fine_date', 'created_at'];
  const orderColumn = validSortColumns.includes(sortBy) ? `f.${sortBy}` : 'f.created_at';
  
  let baseQuery = `FROM fines f
    LEFT JOIN customers c ON f.customer_id = c.id
    LEFT JOIN cars car ON f.car_id = car.id`;
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (req.query.status) { conditions.push("f.status = ?"); params.push(req.query.status); }
  if (req.query.branch_id) { conditions.push("car.branch_id = ?"); params.push(req.query.branch_id); }
  if (search) {
    conditions.push("(c.full_name LIKE ? OR car.plate_number LIKE ? OR f.fine_type LIKE ?)");
    const searchPattern = `%${search}%`;
    params.push(searchPattern, searchPattern, searchPattern);
  }
  
  if (conditions.length > 0) baseQuery += " WHERE " + conditions.join(" AND ");
  
  const countResult = db.prepare(`SELECT COUNT(*) as total ${baseQuery}`).get(...params) as any;
  const total = countResult.total;
  const totalPages = Math.ceil(total / limit);
  
  const fines = db.prepare(`SELECT f.*, c.full_name as customer_name, car.plate_number, car.brand, car.model ${baseQuery} ORDER BY ${orderColumn} ${sortDir} LIMIT ? OFFSET ?`).all(...params, limit, offset);
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  
  const pagination = { page, limit, total, totalPages };
  res.render("fines_list", { active: 'fines', title: 'Fines', fines, branches, filters: req.query, pagination, statuses: FINE_STATUSES, success: req.query.success, error: req.query.error });
});

app.get("/fines/new", authenticateToken, requirePermission('fines.create'), (req, res) => {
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

app.get("/fines/:id/edit", authenticateToken, requirePermission('fines.edit'), (req, res) => {
  const fine = db.prepare("SELECT * FROM fines WHERE id = ?").get(req.params.id);
  if (!fine) return res.redirect("/fines?error=Fine not found");
  const customers = db.prepare("SELECT * FROM customers ORDER BY full_name, created_at DESC").all();
  const cars = db.prepare("SELECT * FROM cars ORDER BY brand, model").all();
  const bookings = db.prepare(`SELECT b.id, c.full_name as customer_name, car.plate_number
    FROM bookings b LEFT JOIN customers c ON b.customer_id = c.id LEFT JOIN cars car ON b.car_id = car.id
    ORDER BY b.created_at DESC`).all();
  res.render("fine_form", { active: 'fines', title: 'Edit Fine', fine, customers, cars, bookings, statuses: FINE_STATUSES, error: null });
});

app.post("/fines", authenticateToken, requirePermission('fines.create'), (req, res) => {
  try {
    const { booking_id, customer_id, car_id, fine_type, authority_name, fine_date, amount, status, document_url } = req.body;
    if (!customer_id || !car_id || !fine_type || !amount) return res.redirect("/fines/new?error=Customer, car, type, and amount are required");
    const result = db.prepare("INSERT INTO fines (booking_id, customer_id, car_id, fine_type, authority_name, fine_date, amount, status, document_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(booking_id || null, parseInt(customer_id), parseInt(car_id), fine_type, authority_name || null, fine_date || null, parseFloat(amount), status || 'PENDING', document_url || null);
    logAudit(req.admin.id, 'create', 'fine', result.lastInsertRowid as number, null, { fine_type, amount, customer_id }, req);
    res.redirect("/fines?success=Fine created");
  } catch (error: any) {
    res.redirect("/fines?error=" + encodeURIComponent(error.message));
  }
});

app.post("/fines/:id", authenticateToken, requirePermission('fines.edit'), (req, res) => {
  try {
    const { fine_type, authority_name, fine_date, amount, status, document_url } = req.body;
    const oldFine = db.prepare("SELECT * FROM fines WHERE id = ?").get(req.params.id);
    db.prepare("UPDATE fines SET fine_type = ?, authority_name = ?, fine_date = ?, amount = ?, status = ?, document_url = ? WHERE id = ?").run(fine_type, authority_name || null, fine_date || null, parseFloat(amount), status, document_url || null, req.params.id);
    logAudit(req.admin.id, 'update', 'fine', parseInt(req.params.id), oldFine, { fine_type, amount, status }, req);
    res.redirect("/fines?success=Fine updated");
  } catch (error: any) {
    res.redirect("/fines?error=" + encodeURIComponent(error.message));
  }
});

app.post("/fines/:id/status", authenticateToken, requirePermission('fines.edit'), (req, res) => {
  try {
    const oldFine = db.prepare("SELECT status FROM fines WHERE id = ?").get(req.params.id) as any;
    db.prepare("UPDATE fines SET status = ? WHERE id = ?").run(req.body.status, req.params.id);
    logAudit(req.admin.id, 'status_change', 'fine', parseInt(req.params.id), { status: oldFine?.status }, { status: req.body.status }, req);
    res.redirect("/fines?success=Fine status updated");
  } catch (error: any) {
    res.redirect("/fines?error=" + encodeURIComponent(error.message));
  }
});

app.post("/fines/:id/delete", authenticateToken, requirePermission('fines.delete'), (req, res) => {
  try {
    const oldFine = db.prepare("SELECT * FROM fines WHERE id = ?").get(req.params.id);
    db.prepare("DELETE FROM fines WHERE id = ?").run(req.params.id);
    logAudit(req.admin.id, 'delete', 'fine', parseInt(req.params.id), oldFine, null, req);
    res.redirect("/fines?success=Fine deleted");
  } catch (error: any) {
    res.redirect("/fines?error=" + encodeURIComponent(error.message));
  }
});

// Tolls / Salik Management
app.get("/tolls", authenticateToken, requirePermission('tolls.view'), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(10, parseInt(req.query.limit as string) || 25));
  const offset = (page - 1) * limit;
  const booking_id = (req.query.booking_id as string) || '';
  const car_id = (req.query.car_id as string) || '';
  const status = (req.query.status as string) || '';
  const date_from = (req.query.date_from as string) || '';
  const date_to = (req.query.date_to as string) || '';
  const sortBy = (req.query.sort as string) || 'toll_date';
  const sortOrder = (req.query.order as string) === 'ASC' ? 'ASC' : 'DESC';
  
  let whereClause = "1=1";
  const params: any[] = [];
  
  if (booking_id) { whereClause += " AND t.booking_id = ?"; params.push(parseInt(booking_id)); }
  if (car_id) { whereClause += " AND t.car_id = ?"; params.push(parseInt(car_id)); }
  if (status) { whereClause += " AND t.status = ?"; params.push(status); }
  if (date_from) { whereClause += " AND t.toll_date >= ?"; params.push(date_from); }
  if (date_to) { whereClause += " AND t.toll_date <= ?"; params.push(date_to); }
  
  const total = (db.prepare(`SELECT COUNT(*) as count FROM tolls t WHERE ${whereClause}`).get(...params) as any).count;
  const totalPages = Math.ceil(total / limit);
  
  const validSortColumns = ['toll_date', 'amount', 'status'];
  const sortColumn = validSortColumns.includes(sortBy) ? sortBy : 'toll_date';
  
  const tolls = db.prepare(`
    SELECT t.*, 
           car.brand, car.model, car.plate_number,
           b.id as booking_number, 
           c.full_name as customer_name
    FROM tolls t
    LEFT JOIN cars car ON t.car_id = car.id
    LEFT JOIN bookings b ON t.booking_id = b.id
    LEFT JOIN customers c ON b.customer_id = c.id
    WHERE ${whereClause}
    ORDER BY t.${sortColumn} ${sortOrder}, t.created_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);

  // Fetch bookings and cars for filters
  const bookings = db.prepare(`
    SELECT b.id, c.full_name as customer_name, b.car_id
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    WHERE b.status IN ('ACTIVE', 'PENDING', 'COMPLETED')
    ORDER BY b.id DESC
    LIMIT 100
  `).all();

  const cars = db.prepare(`
    SELECT id, plate_number, brand, model
    FROM cars
    WHERE status = 'AVAILABLE' OR status = 'RENTED'
    ORDER BY plate_number
  `).all();
  
  const pagination = { page, limit, total, totalPages };
  const filters = { booking_id, car_id, status, date_from, date_to };
  res.render("tolls", { 
    active: 'tolls', 
    tolls, 
    bookings,
    cars,
    filters, 
    pagination, 
    sortBy, 
    sortOrder,
    query: req.query,
    hasPermission: (permission: string) => hasPermissionHelper(req.admin, permission)
  });
});

app.get("/tolls/new", authenticateToken, requirePermission('tolls.create'), (req, res) => {
  const bookings = db.prepare(`
    SELECT b.id, c.full_name as customer_name, b.car_id
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    WHERE b.status IN ('ACTIVE', 'PENDING')
    ORDER BY b.id DESC
  `).all();

  const cars = db.prepare(`
    SELECT id, plate_number, make, model
    FROM cars
    WHERE status = 'AVAILABLE' OR status = 'RENTED'
    ORDER BY plate_number
  `).all();

  res.render("toll_form", { active: 'tolls', toll: null, bookings, cars });
});

app.post("/tolls/add", authenticateToken, requirePermission('tolls.create'), (req, res) => {
  try {
    const { booking_id, car_id, toll_date, amount, location, description, status } = req.body;
    
    if (!car_id || !toll_date || !amount) {
      return res.redirect("/tolls?error=Missing required fields");
    }

    const result = db.prepare(`
      INSERT INTO tolls (booking_id, car_id, toll_date, amount, location, description, status, created_by) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      booking_id || null, 
      parseInt(car_id), 
      toll_date, 
      parseFloat(amount), 
      location || null, 
      description || null, 
      status || 'PENDING', 
      req.admin.id
    );
    
    logAudit(req.admin.id, 'create', 'toll', result.lastInsertRowid as number, null, { 
      car_id, 
      booking_id: booking_id || null,
      amount, 
      toll_date, 
      location 
    }, req);
    
    res.redirect("/tolls?success=Toll charge added successfully");
  } catch (error: any) {
    res.redirect("/tolls?error=" + encodeURIComponent(error.message));
  }
});

app.get("/tolls/:id/edit", authenticateToken, requirePermission('tolls.edit'), (req, res) => {
  try {
    const toll = db.prepare("SELECT * FROM tolls WHERE id = ?").get(req.params.id) as any;
    
    if (!toll) {
      return res.status(404).json({ error: "Toll not found" });
    }

    // Convert date format from dd/mm/yyyy to yyyy-mm-dd for HTML5 date input
    if (toll.toll_date && /^\d{2}\/\d{2}\/\d{4}/.test(toll.toll_date)) {
      const [day, month, year] = toll.toll_date.split('/');
      toll.toll_date = `${year}-${month}-${day}`;
    }

    res.json(toll);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/tolls/:id", authenticateToken, requirePermission('tolls.edit'), (req, res) => {
  try {
    const { booking_id, car_id, toll_date, amount, location, description, status } = req.body;
    const oldToll = db.prepare("SELECT * FROM tolls WHERE id = ?").get(req.params.id);
    
    if (!oldToll) {
      return res.redirect("/tolls?error=Toll not found");
    }

    db.prepare(`
      UPDATE tolls 
      SET booking_id = ?, car_id = ?, toll_date = ?, amount = ?, location = ?, description = ?, status = ?
      WHERE id = ?
    `).run(
      booking_id || null,
      parseInt(car_id),
      toll_date,
      parseFloat(amount),
      location || null,
      description || null,
      status,
      req.params.id
    );
    
    logAudit(req.admin.id, 'update', 'toll', parseInt(req.params.id), oldToll, { 
      car_id, 
      booking_id: booking_id || null,
      amount, 
      toll_date, 
      location,
      status 
    }, req);
    
    res.redirect("/tolls?success=Toll updated successfully");
  } catch (error: any) {
    res.redirect("/tolls?error=" + encodeURIComponent(error.message));
  }
});

app.post("/tolls/:id/delete", authenticateToken, requirePermission('tolls.delete'), (req, res) => {
  try {
    const oldToll = db.prepare("SELECT * FROM tolls WHERE id = ?").get(req.params.id);
    
    if (!oldToll) {
      return res.redirect("/tolls?error=Toll not found");
    }

    db.prepare("DELETE FROM tolls WHERE id = ?").run(req.params.id);
    
    logAudit(req.admin.id, 'delete', 'toll', parseInt(req.params.id), oldToll, null, req);
    res.redirect("/tolls?success=Toll deleted successfully");
  } catch (error: any) {
    res.redirect("/tolls?error=" + encodeURIComponent(error.message));
  }
});

// Rates
app.get("/rates", authenticateToken, requirePermission('rates.view'), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(10, parseInt(req.query.limit as string) || 25));
  const offset = (page - 1) * limit;
  const sortBy = (req.query.sort as string) || 'car_category';
  const sortDir = (req.query.dir as string) === 'asc' ? 'ASC' : 'DESC';
  const search = (req.query.search as string) || '';
  
  const validSortColumns = ['car_category', 'season', 'sales_channel', 'min_days', 'daily_rate', 'is_active'];
  const orderColumn = validSortColumns.includes(sortBy) ? sortBy : 'car_category';
  
  let baseQuery = `FROM rate_tables`;
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (req.query.category) { conditions.push("car_category = ?"); params.push(req.query.category); }
  if (req.query.season) { conditions.push("season = ?"); params.push(req.query.season); }
  if (search) {
    conditions.push("(car_category LIKE ? OR season LIKE ? OR sales_channel LIKE ?)");
    const searchPattern = `%${search}%`;
    params.push(searchPattern, searchPattern, searchPattern);
  }
  
  if (conditions.length > 0) baseQuery += " WHERE " + conditions.join(" AND ");
  
  const countResult = db.prepare(`SELECT COUNT(*) as total ${baseQuery}`).get(...params) as any;
  const total = countResult.total;
  const totalPages = Math.ceil(total / limit);
  
  const rates = db.prepare(`SELECT * ${baseQuery} ORDER BY ${orderColumn} ${sortDir} LIMIT ? OFFSET ?`).all(...params, limit, offset);
  
  const pagination = { page, limit, total, totalPages };
  res.render("rates_list", { active: 'rates', title: 'Rate Tables', rates, filters: req.query, pagination, categories: getCategories(), seasons: SEASONS, channels: CHANNELS, success: req.query.success, error: req.query.error });
});

app.get("/rates/new", authenticateToken, requirePermission('rates.create'), (req, res) => {
  res.render("rate_form", { active: 'rates', title: 'New Rate Rule', rate: null, categories: getCategories(), seasons: SEASONS, channels: CHANNELS, error: null });
});

app.get("/rates/:id/edit", authenticateToken, requirePermission('rates.edit'), (req, res) => {
  const rate = db.prepare("SELECT * FROM rate_tables WHERE id = ?").get(req.params.id);
  if (!rate) return res.redirect("/rates?error=Rate not found");
  res.render("rate_form", { active: 'rates', title: 'Edit Rate Rule', rate, categories: getCategories(), seasons: SEASONS, channels: CHANNELS, error: null });
});

app.post("/rates", authenticateToken, requirePermission('rates.create'), (req, res) => {
  try {
    const { car_category, season, sales_channel, min_days, daily_rate, discount_percent, is_active } = req.body;
    if (!car_category || !season || !sales_channel || !daily_rate) return res.redirect("/rates/new?error=Category, season, channel, and rate are required");
    const result = db.prepare("INSERT INTO rate_tables (car_category, season, sales_channel, min_days, daily_rate, discount_percent, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)").run(car_category, season, sales_channel, parseInt(min_days) || 1, parseFloat(daily_rate), parseFloat(discount_percent) || 0, is_active === 'on' ? 1 : 0);
    logAudit(req.admin.id, 'create', 'rate', result.lastInsertRowid as number, null, { car_category, season, daily_rate }, req);
    res.redirect("/rates?success=Rate rule created");
  } catch (error: any) {
    res.redirect("/rates?error=" + encodeURIComponent(error.message));
  }
});

app.post("/rates/:id", authenticateToken, requirePermission('rates.edit'), (req, res) => {
  try {
    const { car_category, season, sales_channel, min_days, daily_rate, discount_percent, is_active } = req.body;
    const oldRate = db.prepare("SELECT * FROM rate_tables WHERE id = ?").get(req.params.id);
    db.prepare("UPDATE rate_tables SET car_category = ?, season = ?, sales_channel = ?, min_days = ?, daily_rate = ?, discount_percent = ?, is_active = ? WHERE id = ?").run(car_category, season, sales_channel, parseInt(min_days) || 1, parseFloat(daily_rate), parseFloat(discount_percent) || 0, is_active === 'on' ? 1 : 0, req.params.id);
    logAudit(req.admin.id, 'update', 'rate', parseInt(req.params.id), oldRate, { car_category, season, daily_rate }, req);
    res.redirect("/rates?success=Rate rule updated");
  } catch (error: any) {
    res.redirect("/rates?error=" + encodeURIComponent(error.message));
  }
});

app.post("/rates/:id/toggle", authenticateToken, requirePermission('rates.edit'), (req, res) => {
  try {
    const oldRate = db.prepare("SELECT is_active FROM rate_tables WHERE id = ?").get(req.params.id) as any;
    db.prepare("UPDATE rate_tables SET is_active = NOT is_active WHERE id = ?").run(req.params.id);
    logAudit(req.admin.id, 'toggle', 'rate', parseInt(req.params.id), { is_active: oldRate?.is_active }, { is_active: !oldRate?.is_active }, req);
    res.redirect("/rates?success=Rate status toggled");
  } catch (error: any) {
    res.redirect("/rates?error=" + encodeURIComponent(error.message));
  }
});

app.post("/rates/:id/delete", authenticateToken, requirePermission('rates.delete'), (req, res) => {
  try {
    const oldRate = db.prepare("SELECT * FROM rate_tables WHERE id = ?").get(req.params.id);
    db.prepare("DELETE FROM rate_tables WHERE id = ?").run(req.params.id);
    logAudit(req.admin.id, 'delete', 'rate', parseInt(req.params.id), oldRate, null, req);
    res.redirect("/rates?success=Rate rule deleted");
  } catch (error: any) {
    res.redirect("/rates?error=" + encodeURIComponent(error.message));
  }
});

app.get("/api/rates/calculate", authenticateToken, requireAPIPermission('rates.view'), (req, res) => {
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

// Booking Overlap Detection API
app.get("/api/bookings/check-overlap", authenticateToken, requireAPIPermission('bookings.view'), (req, res) => {
  const { car_id, start_datetime, end_datetime, exclude_booking_id } = req.query;
  if (!car_id || !start_datetime || !end_datetime) {
    return res.status(400).json({ error: 'car_id, start_datetime, and end_datetime are required' });
  }
  
  let query = `SELECT b.*, c.full_name as customer_name FROM bookings b 
    LEFT JOIN customers c ON b.customer_id = c.id
    WHERE b.car_id = ? 
    AND b.status IN ('CONFIRMED', 'ACTIVE') 
    AND b.start_datetime < ? 
    AND b.end_datetime > ?`;
  const params: any[] = [car_id, end_datetime, start_datetime];
  
  if (exclude_booking_id) {
    query += " AND b.id != ?";
    params.push(exclude_booking_id);
  }
  
  const overlapping = db.prepare(query).all(...params);
  
  if (overlapping.length > 0) {
    return res.json({
      hasOverlap: true,
      conflicts: overlapping.map((b: any) => ({
        id: b.id,
        customer_name: b.customer_name,
        start_datetime: b.start_datetime,
        end_datetime: b.end_datetime,
        status: b.status
      }))
    });
  }
  
  res.json({ hasOverlap: false, conflicts: [] });
});

// Get car availability calendar
app.get("/api/cars/:id/bookings", authenticateToken, requireAPIPermission('bookings.view'), (req, res) => {
  const bookings = db.prepare(`SELECT b.id, b.start_datetime, b.end_datetime, b.status, c.full_name as customer_name 
    FROM bookings b 
    LEFT JOIN customers c ON b.customer_id = c.id
    WHERE b.car_id = ? AND b.status IN ('CONFIRMED', 'ACTIVE', 'COMPLETED') 
    ORDER BY b.start_datetime`).all(req.params.id);
  res.json(bookings);
});

// Calculate suggested pricing and deposit
app.get("/api/bookings/calculate-price", authenticateToken, requireAPIPermission('bookings.view'), (req, res) => {
  const { car_id, start_datetime, end_datetime, season, channel } = req.query;
  if (!car_id || !start_datetime || !end_datetime) {
    return res.status(400).json({ error: 'car_id, start_datetime, and end_datetime are required' });
  }
  
  const car = db.prepare("SELECT * FROM cars WHERE id = ?").get(car_id) as any;
  if (!car) return res.status(404).json({ error: 'Car not found' });
  
  const start = new Date(start_datetime as string);
  const end = new Date(end_datetime as string);
  const days = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
  
  // Try to find matching rate from rate tables
  const rate = db.prepare(`SELECT * FROM rate_tables WHERE car_category = ? AND season = ? AND sales_channel = ? AND min_days <= ? AND is_active = 1 ORDER BY min_days DESC LIMIT 1`).get(car.category || 'ECONOMY', season || 'REGULAR', channel || 'WALK_IN', days) as any;
  
  let dailyRate = car.daily_price || 0;
  let discountPercent = 0;
  let rateSource = 'vehicle';
  
  if (rate) {
    dailyRate = rate.daily_rate;
    discountPercent = rate.discount_percent || 0;
    rateSource = 'rate_table';
  }
  
  const effectiveDailyRate = dailyRate * (1 - discountPercent / 100);
  const subtotal = effectiveDailyRate * days;
  
  // Get tax rate from settings (default 5%)
  const taxRateSetting = db.prepare("SELECT value FROM settings WHERE key = 'tax_rate'").get() as any;
  const taxRate = taxRateSetting ? parseFloat(taxRateSetting.value) : 5;
  const taxAmount = subtotal * (taxRate / 100);
  const totalPrice = subtotal + taxAmount;
  
  // Calculate suggested deposit (typically 10-20% of total, min 500, or based on category)
  const DEPOSIT_RULES: Record<string, number> = {
    'ECONOMY': 500,
    'COMPACT': 750,
    'MIDSIZE': 1000,
    'FULLSIZE': 1500,
    'SUV': 2000,
    'LUXURY': 3000,
    'SPORTS': 5000,
    'VAN': 1500
  };
  
  const baseDeposit = DEPOSIT_RULES[car.category] || 1000;
  const suggestedDeposit = Math.max(baseDeposit, Math.round(totalPrice * 0.15)); // 15% of total or category minimum
  
  res.json({
    car: { id: car.id, brand: car.brand, model: car.model, plate_number: car.plate_number, category: car.category },
    days,
    daily_rate: dailyRate,
    discount_percent: discountPercent,
    effective_daily_rate: effectiveDailyRate,
    subtotal,
    tax_rate: taxRate,
    tax_amount: taxAmount,
    total_price: totalPrice,
    suggested_deposit: suggestedDeposit,
    rate_source: rateSource
  });
});

// Internal Uses Management (Non-Revenue Tracking)
app.get("/internal-uses", authenticateToken, requirePermission('fleet.view'), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(10, parseInt(req.query.limit as string) || 25));
  const offset = (page - 1) * limit;
  const search = req.query.search as string || '';
  const status = req.query.status as string || '';
  const use_type = req.query.use_type as string || '';
  const sort = (['id', 'start_datetime', 'use_type', 'status'] as string[]).includes(req.query.sort as string) ? req.query.sort as string : 'start_datetime';
  const dir = req.query.dir === 'asc' ? 'ASC' : 'DESC';

  let where = "1=1";
  const params: any[] = [];
  
  if (search) {
    where += " AND (c.brand || ' ' || c.model LIKE ? OR c.plate_number LIKE ? OR i.driver_name LIKE ? OR i.purpose LIKE ?)";
    const s = `%${search}%`;
    params.push(s, s, s, s);
  }
  if (status) {
    where += " AND i.status = ?";
    params.push(status);
  }
  if (use_type) {
    where += " AND i.use_type = ?";
    params.push(use_type);
  }

  const countQuery = `SELECT COUNT(*) as count FROM internal_uses i LEFT JOIN cars c ON i.car_id = c.id WHERE ${where}`;
  const total = (db.prepare(countQuery).get(...params) as any).count;
  const totalPages = Math.ceil(total / limit);

  const dataQuery = `SELECT i.*, c.brand as car_brand, c.model as car_model, c.plate_number, b.name as branch_name, a.full_name as authorized_by_name
    FROM internal_uses i
    LEFT JOIN cars c ON i.car_id = c.id
    LEFT JOIN branches b ON i.branch_id = b.id
    LEFT JOIN admins a ON i.authorized_by = a.id
    WHERE ${where}
    ORDER BY i.${sort} ${dir}
    LIMIT ? OFFSET ?`;
  const uses = db.prepare(dataQuery).all(...params, limit, offset);

  // Stats
  const staffCount = (db.prepare("SELECT COUNT(*) as count FROM internal_uses WHERE use_type = 'STAFF'").get() as any).count;
  const transferCount = (db.prepare("SELECT COUNT(*) as count FROM internal_uses WHERE use_type = 'TRANSFER'").get() as any).count;
  const testDriveCount = (db.prepare("SELECT COUNT(*) as count FROM internal_uses WHERE use_type = 'TEST_DRIVE'").get() as any).count;
  const activeCount = (db.prepare("SELECT COUNT(*) as count FROM internal_uses WHERE status = 'ACTIVE'").get() as any).count;

  res.render("internal_uses_list", {
    admin: req.admin,
    userPermissions: req.userPermissions,
    active: 'internal-uses',
    uses,
    page,
    limit,
    total,
    totalPages,
    search,
    status,
    use_type,
    sort,
    dir,
    stats: { staff: staffCount, transfers: transferCount, test_drives: testDriveCount, active: activeCount },
    success: req.query.success,
    error: req.query.error
  });
});

app.get("/internal-uses/new", authenticateToken, requirePermission('fleet.create'), (req, res) => {
  const cars = db.prepare("SELECT id, brand, model, plate_number, status FROM cars WHERE is_active = 1 ORDER BY brand, model").all();
  const branches = db.prepare("SELECT id, name, city FROM branches ORDER BY name").all();
  res.render("internal_use_form", {
    admin: req.admin,
    userPermissions: req.userPermissions,
    active: 'internal-uses',
    use: null,
    cars,
    branches
  });
});

app.post("/internal-uses", authenticateToken, requirePermission('fleet.create'), (req, res) => {
  try {
    const { car_id, branch_id, use_type, purpose, driver_name, driver_phone, start_datetime, planned_end_datetime, start_odometer, fuel_provided, notes } = req.body;
    
    const result = db.prepare(`INSERT INTO internal_uses (car_id, branch_id, use_type, purpose, driver_name, driver_phone, start_datetime, planned_end_datetime, start_odometer, fuel_provided, notes, authorized_by, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      car_id, branch_id || null, use_type, purpose || null, driver_name || null, driver_phone || null, start_datetime, planned_end_datetime || null, start_odometer || null, fuel_provided || 0, notes || null, req.admin.id, req.admin.id
    );
    
    // Update car status to indicate it's in use
    db.prepare("UPDATE cars SET status = 'INTERNAL' WHERE id = ?").run(car_id);
    
    logAudit(req.admin.id, 'create', 'internal_use', result.lastInsertRowid as number, null, req.body, req);
    res.redirect("/internal-uses?success=Internal use created");
  } catch (error: any) {
    res.redirect("/internal-uses/new?error=" + encodeURIComponent(error.message));
  }
});

app.get("/internal-uses/:id/edit", authenticateToken, requirePermission('fleet.edit'), (req, res) => {
  const use = db.prepare("SELECT * FROM internal_uses WHERE id = ?").get(req.params.id);
  if (!use) return res.redirect("/internal-uses?error=Record not found");
  
  const cars = db.prepare("SELECT id, brand, model, plate_number, status FROM cars WHERE is_active = 1 ORDER BY brand, model").all();
  const branches = db.prepare("SELECT id, name, city FROM branches ORDER BY name").all();
  res.render("internal_use_form", {
    admin: req.admin,
    userPermissions: req.userPermissions,
    active: 'internal-uses',
    use,
    cars,
    branches
  });
});

app.post("/internal-uses/:id", authenticateToken, requirePermission('fleet.edit'), (req, res) => {
  try {
    const oldUse = db.prepare("SELECT * FROM internal_uses WHERE id = ?").get(req.params.id) as any;
    const { car_id, branch_id, use_type, purpose, driver_name, driver_phone, start_datetime, planned_end_datetime, end_datetime, start_odometer, end_odometer, fuel_provided, notes } = req.body;
    
    db.prepare(`UPDATE internal_uses SET car_id = ?, branch_id = ?, use_type = ?, purpose = ?, driver_name = ?, driver_phone = ?, start_datetime = ?, planned_end_datetime = ?, end_datetime = ?, start_odometer = ?, end_odometer = ?, fuel_provided = ?, notes = ?, updated_at = datetime('now') WHERE id = ?`).run(
      car_id, branch_id || null, use_type, purpose || null, driver_name || null, driver_phone || null, start_datetime, planned_end_datetime || null, end_datetime || null, start_odometer || null, end_odometer || null, fuel_provided || 0, notes || null, req.params.id
    );
    
    // Update car odometer if end_odometer provided
    if (end_odometer && parseInt(end_odometer) > 0) {
      db.prepare("UPDATE cars SET current_odometer = ?, last_odometer_update = datetime('now') WHERE id = ?").run(end_odometer, car_id);
    }
    
    logAudit(req.admin.id, 'update', 'internal_use', parseInt(req.params.id), oldUse, req.body, req);
    res.redirect("/internal-uses?success=Record updated");
  } catch (error: any) {
    res.redirect("/internal-uses/" + req.params.id + "/edit?error=" + encodeURIComponent(error.message));
  }
});

app.post("/internal-uses/:id/complete", authenticateToken, requirePermission('fleet.edit'), (req, res) => {
  try {
    const use = db.prepare("SELECT * FROM internal_uses WHERE id = ?").get(req.params.id) as any;
    if (!use) return res.redirect("/internal-uses?error=Record not found");
    
    db.prepare("UPDATE internal_uses SET status = 'COMPLETED', end_datetime = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(req.params.id);
    
    // Return car to AVAILABLE status
    db.prepare("UPDATE cars SET status = 'AVAILABLE' WHERE id = ?").run(use.car_id);
    
    logAudit(req.admin.id, 'complete', 'internal_use', parseInt(req.params.id), { status: 'ACTIVE' }, { status: 'COMPLETED' }, req);
    res.redirect("/internal-uses?success=Internal use completed, vehicle returned");
  } catch (error: any) {
    res.redirect("/internal-uses?error=" + encodeURIComponent(error.message));
  }
});

app.post("/internal-uses/:id/delete", authenticateToken, requirePermission('fleet.delete'), (req, res) => {
  try {
    const use = db.prepare("SELECT * FROM internal_uses WHERE id = ?").get(req.params.id) as any;
    if (!use) return res.redirect("/internal-uses?error=Record not found");
    
    // If was active, return car to AVAILABLE
    if (use.status === 'ACTIVE') {
      db.prepare("UPDATE cars SET status = 'AVAILABLE' WHERE id = ?").run(use.car_id);
    }
    
    db.prepare("DELETE FROM internal_uses WHERE id = ?").run(req.params.id);
    logAudit(req.admin.id, 'delete', 'internal_use', parseInt(req.params.id), use, null, req);
    res.redirect("/internal-uses?success=Record deleted");
  } catch (error: any) {
    res.redirect("/internal-uses?error=" + encodeURIComponent(error.message));
  }
});

// Users Management
app.get("/users", authenticateToken, requirePermission('users.view'), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(10, parseInt(req.query.limit as string) || 25));
  const offset = (page - 1) * limit;
  const sortBy = (req.query.sort as string) || 'created_at';
  const sortDir = (req.query.dir as string) === 'asc' ? 'ASC' : 'DESC';
  const search = (req.query.search as string) || '';
  
  const validSortColumns = ['full_name', 'email', 'is_active', 'created_at', 'last_login'];
  const orderColumn = validSortColumns.includes(sortBy) ? `a.${sortBy}` : 'a.created_at';
  
  let baseQuery = `FROM admins a
    LEFT JOIN roles r ON a.role_id = r.id
    LEFT JOIN branches b ON a.branch_id = b.id`;
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (req.query.role_id) { conditions.push("a.role_id = ?"); params.push(req.query.role_id); }
  if (req.query.is_active) { conditions.push("a.is_active = ?"); params.push(req.query.is_active === '1' ? 1 : 0); }
  if (search) {
    conditions.push("(a.full_name LIKE ? OR a.email LIKE ? OR r.name LIKE ?)");
    const searchPattern = `%${search}%`;
    params.push(searchPattern, searchPattern, searchPattern);
  }
  
  if (conditions.length > 0) baseQuery += " WHERE " + conditions.join(" AND ");
  
  const countResult = db.prepare(`SELECT COUNT(*) as total ${baseQuery}`).get(...params) as any;
  const total = countResult.total;
  const totalPages = Math.ceil(total / limit);
  
  const users = db.prepare(`SELECT a.*, r.name as role_name, b.name as branch_name ${baseQuery} ORDER BY ${orderColumn} ${sortDir} LIMIT ? OFFSET ?`).all(...params, limit, offset);
  const roles = db.prepare("SELECT * FROM roles ORDER BY name").all();
  
  const pagination = { page, limit, total, totalPages };
  res.render("users_list", { active: 'users', users, roles, filters: req.query, pagination, currentUserId: req.admin.id, success: req.query.success, error: req.query.error });
});

app.get("/users/new", authenticateToken, requirePermission('users.create'), (req, res) => {
  const roles = db.prepare("SELECT * FROM roles ORDER BY name").all();
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  res.render("user_form", { active: 'users', title: 'Add User', user: null, roles, branches, error: null });
});

app.get("/users/:id/edit", authenticateToken, requirePermission('users.edit'), (req, res) => {
  const user = db.prepare("SELECT * FROM admins WHERE id = ?").get(req.params.id);
  if (!user) return res.redirect("/users?error=User not found");
  const roles = db.prepare("SELECT * FROM roles ORDER BY name").all();
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  res.render("user_form", { active: 'users', title: 'Edit User', user, roles, branches, error: null });
});

app.post("/users", authenticateToken, requirePermission('users.create'), (req, res) => {
  try {
    const { full_name, email, password, role_id, branch_id } = req.body;
    if (!full_name || !email || !password || !role_id) {
      return res.redirect("/users/new?error=Name, email, password, and role are required");
    }
    const hashedPassword = bcrypt.hashSync(password, 10);
    const result = db.prepare("INSERT INTO admins (full_name, email, password, role_id, branch_id, is_active) VALUES (?, ?, ?, ?, ?, 1)").run(full_name, email, hashedPassword, parseInt(role_id), branch_id || null);
    logAudit(req.admin.id, 'create', 'user', result.lastInsertRowid as number, null, { full_name, email, role_id }, req);
    res.redirect("/users?success=User created successfully");
  } catch (error: any) {
    if (error.message.includes('UNIQUE')) {
      res.redirect("/users/new?error=Email already exists");
    } else {
      res.redirect("/users?error=" + encodeURIComponent(error.message));
    }
  }
});

app.post("/users/:id", authenticateToken, requirePermission('users.edit'), (req, res) => {
  try {
    const { full_name, email, password, role_id, branch_id, is_active } = req.body;
    const oldUser = db.prepare("SELECT * FROM admins WHERE id = ?").get(req.params.id) as any;
    
    if (password && password.length >= 6) {
      const hashedPassword = bcrypt.hashSync(password, 10);
      db.prepare("UPDATE admins SET full_name = ?, email = ?, password = ?, role_id = ?, branch_id = ?, is_active = ? WHERE id = ?")
        .run(full_name, email, hashedPassword, parseInt(role_id), branch_id || null, is_active === 'on' ? 1 : 0, req.params.id);
    } else {
      db.prepare("UPDATE admins SET full_name = ?, email = ?, role_id = ?, branch_id = ?, is_active = ? WHERE id = ?")
        .run(full_name, email, parseInt(role_id), branch_id || null, is_active === 'on' ? 1 : 0, req.params.id);
    }
    logAudit(req.admin.id, 'update', 'user', parseInt(req.params.id), { full_name: oldUser?.full_name, email: oldUser?.email }, { full_name, email, role_id }, req);
    res.redirect("/users?success=User updated");
  } catch (error: any) {
    res.redirect("/users?error=" + encodeURIComponent(error.message));
  }
});

app.post("/users/:id/toggle", authenticateToken, requirePermission('users.edit'), (req, res) => {
  try {
    const user = db.prepare("SELECT * FROM admins WHERE id = ?").get(req.params.id) as any;
    if (!user) return res.redirect("/users?error=User not found");
    const newStatus = user.is_active ? 0 : 1;
    db.prepare("UPDATE admins SET is_active = ? WHERE id = ?").run(newStatus, req.params.id);
    logAudit(req.admin.id, newStatus ? 'activate' : 'deactivate', 'user', parseInt(req.params.id), { is_active: user.is_active }, { is_active: newStatus }, req);
    res.redirect("/users?success=User " + (newStatus ? 'activated' : 'deactivated'));
  } catch (error: any) {
    res.redirect("/users?error=" + encodeURIComponent(error.message));
  }
});

// Roles Management
app.get("/roles", authenticateToken, requirePermission('roles.view'), (req, res) => {
  const roles = db.prepare(`
    SELECT r.*, (SELECT COUNT(*) FROM admins WHERE role_id = r.id) as user_count
    FROM roles r
    ORDER BY r.is_system DESC, r.name
  `).all();
  res.render("roles_list", { active: 'roles', roles, success: req.query.success, error: req.query.error });
});

app.get("/roles/new", authenticateToken, requirePermission('roles.create'), (req, res) => {
  res.render("role_form", { active: 'roles', title: 'Create Role', role: null, permissions: PERMISSIONS, error: null });
});

app.get("/roles/:id", authenticateToken, requirePermission('roles.view'), (req, res) => {
  const role = db.prepare("SELECT * FROM roles WHERE id = ?").get(req.params.id);
  if (!role) return res.redirect("/roles?error=Role not found");
  const users = db.prepare("SELECT * FROM admins WHERE role_id = ? ORDER BY full_name").all(req.params.id);
  res.render("role_detail", { active: 'roles', role, users, permissions: PERMISSIONS });
});

app.get("/roles/:id/edit", authenticateToken, requirePermission('roles.edit'), (req, res) => {
  const role = db.prepare("SELECT * FROM roles WHERE id = ?").get(req.params.id) as any;
  if (!role) return res.redirect("/roles?error=Role not found");
  if (role.is_system) return res.redirect("/roles?error=Cannot edit system roles");
  res.render("role_form", { active: 'roles', title: 'Edit Role', role, permissions: PERMISSIONS, error: null });
});

app.post("/roles", authenticateToken, requirePermission('roles.create'), (req, res) => {
  try {
    const { name, description, permissions } = req.body;
    if (!name) return res.redirect("/roles/new?error=Role name is required");
    const permArray = Array.isArray(permissions) ? permissions : (permissions ? [permissions] : []);
    const result = db.prepare("INSERT INTO roles (name, description, permissions, is_system) VALUES (?, ?, ?, 0)").run(name, description || null, JSON.stringify(permArray));
    logAudit(req.admin.id, 'create', 'role', result.lastInsertRowid as number, null, { name, permissions: permArray }, req);
    res.redirect("/roles?success=Role created successfully");
  } catch (error: any) {
    if (error.message.includes('UNIQUE')) {
      res.redirect("/roles/new?error=Role name already exists");
    } else {
      res.redirect("/roles?error=" + encodeURIComponent(error.message));
    }
  }
});

app.post("/roles/:id", authenticateToken, requirePermission('roles.edit'), (req, res) => {
  try {
    const role = db.prepare("SELECT * FROM roles WHERE id = ?").get(req.params.id) as any;
    if (!role) return res.redirect("/roles?error=Role not found");
    if (role.is_system) return res.redirect("/roles?error=Cannot edit system roles");
    
    const { name, description, permissions } = req.body;
    const permArray = Array.isArray(permissions) ? permissions : (permissions ? [permissions] : []);
    db.prepare("UPDATE roles SET name = ?, description = ?, permissions = ? WHERE id = ?").run(name, description || null, JSON.stringify(permArray), req.params.id);
    logAudit(req.admin.id, 'update', 'role', parseInt(req.params.id), { name: role.name, permissions: role.permissions }, { name, permissions: permArray }, req);
    res.redirect("/roles?success=Role updated");
  } catch (error: any) {
    res.redirect("/roles?error=" + encodeURIComponent(error.message));
  }
});

app.post("/roles/:id/delete", authenticateToken, requirePermission('roles.delete'), (req, res) => {
  try {
    const role = db.prepare("SELECT * FROM roles WHERE id = ?").get(req.params.id) as any;
    if (!role) return res.redirect("/roles?error=Role not found");
    if (role.is_system) return res.redirect("/roles?error=Cannot delete system roles");
    
    // Check if any users have this role
    const userCount = (db.prepare("SELECT COUNT(*) as count FROM admins WHERE role_id = ?").get(req.params.id) as any).count;
    if (userCount > 0) return res.redirect("/roles?error=Cannot delete role with assigned users");
    
    db.prepare("DELETE FROM roles WHERE id = ?").run(req.params.id);
    logAudit(req.admin.id, 'delete', 'role', parseInt(req.params.id), { name: role.name }, null, req);
    res.redirect("/roles?success=Role deleted");
  } catch (error: any) {
    res.redirect("/roles?error=" + encodeURIComponent(error.message));
  }
});

// Audit Log
app.get("/audit", authenticateToken, requirePermission('audit.view'), (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(10, parseInt(req.query.limit as string) || 50));
  const offset = (page - 1) * limit;
  const sortBy = (req.query.sort as string) || 'created_at';
  const sortDir = (req.query.dir as string) === 'asc' ? 'ASC' : 'DESC';
  const search = (req.query.search as string) || '';
  
  const validSortColumns = ['action', 'entity_type', 'created_at'];
  const orderColumn = validSortColumns.includes(sortBy) ? `al.${sortBy}` : 'al.created_at';
  
  let baseQuery = `FROM audit_log al
    LEFT JOIN admins a ON al.user_id = a.id`;
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (req.query.user_id) { conditions.push("al.user_id = ?"); params.push(req.query.user_id); }
  if (req.query.entity_type) { conditions.push("al.entity_type = ?"); params.push(req.query.entity_type); }
  if (req.query.action) { conditions.push("al.action = ?"); params.push(req.query.action); }
  if (search) {
    conditions.push("(a.full_name LIKE ? OR al.entity_type LIKE ? OR al.action LIKE ?)");
    const searchPattern = `%${search}%`;
    params.push(searchPattern, searchPattern, searchPattern);
  }
  
  if (conditions.length > 0) baseQuery += " WHERE " + conditions.join(" AND ");
  
  const countResult = db.prepare(`SELECT COUNT(*) as total ${baseQuery}`).get(...params) as any;
  const total = countResult.total;
  const totalPages = Math.ceil(total / limit);
  
  const logs = db.prepare(`SELECT al.*, a.full_name as user_name, a.email as user_email ${baseQuery} ORDER BY ${orderColumn} ${sortDir} LIMIT ? OFFSET ?`).all(...params, limit, offset);
  const users = db.prepare("SELECT id, full_name, email FROM admins ORDER BY full_name").all();
  const entityTypes = db.prepare("SELECT DISTINCT entity_type FROM audit_log ORDER BY entity_type").all().map((r: any) => r.entity_type);
  const actions = db.prepare("SELECT DISTINCT action FROM audit_log ORDER BY action").all().map((r: any) => r.action);
  
  const pagination = { page, limit, total, totalPages };
  res.render("audit_log", { active: 'audit', logs, users, entityTypes, actions, filters: req.query, pagination });
});

// Reports
app.get("/reports", authenticateToken, requirePermission('reports.view'), (req, res) => {
  const totalRevenue30Days = (db.prepare(`SELECT COALESCE(SUM(total_price), 0) as revenue FROM bookings WHERE status IN ('ACTIVE', 'COMPLETED') AND created_at >= datetime('now', '-30 days')`).get() as any).revenue;
  
  const revenueByBranch = db.prepare(`SELECT COALESCE(br.name, 'No Branch') as branch_name, COUNT(b.id) as booking_count, COALESCE(SUM(b.total_price), 0) as revenue FROM bookings b LEFT JOIN branches br ON b.branch_id = br.id WHERE b.status IN ('ACTIVE', 'COMPLETED') AND b.created_at >= datetime('now', '-30 days') GROUP BY b.branch_id ORDER BY revenue DESC`).all();
  
  const topCarsByRevenue = db.prepare(`SELECT c.brand || ' ' || c.model as car_name, c.plate_number, COUNT(b.id) as booking_count, COALESCE(SUM(b.total_price), 0) as revenue FROM bookings b JOIN cars c ON b.car_id = c.id WHERE b.status IN ('ACTIVE', 'COMPLETED') GROUP BY b.car_id ORDER BY revenue DESC LIMIT 5`).all();
  
  const topCarsByUtilizationRaw = db.prepare(`SELECT c.brand || ' ' || c.model as car_name, c.plate_number, COUNT(b.id) as booking_count, COALESCE(SUM(julianday(MIN(b.end_datetime, datetime('now'))) - julianday(MAX(b.start_datetime, datetime('now', '-30 days')))), 0) as booked_days FROM cars c LEFT JOIN bookings b ON b.car_id = c.id AND b.status IN ('ACTIVE', 'COMPLETED') AND b.start_datetime <= datetime('now') AND b.end_datetime >= datetime('now', '-30 days') GROUP BY c.id ORDER BY booked_days DESC LIMIT 5`).all() as any[];
  const topCarsByUtilization = topCarsByUtilizationRaw.map((car: any) => ({
    ...car,
    booked_days: Math.max(0, Math.round(car.booked_days || 0)),
    utilization_percent: Math.min(100, Math.max(0, Math.round(((car.booked_days || 0) / 30) * 100)))
  }));
  
  const finesStats = db.prepare(`SELECT COUNT(*) as total_fines, COALESCE(SUM(amount), 0) as total_amount, SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending_count, SUM(CASE WHEN status = 'PAID' THEN 1 ELSE 0 END) as paid_count FROM fines`).get();
  
  const tollStats = db.prepare(`SELECT COUNT(*) as total_tolls, COALESCE(SUM(amount), 0) as total_amount, SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending_count, SUM(CASE WHEN status = 'PAID' THEN 1 ELSE 0 END) as paid_count FROM tolls WHERE toll_date >= datetime('now', '-30 days')`).get();
  
  const maintenanceStats = db.prepare(`SELECT COUNT(*) as total_records, COALESCE(SUM(total_cost), 0) as total_cost, SUM(CASE WHEN status = 'PLANNED' THEN 1 ELSE 0 END) as planned_count, SUM(CASE WHEN status = 'IN_WORKSHOP' THEN 1 ELSE 0 END) as in_workshop_count FROM maintenance`).get();
  
  const fleetStats = db.prepare(`SELECT COUNT(*) as total_cars, SUM(CASE WHEN status = 'AVAILABLE' THEN 1 ELSE 0 END) as available_count, SUM(CASE WHEN status = 'BOOKED' THEN 1 ELSE 0 END) as booked_count, SUM(CASE WHEN status = 'WORKSHOP' THEN 1 ELSE 0 END) as workshop_count, SUM(CASE WHEN status = 'ACCIDENT' THEN 1 ELSE 0 END) as accident_count, SUM(CASE WHEN status = 'IDLE' THEN 1 ELSE 0 END) as idle_count FROM cars`).get();
  
  const bookingsByStatus = db.prepare(`SELECT status, COUNT(*) as count FROM bookings GROUP BY status ORDER BY count DESC`).all();
  
  const monthlyRevenue = db.prepare(`SELECT strftime('%Y-%m', created_at) as month, COUNT(*) as booking_count, COALESCE(SUM(total_price), 0) as revenue FROM bookings WHERE status IN ('ACTIVE', 'COMPLETED') AND created_at >= datetime('now', '-6 months') GROUP BY strftime('%Y-%m', created_at) ORDER BY month DESC`).all();

  res.render("reports_overview", { active: 'reports', title: 'Reports', totalRevenue30Days, revenueByBranch, topCarsByRevenue, topCarsByUtilization, finesStats, tollStats, maintenanceStats, fleetStats, bookingsByStatus, monthlyRevenue });
});

// VAT Report
app.get("/reports/vat", authenticateToken, requirePermission('reports.view'), (req, res) => {
  const dateFrom = (req.query.date_from as string) || new Date(new Date().setDate(1)).toISOString().split('T')[0]; // First day of current month
  const dateTo = (req.query.date_to as string) || new Date().toISOString().split('T')[0]; // Today
  
  const vatSummary = db.prepare(`
    SELECT 
      COUNT(*) as booking_count,
      COALESCE(SUM(subtotal), 0) as net_revenue,
      COALESCE(SUM(tax_amount), 0) as vat_amount,
      COALESCE(SUM(total_price), 0) as gross_revenue
    FROM bookings 
    WHERE status IN ('ACTIVE', 'COMPLETED', 'CONFIRMED')
      AND created_at >= ? 
      AND created_at <= datetime(?, '+1 day')
  `).get(dateFrom, dateTo) as any;
  
  const vatByMonth = db.prepare(`
    SELECT 
      strftime('%Y-%m', created_at) as month,
      COUNT(*) as booking_count,
      COALESCE(SUM(subtotal), 0) as net_revenue,
      COALESCE(SUM(tax_amount), 0) as vat_amount,
      COALESCE(SUM(total_price), 0) as gross_revenue
    FROM bookings 
    WHERE status IN ('ACTIVE', 'COMPLETED', 'CONFIRMED')
      AND created_at >= datetime('now', '-12 months')
    GROUP BY strftime('%Y-%m', created_at)
    ORDER BY month DESC
  `).all();
  
  const taxRateSetting = db.prepare("SELECT value FROM settings WHERE key = 'tax_rate'").get() as any;
  const taxRate = taxRateSetting ? parseFloat(taxRateSetting.value) : 5;
  
  res.render("reports_vat", { 
    active: 'reports', 
    title: 'VAT Report', 
    vatSummary, 
    vatByMonth, 
    taxRate,
    dateFrom, 
    dateTo 
  });
});

// Receivables Aging Report
app.get("/reports/receivables", authenticateToken, requirePermission('reports.view'), (req, res) => {
  const today = new Date();
  
  // Get bookings with outstanding balances
  const receivables = db.prepare(`
    SELECT 
      b.id,
      b.created_at,
      c.full_name as customer_name,
      c.phone as customer_phone,
      car.brand || ' ' || car.model as vehicle,
      b.total_price,
      b.deposit_amount,
      COALESCE(b.extra_km_charge, 0) as extra_km_charged,
      COALESCE(b.refuel_charge, 0) as refuel_charged,
      (SELECT COALESCE(SUM(amount), 0) FROM tolls WHERE booking_id = b.id AND status != 'WAIVED') as toll_charges,
      (b.total_price + COALESCE(b.extra_km_charge, 0) + COALESCE(b.refuel_charge, 0) + 
       (SELECT COALESCE(SUM(amount), 0) FROM tolls WHERE booking_id = b.id AND status != 'WAIVED') - 
       b.deposit_amount) as balance_due,
      julianday('now') - julianday(b.end_datetime) as days_overdue
    FROM bookings b
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON b.car_id = car.id
    WHERE b.status IN ('ACTIVE', 'COMPLETED')
      AND (b.total_price + COALESCE(b.extra_km_charge, 0) + COALESCE(b.refuel_charge, 0) + 
           (SELECT COALESCE(SUM(amount), 0) FROM tolls WHERE booking_id = b.id AND status != 'WAIVED') - 
           b.deposit_amount) > 0
    ORDER BY days_overdue DESC
  `).all() as any[];
  
  // Calculate aging buckets
  const aging = {
    current: { count: 0, amount: 0 }, // 0-30 days
    bucket_30: { count: 0, amount: 0 }, // 31-60 days
    bucket_60: { count: 0, amount: 0 }, // 61-90 days
    bucket_90: { count: 0, amount: 0 }  // 90+ days
  };
  
  receivables.forEach(r => {
    const daysOverdue = r.days_overdue || 0;
    if (daysOverdue <= 30) {
      aging.current.count++;
      aging.current.amount += r.balance_due;
    } else if (daysOverdue <= 60) {
      aging.bucket_30.count++;
      aging.bucket_30.amount += r.balance_due;
    } else if (daysOverdue <= 90) {
      aging.bucket_60.count++;
      aging.bucket_60.amount += r.balance_due;
    } else {
      aging.bucket_90.count++;
      aging.bucket_90.amount += r.balance_due;
    }
  });
  
  const totalReceivables = receivables.reduce((sum, r) => sum + r.balance_due, 0);
  
  res.render("reports_receivables", { 
    active: 'reports', 
    title: 'Receivables Aging', 
    receivables, 
    aging,
    totalReceivables
  });
});

// Fines & Tolls Exposure Report
app.get("/reports/exposure", authenticateToken, requirePermission('reports.view'), (req, res) => {
  const finesExposure = db.prepare(`
    SELECT 
      COUNT(*) as total_fines,
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount ELSE 0 END), 0) as pending_amount,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount ELSE 0 END), 0) as recovered_amount,
      COALESCE(SUM(CASE WHEN status = 'DISPUTED' THEN amount ELSE 0 END), 0) as disputed_amount,
      COALESCE(SUM(amount), 0) as total_amount
    FROM fines
  `).get() as any;
  
  const tollsExposure = db.prepare(`
    SELECT 
      COUNT(*) as total_tolls,
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount ELSE 0 END), 0) as pending_amount,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount ELSE 0 END), 0) as recovered_amount,
      COALESCE(SUM(CASE WHEN status = 'WAIVED' THEN amount ELSE 0 END), 0) as waived_amount,
      COALESCE(SUM(CASE WHEN status = 'DISPUTED' THEN amount ELSE 0 END), 0) as disputed_amount,
      COALESCE(SUM(amount), 0) as total_amount
    FROM tolls
  `).get() as any;
  
  const finesByType = db.prepare(`
    SELECT 
      fine_type,
      COUNT(*) as count,
      COALESCE(SUM(amount), 0) as total_amount,
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount ELSE 0 END), 0) as pending_amount
    FROM fines
    GROUP BY fine_type
    ORDER BY total_amount DESC
    LIMIT 10
  `).all();
  
  const tollsByLocation = db.prepare(`
    SELECT 
      COALESCE(gate_name, 'Unknown') as location,
      COUNT(*) as count,
      COALESCE(SUM(amount), 0) as total_amount,
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount ELSE 0 END), 0) as pending_amount
    FROM tolls
    GROUP BY gate_name
    ORDER BY total_amount DESC
    LIMIT 10
  `).all();
  
  const recentFines = db.prepare(`
    SELECT 
      f.*,
      c.full_name as customer_name,
      car.brand || ' ' || car.model as vehicle,
      car.plate_number
    FROM fines f
    LEFT JOIN bookings b ON f.booking_id = b.id
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON f.car_id = car.id
    WHERE f.status = 'PENDING'
    ORDER BY f.fine_date DESC
    LIMIT 20
  `).all();
  
  const recentTolls = db.prepare(`
    SELECT 
      t.*,
      c.full_name as customer_name,
      car.brand || ' ' || car.model as vehicle,
      car.plate_number
    FROM tolls t
    LEFT JOIN bookings b ON t.booking_id = b.id
    LEFT JOIN customers c ON b.customer_id = c.id
    LEFT JOIN cars car ON t.car_id = car.id
    WHERE t.status = 'PENDING'
    ORDER BY t.toll_date DESC
    LIMIT 20
  `).all();
  
  res.render("reports_exposure", { 
    active: 'reports', 
    title: 'Fines & Tolls Exposure',
    finesExposure,
    tollsExposure,
    finesByType,
    tollsByLocation,
    recentFines,
    recentTolls
  });
});

// =============================================
// MOBILE API ENDPOINTS (REST API for mobile apps)
// =============================================

// API Authentication - Get JWT token
app.post("/api/v1/auth/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }
  
  const admin = db.prepare("SELECT a.*, r.name as role_name, r.permissions FROM admins a LEFT JOIN roles r ON a.role_id = r.id WHERE a.email = ?").get(email) as any;
  if (!admin || !bcrypt.compareSync(password, admin.password)) {
    return res.status(401).json({ error: "Invalid credentials" });
  }
  if (!admin.is_active) {
    return res.status(403).json({ error: "Account is disabled" });
  }
  
  const token = jwt.sign(
    { id: admin.id, email: admin.email, role_id: admin.role_id, role_name: admin.role_name, permissions: admin.permissions },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
  
  db.prepare("UPDATE admins SET last_login = datetime('now') WHERE id = ?").run(admin.id);
  
  res.json({
    token,
    user: {
      id: admin.id,
      email: admin.email,
      full_name: admin.full_name,
      role: admin.role_name,
      branch_id: admin.branch_id
    }
  });
});

// API Auth middleware for mobile
function authenticateAPIToken(req: any, res: any, next: any) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(" ")[1];
  
  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }
  
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    const admin = db.prepare("SELECT a.*, r.permissions FROM admins a LEFT JOIN roles r ON a.role_id = r.id WHERE a.id = ?").get(decoded.id) as any;
    if (!admin || !admin.is_active) {
      return res.status(401).json({ error: "Invalid or expired token" });
    }
    req.admin = admin;
    req.userPermissions = admin.permissions ? JSON.parse(admin.permissions) : [];
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid token" });
  }
}

// Get current user info
app.get("/api/v1/auth/me", authenticateAPIToken, (req, res) => {
  const admin = req.admin;
  res.json({
    id: admin.id,
    email: admin.email,
    full_name: admin.full_name,
    role_id: admin.role_id,
    branch_id: admin.branch_id,
    permissions: req.userPermissions
  });
});

// Cars API
app.get("/api/v1/cars", authenticateAPIToken, (req, res) => {
  const { status, category, branch_id, limit = 50, offset = 0, search } = req.query;
  let where = "c.is_active = 1";
  const params: any[] = [];
  
  if (status) { where += " AND c.status = ?"; params.push(status); }
  if (category) { where += " AND c.category = ?"; params.push(category); }
  if (branch_id) { where += " AND c.branch_id = ?"; params.push(branch_id); }
  if (search) {
    where += " AND (c.brand LIKE ? OR c.model LIKE ? OR c.plate_number LIKE ?)";
    const s = `%${search}%`;
    params.push(s, s, s);
  }
  
  const total = (db.prepare(`SELECT COUNT(*) as count FROM cars c WHERE ${where}`).get(...params) as any).count;
  const cars = db.prepare(`SELECT c.*, b.name as branch_name FROM cars c LEFT JOIN branches b ON c.branch_id = b.id WHERE ${where} ORDER BY c.brand, c.model LIMIT ? OFFSET ?`).all(...params, parseInt(limit as string), parseInt(offset as string));
  
  res.json({ total, limit: parseInt(limit as string), offset: parseInt(offset as string), data: cars });
});

app.get("/api/v1/cars/:id", authenticateAPIToken, (req, res) => {
  const car = db.prepare(`SELECT c.*, b.name as branch_name FROM cars c LEFT JOIN branches b ON c.branch_id = b.id WHERE c.id = ?`).get(req.params.id);
  if (!car) return res.status(404).json({ error: "Car not found" });
  res.json(car);
});

app.get("/api/v1/cars/:id/availability", authenticateAPIToken, (req, res) => {
  const { start_date, end_date } = req.query;
  if (!start_date || !end_date) {
    return res.status(400).json({ error: "start_date and end_date are required" });
  }
  
  const car = db.prepare("SELECT id, status FROM cars WHERE id = ?").get(req.params.id) as any;
  if (!car) return res.status(404).json({ error: "Car not found" });
  
  const conflicts = db.prepare(`SELECT id, start_datetime, end_datetime, status FROM bookings 
    WHERE car_id = ? AND status IN ('CONFIRMED', 'ACTIVE') 
    AND start_datetime < ? AND end_datetime > ?`).all(req.params.id, end_date, start_date);
  
  res.json({
    car_id: car.id,
    current_status: car.status,
    available: car.status === 'AVAILABLE' && conflicts.length === 0,
    conflicts
  });
});

// Customers API
app.get("/api/v1/customers", authenticateAPIToken, (req, res) => {
  const { search, limit = 50, offset = 0 } = req.query;
  let where = "1=1";
  const params: any[] = [];
  
  if (search) {
    where += " AND (full_name LIKE ? OR email LIKE ? OR phone LIKE ? OR license_number LIKE ?)";
    const s = `%${search}%`;
    params.push(s, s, s, s);
  }
  
  const total = (db.prepare(`SELECT COUNT(*) as count FROM customers WHERE ${where}`).get(...params) as any).count;
  const customers = db.prepare(`SELECT * FROM customers WHERE ${where} ORDER BY full_name LIMIT ? OFFSET ?`).all(...params, parseInt(limit as string), parseInt(offset as string));
  
  res.json({ total, limit: parseInt(limit as string), offset: parseInt(offset as string), data: customers });
});

app.get("/api/v1/customers/:id", authenticateAPIToken, (req, res) => {
  const customer = db.prepare("SELECT * FROM customers WHERE id = ?").get(req.params.id);
  if (!customer) return res.status(404).json({ error: "Customer not found" });
  res.json(customer);
});

app.get("/api/v1/customers/:id/bookings", authenticateAPIToken, (req, res) => {
  const bookings = db.prepare(`SELECT b.*, c.brand as car_brand, c.model as car_model, c.plate_number 
    FROM bookings b LEFT JOIN cars c ON b.car_id = c.id 
    WHERE b.customer_id = ? ORDER BY b.start_datetime DESC`).all(req.params.id);
  res.json(bookings);
});

// Bookings API
app.get("/api/v1/bookings", authenticateAPIToken, (req, res) => {
  const { status, customer_id, car_id, branch_id, limit = 50, offset = 0 } = req.query;
  let where = "1=1";
  const params: any[] = [];
  
  if (status) { where += " AND b.status = ?"; params.push(status); }
  if (customer_id) { where += " AND b.customer_id = ?"; params.push(customer_id); }
  if (car_id) { where += " AND b.car_id = ?"; params.push(car_id); }
  if (branch_id) { where += " AND b.branch_id = ?"; params.push(branch_id); }
  
  const total = (db.prepare(`SELECT COUNT(*) as count FROM bookings b WHERE ${where}`).get(...params) as any).count;
  const bookings = db.prepare(`SELECT b.*, cu.full_name as customer_name, cu.phone as customer_phone, c.brand as car_brand, c.model as car_model, c.plate_number 
    FROM bookings b 
    LEFT JOIN customers cu ON b.customer_id = cu.id 
    LEFT JOIN cars c ON b.car_id = c.id 
    WHERE ${where} ORDER BY b.start_datetime DESC LIMIT ? OFFSET ?`).all(...params, parseInt(limit as string), parseInt(offset as string));
  
  res.json({ total, limit: parseInt(limit as string), offset: parseInt(offset as string), data: bookings });
});

app.get("/api/v1/bookings/:id", authenticateAPIToken, (req, res) => {
  const booking = db.prepare(`SELECT b.*, cu.full_name as customer_name, cu.phone as customer_phone, cu.email as customer_email, cu.license_number, c.brand as car_brand, c.model as car_model, c.plate_number, c.category, br.name as branch_name 
    FROM bookings b 
    LEFT JOIN customers cu ON b.customer_id = cu.id 
    LEFT JOIN cars c ON b.car_id = c.id 
    LEFT JOIN branches br ON b.branch_id = br.id 
    WHERE b.id = ?`).get(req.params.id);
  if (!booking) return res.status(404).json({ error: "Booking not found" });
  res.json(booking);
});

app.post("/api/v1/bookings", authenticateAPIToken, (req, res) => {
  try {
    const { customer_id, car_id, branch_id, start_datetime, end_datetime, total_price, deposit_amount, notes } = req.body;
    
    if (!customer_id || !car_id || !start_datetime || !end_datetime || !total_price) {
      return res.status(400).json({ error: "customer_id, car_id, start_datetime, end_datetime, and total_price are required" });
    }
    
    // Check for overlapping bookings
    const conflicts = db.prepare(`SELECT id FROM bookings WHERE car_id = ? AND status IN ('CONFIRMED', 'ACTIVE') AND start_datetime < ? AND end_datetime > ?`).all(car_id, end_datetime, start_datetime);
    if (conflicts.length > 0) {
      return res.status(409).json({ error: "Car is not available for the selected dates", conflicts });
    }
    
    const result = db.prepare(`INSERT INTO bookings (customer_id, car_id, branch_id, start_datetime, end_datetime, total_price, deposit_amount, notes, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`).run(
      customer_id, car_id, branch_id || null, start_datetime, end_datetime, total_price, deposit_amount || 0, notes || null, req.admin.id
    );
    
    const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(result.lastInsertRowid);
    logAudit(req.admin.id, 'create', 'booking', result.lastInsertRowid as number, null, booking, req);
    
    res.status(201).json(booking);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.patch("/api/v1/bookings/:id/status", authenticateAPIToken, (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['PENDING', 'CONFIRMED', 'ACTIVE', 'COMPLETED', 'CANCELLED'];
    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({ error: "Valid status is required", valid_statuses: validStatuses });
    }
    
    const oldBooking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(req.params.id) as any;
    if (!oldBooking) return res.status(404).json({ error: "Booking not found" });
    
    db.prepare("UPDATE bookings SET status = ?, updated_at = datetime('now'), updated_by = ? WHERE id = ?").run(status, req.admin.id, req.params.id);
    
    // Update car status based on booking status
    if (status === 'ACTIVE') {
      db.prepare("UPDATE cars SET status = 'BOOKED' WHERE id = ?").run(oldBooking.car_id);
    } else if (status === 'COMPLETED' || status === 'CANCELLED') {
      db.prepare("UPDATE cars SET status = 'AVAILABLE' WHERE id = ?").run(oldBooking.car_id);
    }
    
    const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(req.params.id);
    logAudit(req.admin.id, 'status_change', 'booking', parseInt(req.params.id), { status: oldBooking.status }, { status }, req);
    
    res.json(booking);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Rates API
app.get("/api/v1/rates", authenticateAPIToken, (req, res) => {
  const { category, season, channel, active_only = 'true' } = req.query;
  let where = active_only === 'true' ? "is_active = 1" : "1=1";
  const params: any[] = [];
  
  if (category) { where += " AND car_category = ?"; params.push(category); }
  if (season) { where += " AND season = ?"; params.push(season); }
  if (channel) { where += " AND sales_channel = ?"; params.push(channel); }
  
  const rates = db.prepare(`SELECT * FROM rate_tables WHERE ${where} ORDER BY car_category, season, min_days`).all(...params);
  res.json(rates);
});

app.get("/api/v1/rates/calculate", authenticateAPIToken, (req, res) => {
  const { category, days, season = 'REGULAR', channel = 'WALK_IN' } = req.query;
  
  if (!category || !days) {
    return res.status(400).json({ error: "category and days are required" });
  }
  
  const rate = db.prepare(`SELECT * FROM rate_tables WHERE car_category = ? AND season = ? AND sales_channel = ? AND min_days <= ? AND is_active = 1 ORDER BY min_days DESC LIMIT 1`).get(category, season, channel, parseInt(days as string)) as any;
  
  if (!rate) {
    return res.status(404).json({ error: "No matching rate found" });
  }
  
  const effectiveDaily = rate.daily_rate * (1 - rate.discount_percent / 100);
  res.json({
    rate_id: rate.id,
    category: rate.car_category,
    season: rate.season,
    channel: rate.sales_channel,
    days: parseInt(days as string),
    daily_rate: rate.daily_rate,
    discount_percent: rate.discount_percent,
    effective_daily_rate: effectiveDaily,
    total: effectiveDaily * parseInt(days as string)
  });
});

// Branches API
app.get("/api/v1/branches", authenticateAPIToken, (req, res) => {
  const branches = db.prepare("SELECT * FROM branches ORDER BY name").all();
  res.json(branches);
});

// Dashboard stats API
app.get("/api/v1/dashboard/stats", authenticateAPIToken, (req, res) => {
  const totalCars = (db.prepare("SELECT COUNT(*) as count FROM cars WHERE is_active = 1").get() as any).count;
  const availableCars = (db.prepare("SELECT COUNT(*) as count FROM cars WHERE status = 'AVAILABLE' AND is_active = 1").get() as any).count;
  const activeBookings = (db.prepare("SELECT COUNT(*) as count FROM bookings WHERE status = 'ACTIVE'").get() as any).count;
  const pendingBookings = (db.prepare("SELECT COUNT(*) as count FROM bookings WHERE status = 'PENDING'").get() as any).count;
  const totalCustomers = (db.prepare("SELECT COUNT(*) as count FROM customers").get() as any).count;
  const revenueToday = (db.prepare("SELECT COALESCE(SUM(total_price), 0) as revenue FROM bookings WHERE status IN ('ACTIVE', 'COMPLETED') AND date(created_at) = date('now')").get() as any).revenue;
  const revenueMonth = (db.prepare("SELECT COALESCE(SUM(total_price), 0) as revenue FROM bookings WHERE status IN ('ACTIVE', 'COMPLETED') AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')").get() as any).revenue;
  
  res.json({
    fleet: { total: totalCars, available: availableCars },
    bookings: { active: activeBookings, pending: pendingBookings },
    customers: { total: totalCustomers },
    revenue: { today: revenueToday, month: revenueMonth }
  });
});

// Internal Uses API
app.get("/api/v1/internal-uses", authenticateAPIToken, (req, res) => {
  const { status, use_type, limit = 50, offset = 0 } = req.query;
  let where = "1=1";
  const params: any[] = [];
  
  if (status) { where += " AND i.status = ?"; params.push(status); }
  if (use_type) { where += " AND i.use_type = ?"; params.push(use_type); }
  
  const total = (db.prepare(`SELECT COUNT(*) as count FROM internal_uses i WHERE ${where}`).get(...params) as any).count;
  const uses = db.prepare(`SELECT i.*, c.brand as car_brand, c.model as car_model, c.plate_number 
    FROM internal_uses i LEFT JOIN cars c ON i.car_id = c.id 
    WHERE ${where} ORDER BY i.start_datetime DESC LIMIT ? OFFSET ?`).all(...params, parseInt(limit as string), parseInt(offset as string));
  
  res.json({ total, limit: parseInt(limit as string), offset: parseInt(offset as string), data: uses });
});

app.post("/api/v1/internal-uses", authenticateAPIToken, (req, res) => {
  try {
    const { car_id, branch_id, use_type, purpose, driver_name, driver_phone, start_datetime, planned_end_datetime, start_odometer, notes } = req.body;
    
    if (!car_id || !use_type || !start_datetime) {
      return res.status(400).json({ error: "car_id, use_type, and start_datetime are required" });
    }
    
    const result = db.prepare(`INSERT INTO internal_uses (car_id, branch_id, use_type, purpose, driver_name, driver_phone, start_datetime, planned_end_datetime, start_odometer, notes, authorized_by, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      car_id, branch_id || null, use_type, purpose || null, driver_name || null, driver_phone || null, start_datetime, planned_end_datetime || null, start_odometer || null, notes || null, req.admin.id, req.admin.id
    );
    
    db.prepare("UPDATE cars SET status = 'INTERNAL' WHERE id = ?").run(car_id);
    
    const internalUse = db.prepare("SELECT * FROM internal_uses WHERE id = ?").get(result.lastInsertRowid);
    logAudit(req.admin.id, 'create', 'internal_use', result.lastInsertRowid as number, null, internalUse, req);
    
    res.status(201).json(internalUse);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.patch("/api/v1/internal-uses/:id/complete", authenticateAPIToken, (req, res) => {
  try {
    const { end_odometer } = req.body;
    const use = db.prepare("SELECT * FROM internal_uses WHERE id = ?").get(req.params.id) as any;
    if (!use) return res.status(404).json({ error: "Internal use record not found" });
    
    db.prepare("UPDATE internal_uses SET status = 'COMPLETED', end_datetime = datetime('now'), end_odometer = ?, updated_at = datetime('now') WHERE id = ?").run(end_odometer || null, req.params.id);
    db.prepare("UPDATE cars SET status = 'AVAILABLE' WHERE id = ?").run(use.car_id);
    
    if (end_odometer) {
      db.prepare("UPDATE cars SET current_odometer = ?, last_odometer_update = datetime('now') WHERE id = ?").run(end_odometer, use.car_id);
    }
    
    const updatedUse = db.prepare("SELECT * FROM internal_uses WHERE id = ?").get(req.params.id);
    logAudit(req.admin.id, 'complete', 'internal_use', parseInt(req.params.id), { status: 'ACTIVE' }, { status: 'COMPLETED' }, req);
    
    res.json(updatedUse);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// End of Mobile API endpoints

app.listen(PORT, "0.0.0.0", () => {
  console.log(`RentOS v2 running at http://0.0.0.0:${PORT}`);
  console.log("Login with: admin@rentcar.com / admin123");
});

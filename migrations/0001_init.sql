-- ============================================
-- MSOFT Market Please - Migración inicial
-- ============================================

-- Sellers
CREATE TABLE IF NOT EXISTS sellers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  qvapay_username TEXT NOT NULL,
  qvapay_uuid TEXT NOT NULL UNIQUE,
  store_name TEXT NOT NULL,
  store_slug TEXT NOT NULL UNIQUE,
  kyc_verified INTEGER NOT NULL DEFAULT 0,          -- 0 = no, 1 = sí
  balance_pending REAL NOT NULL DEFAULT 0,         -- dinero en escrow (retenido 7 días)
  balance_available REAL NOT NULL DEFAULT 0,       -- listo para payout
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Products
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  price REAL NOT NULL,
  file_key TEXT NOT NULL,                          -- key en R2
  download_limit INTEGER NOT NULL DEFAULT 3,
  download_expiry_hours INTEGER NOT NULL DEFAULT 24,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (seller_id) REFERENCES sellers(id)
);

-- Orders
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  buyer_qvapay_uuid TEXT NOT NULL,
  seller_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  platform_fee REAL NOT NULL,                      -- 10%
  seller_amount REAL NOT NULL,                     -- 90%
  qvapay_invoice_uuid TEXT,
  status TEXT NOT NULL DEFAULT 'pending',          -- pending | paid | delivered | completed | disputed | cancelled
  download_token TEXT UNIQUE,
  download_expires_at TEXT,
  download_count INTEGER NOT NULL DEFAULT 0,
  paid_at TEXT,
  delivered_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (seller_id) REFERENCES sellers(id)
);

-- Payouts
CREATE TABLE IF NOT EXISTS payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',          -- pending | processing | completed | failed
  qvapay_transfer_id TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  FOREIGN KEY (seller_id) REFERENCES sellers(id)
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_delivered_at ON orders(delivered_at);
CREATE INDEX IF NOT EXISTS idx_orders_download_token ON orders(download_token);
CREATE INDEX IF NOT EXISTS idx_sellers_qvapay_uuid ON sellers(qvapay_uuid);
CREATE INDEX IF NOT EXISTS idx_sellers_store_slug ON sellers(store_slug);
CREATE INDEX IF NOT EXISTS idx_payouts_status ON payouts(status);
CREATE INDEX IF NOT EXISTS idx_products_seller ON products(seller_id);

export interface Env {
  DB: D1Database;
  QVAPAY_APP_ID: string;
  QVAPAY_APP_SECRET: string;
  QVAPAY_WEBHOOK_SECRET: string;
  FILEBASE_ACCESS_KEY: string;
  FILEBASE_SECRET_KEY: string;
  FILEBASE_BUCKET: string;
  FILEBASE_ENDPOINT: string;
}

export interface Seller {
  id: number;
  qvapay_username: string;
  qvapay_uuid: string;
  store_name: string;
  store_slug: string;
  kyc_verified: number;
  balance_pending: number;
  balance_available: number;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: number;
  seller_id: number;
  title: string;
  description: string | null;
  price: number;
  file_key: string;
  download_limit: number;
  download_expiry_hours: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface Order {
  id: number;
  product_id: number;
  buyer_qvapay_uuid: string;
  seller_id: number;
  amount: number;
  platform_fee: number;
  seller_amount: number;
  qvapay_invoice_uuid: string | null;
  status: string;
  download_token: string | null;
  download_expires_at: string | null;
  download_count: number;
  paid_at: string | null;
  delivered_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Payout {
  id: number;
  seller_id: number;
  amount: number;
  status: string;
  qvapay_transfer_id: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

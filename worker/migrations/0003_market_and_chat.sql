-- 二手市集分类：存量二手书自动归入 'book'
ALTER TABLE books ADD COLUMN category TEXT NOT NULL DEFAULT 'book';
CREATE INDEX IF NOT EXISTS idx_books_category ON books(category);

-- 买卖双方 1v1 交易私聊会话索引表（按 商品 + 买家 唯一）
CREATE TABLE IF NOT EXISTS chat_threads (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  buyer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_message TEXT,
  last_message_at TEXT,
  buyer_unread INTEGER NOT NULL DEFAULT 0,
  seller_unread INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(item_id, buyer_id)
);
CREATE INDEX IF NOT EXISTS idx_chat_threads_buyer ON chat_threads(buyer_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_threads_seller ON chat_threads(seller_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_threads_item ON chat_threads(item_id);

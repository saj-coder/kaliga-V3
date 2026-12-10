-- Kaliga V3: private support and Telegram link storage.
-- Additive only. No real data, credentials, webhook or outgoing network calls.
-- Support belongs to the account, not to a particular league season, as in V2.
-- The API must enforce account status, ownership, admin authorization,
-- message throttling, ticket transitions and webhook authentication.

CREATE TABLE support_tickets (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES member_profiles(user_id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('support','comment')),
  subject TEXT NOT NULL CHECK (length(trim(subject)) BETWEEN 2 AND 140),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX support_tickets_user_idx ON support_tickets(user_id,updated_at DESC);
CREATE INDEX support_tickets_status_idx ON support_tickets(status,updated_at DESC);

CREATE TABLE support_messages (
  id TEXT PRIMARY KEY NOT NULL,
  ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE RESTRICT,
  sender TEXT NOT NULL CHECK (sender IN ('user','support')),
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 3000),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (id,ticket_id)
);
CREATE INDEX support_messages_ticket_idx ON support_messages(ticket_id,created_at);

-- Preserve the existing single-chat link semantics. Composite FK also prevents
-- accidentally linking a Telegram reply to a different support ticket.
CREATE TABLE telegram_links (
  message_id TEXT PRIMARY KEY NOT NULL,
  ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  telegram_message_id INTEGER UNIQUE CHECK (telegram_message_id IS NULL OR typeof(telegram_message_id)='integer'),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (message_id,ticket_id) REFERENCES support_messages(id,ticket_id) ON DELETE CASCADE
);
CREATE INDEX telegram_links_ticket_idx ON telegram_links(ticket_id);

-- Keep original textual update IDs for migration and webhook deduplication.
CREATE TABLE telegram_received (
  update_id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Future API: atomically persist messages and ticket status; user messages
-- require an active profile, owned non-closed ticket and the existing 12-second
-- cooldown and rolling 30-message/24-hour limit. Telegram delivery, retries,
-- webhook idempotency and secrets require separate implementation and tests.

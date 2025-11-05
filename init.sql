-- This table stores the state of every order ever submitted.
CREATE TABLE orders (
    order_id UUID PRIMARY KEY,
    client_id VARCHAR(255) NOT NULL,
    instrument VARCHAR(50) NOT NULL,
    side VARCHAR(4) NOT NULL,
    type VARCHAR(10) NOT NULL,
    price DECIMAL,
    quantity DECIMAL NOT NULL,
    filled_quantity DECIMAL DEFAULT 0,
    status VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);

-- This table stores a record for every trade execution.
CREATE TABLE trades (
    trade_id UUID PRIMARY KEY,
    buy_order_id UUID NOT NULL,
    sell_order_id UUID NOT NULL,
    price DECIMAL NOT NULL,
    quantity DECIMAL NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL
);

-- This is our Write-Ahead Log (WAL). Every command is logged here first.
CREATE TABLE event_log (
    event_id SERIAL PRIMARY KEY,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    event_type VARCHAR(50) NOT NULL,
    payload JSONB NOT NULL
);

-- This table stores periodic snapshots of the in-memory order book.
CREATE TABLE order_book_snapshots (
    snapshot_id SERIAL PRIMARY KEY,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    instrument VARCHAR(50) NOT NULL,
    snapshot_data JSONB NOT NULL
);

-- Add indexes for faster querying
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_trades_timestamp ON trades(timestamp);
CREATE INDEX idx_event_log_timestamp ON event_log(timestamp);
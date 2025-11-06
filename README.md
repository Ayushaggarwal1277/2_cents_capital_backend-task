# 🚀 High-Performance Trading System Backend

## 📋 Table of Contents
- [Objective](#-objective)
- [Tech Stack](#-tech-stack)
- [How to Build and Run](#-how-to-build-and-run)
- [How to Run Tests](#-how-to-run-tests)
- [API Documentation](#-api-documentation)
- [Design Document](#-design-document)

---

## 🎯 Objective

To design and implement a **scalable backend service** that:
- Ingests streamed trade orders via HTTP
- Performs matching/clearing for a single-instrument (BTC-USD) exchange
- Persists trade history with durability guarantees
- Exposes low-latency APIs and metrics for real-time analytics
- Demonstrates robustness under load and failure scenarios

---

## 🛠️ Tech Stack

| Component | Technology | Purpose |
|-----------|-----------|---------|
| **Runtime** | Node.js (ES Modules) | High-performance JavaScript execution |
| **Web Framework** | Express.js | HTTP API and routing |
| **Database** | PostgreSQL | Persistence and recovery |
| **Cache** | Redis | Idempotency key management |
| **Containerization** | Docker & Docker Compose | Service orchestration |
| **Testing** | Jest (Unit), k6 (Load) | Quality assurance |
| **Observability** | prom-client | Prometheus metrics |
| **Data Structures** | Doubly Linked Lists | O(1) order queue operations |

---

## 🏗️ How to Build and Run

The entire application stack (Node.js app, PostgreSQL database, and Redis cache) is **fully containerized** and managed by Docker Compose.

### Prerequisites

- **[Docker Desktop](https://www.docker.com/products/docker-desktop/)** must be installed and running
- **k6** must be installed locally to run load tests

### Run the System

#### 1️⃣ Clean Start (Recommended)
To stop any running containers and delete all persistent data (database volumes):

```bash
docker compose down -v
```

#### 2️⃣ Build and Run
This single command will build the Node.js application image from the `Dockerfile`, start all three containers (app, postgres, redis), and run the `init.sql` database initialization script:

```bash
docker compose up --build
```

💡 **Tip:** Add the `-d` flag to run in detached (background) mode.

The application will be available at **`http://localhost:3000`**

---

## 🧪 How to Run Tests

### Unit Tests
These tests validate the core matching engine logic in isolation. They **do not require** the Docker containers to be running.

```bash
# Run all Jest unit tests
npm test
```

✅ **Expected Result:** 12 tests passing, covering:
- Basic order management (add/cancel)
- Full and partial fills
- Market orders walking the book
- Price-time priority (FIFO)
- Edge cases

### Load Tests
These tests run against the **live, containerized application**.

#### Step 1: Ensure the system is running
```bash
docker compose up --build -d
```

#### Step 2: Run the smoke test (to verify basic API connectivity)
```bash
k6 run smoke-test.js
```

#### Step 3: Run the full load test
```bash
k6 run load-test.js
```

### Fixture Burst Test
This script populates the order book with **100,000 limit orders** and then fires a burst of market orders to test matching against a deep book.

#### Ensure the system is running (on a clean database):
```bash
docker compose down -v
docker compose up --build -d
```

#### Run the script:
```bash
node fixtures/gen_orders.js
```

---

## 📡 API Documentation (Endpoints & Examples)

### `POST /orders`
Places a new order. Requires an `Idempotency-Key` header for safety.

**Example (Limit Order):**
```bash
curl -X POST http://localhost:3000/orders \
-H "Content-Type: application/json" \
-H "Idempotency-Key: $(uuidgen)" \
-d '{
  "clientId": "client-A",
  "instrument": "BTC-USD",
  "side": "buy",
  "type": "limit",
  "price": 70000,
  "quantity": 0.5,
  "order_id": "a1b2c3d4-0001-0001-0001-000000000001"
}'
```

**Response:**
```json
{
  "message": "Order accepted for processing",
  "orderId": "a1b2c3d4-0001-0001-0001-000000000001",
  "status": "open"
}
```

---

### `POST /orders/{order_id}/cancel`
Cancels an existing open order.

**Example:**
```bash
curl -X POST http://localhost:3000/orders/a1b2c3d4-0001-0001-0001-000000000001/cancel
```

**Response:**
```json
{
  "message": "Order cancelled successfully",
  "orderId": "a1b2c3d4-0001-0001-0001-000000000001"
}
```

---

### `GET /data/orderbook`
Returns a snapshot of the current in-memory order book.

**Example (Get top 10 levels):**
```bash
curl "http://localhost:3000/data/orderbook?levels=10"
```

**Response:**
```json
{
  "bids": [
    {"price": 69000, "size": 1.5},
    {"price": 68500, "size": 2.0}
  ],
  "asks": [
    {"price": 70000, "size": 1.0},
    {"price": 70500, "size": 0.5}
  ]
}
```

---

### `GET /data/trades`
Returns a list of the most recent trades from the database.

**Example (Get last 50 trades):**
```bash
curl "http://localhost:3000/data/trades?limit=50"
```

**Response:**
```json
[
  {
    "trade_id": "d06f49b4-dec3-4980-b567-bdd0fedec64e",
    "buy_order_id": "3bc2251a-1179-43ff-b316-848289749ae3",
    "sell_order_id": "57c6ca62-5bc7-4fd0-b3aa-949b92c05889",
    "price": "75000",
    "quantity": "1",
    "timestamp": "2025-11-05T20:14:30.277Z"
  }
]
```

---

### `GET /data/orders/{order_id}`
Retrieves the current status and details of a specific order from the database.

**Example:**
```bash
curl http://localhost:3000/data/orders/a1b2c3d4-0001-0001-0001-000000000001
```

**Response:**
```json
{
  "order_id": "57c6ca62-5bc7-4fd0-b3aa-949b92c05889",
  "client_id": "client-A",
  "instrument": "BTC-USD",
  "side": "sell",
  "type": "limit",
  "price": "75000",
  "quantity": "1.5",
  "filled_quantity": "1.0",
  "status": "partially_filled",
  "created_at": "2025-11-05T20:12:24.027Z",
  "updated_at": "2025-11-05T20:14:30.277Z"
}
```

---

### `GET /stream`
Connects to the real-time **Server-Sent Events (SSE)** stream. This is a persistent connection that will push live updates.

**Example (Listen for events):**
```bash
curl http://localhost:3000/stream
```

**Events Broadcasted:**
- `event: welcome` - Connection established
- `event: new_trade` - Trade executed
- `event: order_update` - Order status changed
- `event: orderbook_update` - Order book changed

**Example SSE Output:**
```
event: welcome
data: {"message":"SSE connection established"}

event: new_trade
data: {"trade_id":"d06f49b4...","price":"75000","quantity":"1"}

event: order_update
data: {"orderId":"57c6ca62...","status":"partially_filled"}
```

---

### `GET /healthz`
A simple health check endpoint. Returns `OK` with a 200 status.

**Example:**
```bash
curl http://localhost:3000/healthz
```

**Response:**
```
OK
```

---

### `GET /metrics`
Exposes all application metrics in a **Prometheus-compatible** format.

**Example:**
```bash
curl http://localhost:3000/metrics
```

**Sample Output:**
```
# HELP order_processing_duration_seconds Order processing latency
# TYPE order_processing_duration_seconds histogram
order_processing_duration_seconds_bucket{le="0.001"} 150
order_processing_duration_seconds_bucket{le="0.005"} 280
...

# HELP total_orders_processed_total Total number of orders processed
# TYPE total_orders_processed_total counter
total_orders_processed_total 1523
```

---

## 📐 Design Document

### 6.1. System Architecture

The service is designed as a **modular, 5-part system** to ensure a clean separation of concerns:

#### 1️⃣ **Ingestion Layer (API)**
A set of Express.js routes, controllers, and middleware responsible for handling all incoming HTTP requests. This layer performs:
- Initial validation
- Idempotency checks (via Redis)
- Authentication (if required)

#### 2️⃣ **Concurrent Queue**
A simple, in-memory `Array` that acts as a buffer. The Ingestion Layer adds validated order commands to this queue.

#### 3️⃣ **Core Matching Engine**
A single, dedicated `processQueue` loop in `server.js` that acts as the **"consumer"**. It:
- Pulls one command at a time from the queue
- Executes it against the in-memory `OrderBook.js` class
- Ensures all state-changing operations are **strictly serialized**

#### 4️⃣ **Persistence Layer**
A dedicated service (`persistence/persistenceService.js`) that handles all communication with the PostgreSQL database. It is called after the in-memory processing to:
- Log all events (Write-Ahead Log)
- Persist results (trades, order updates)
- Wrap operations in ACID transactions

#### 5️⃣ **Broadcast Layer**
`SseService.js` manages a list of connected clients. After an event is persisted, the Core Engine notifies this service to broadcast the new data (trades, order updates) to all subscribers.

---

### 6.2. Concurrency Model: The Producer-Consumer Pattern
The core architectural choice is the **Producer-Consumer pattern**. This is essential for a Node.js application that must perform a stateful, CPU-bound task (like order matching) without compromising on high-throughput I/O.

#### **Producers**
The Express.js API endpoints act as concurrent **"producers"**. Thanks to Node.js's non-blocking event loop, the server can handle thousands of simultaneous incoming HTTP requests. The only job of these producers is to perform fast, non-blocking tasks:
- Validate input
- Check idempotency (a quick Redis query)
- A valid request is then placed on the in-memory `orderQueue`

#### **Consumer**
A single, asynchronous `processQueue` loop is the **"consumer"**. It:
- Pulls **one�and only one�item** from the queue at a time
- Performs all the state-changing logic:
  - Logging to the WAL
  - Executing the match
  - Persisting the results
  - Broadcasting the events

#### **Why This Works**
This design guarantees **correctness** by ensuring that all state-modifying operations (like matching) are processed in a **strict, serial order**, completely eliminating the possibility of race conditions. It decouples the I/O-bound ingestion from the CPU-bound logic, allowing the system to remain highly responsive.

---

### 6.3. Persistence & Recovery: WAL + Event Replay
To ensure **durability and resilience** against crashes, the system uses a **Write-Ahead Log (WAL)** and **Event Replay** strategy, inspired by the Event Sourcing pattern.

#### **Write-Ahead Log (WAL)**
The system's **"source of truth"** is the `event_log` table in PostgreSQL. When the consumer loop processes a task, its very first action is to write the raw command (e.g., `NEW_ORDER` or `CANCEL_ORDER`) to this append-only table. This guarantees that even if the server crashes during processing, the client's intent is durably saved.

#### **Transactional Persistence**
All database changes that result from a processed event (e.g., updating two orders and inserting one trade) are wrapped in a single PostgreSQL transaction (`BEGIN`/`COMMIT`/`ROLLBACK`). This ensures the database state is always **atomic and consistent** (ACID).

#### **State Recovery**
On application startup, the `recoverState` function runs. It:
1. Loads the most recent order book snapshot (if one exists)
2. Queries the `event_log` for all events that occurred after that snapshot
3. Replays these events, one by one, through the in-memory `OrderBook.js` instance

This **deterministically rebuilds** the order book to its exact pre-crash state, allowing the server to resume operations with **zero data loss**.

---

### 6.4. Performance & Data Structure
The matching engine's performance is dictated by its underlying data structures. This implementation evolved to balance simplicity and performance.

#### **Price Levels**
Price levels for both bids and asks are stored in a **Doubly Linked List**, sorted by price. `bestBid` and `bestAsk` pointers provide **O(1) access** to the best price.

#### **Order Queues**
Each price level contains a **Doubly Linked List** of `Order` objects. This provides **O(1) time complexity** for:
- Adding new orders (enqueuing to the tail)
- Matching orders (dequeuing from the head)
- Perfectly implementing **price-time priority**

#### **Order Lookup**
A central `Map` (`ordersById`) stores a direct reference to every open order, allowing for **O(1) lookups and cancellations**.

#### **Trade-offs**
This doubly linked list architecture provides excellent **O(1) performance** for matching, cancellation, and retrieving the best price. However, as revealed in the load tests, it has a trade-off:

⚠️ **Adding a new order at a price level that does not already exist** requires a **linear scan (O(M))** of the price level list to find the correct insertion point. Under heavy, sustained load with many random prices, this O(M) operation can become a bottleneck and block the Node.js event loop.

**Potential Optimization:** Replace the price level linked list with a **Red-Black Tree** or **Skip List** to achieve O(log M) insertion while maintaining O(1) access to the best price.

---

## 🎉 Summary

This trading engine demonstrates:
- ✅ High-throughput order ingestion (producer-consumer pattern)
- ✅ Correct order matching with price-time priority
- ✅ Durability via WAL and event sourcing
- ✅ Real-time updates via SSE
- ✅ Observable metrics for monitoring
- ✅ Comprehensive test coverage

**Built with:** Node.js, Express, PostgreSQL, Redis, Docker

**Repository:** [https://github.com/Ayushaggarwal1277/2_cents_capital_backend-task](https://github.com/Ayushaggarwal1277/2_cents_capital_backend-task)

---

**Made with ❤️ for high-performance trading systems**

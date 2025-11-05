
High-Performance Trading System Backend
1. Objective
To design and implement a scalable backend service that ingests streamed trade orders (via HTTP), performs matching/clearing for a single-instrument (BTC-USD) exchange, persists trade history, exposes low-latency APIs and metrics for real-time analytics, and demonstrates robustness under load and failure.

2. Tech Stack
Runtime: Node.js (ES Module)

Web Framework: Express.js

Database: PostgreSQL (for persistence and recovery)

In-Memory Store: Redis (for idempotency key management)

Containerization: Docker & Docker Compose

Testing: Jest (Unit Tests), k6 (Load Tests)

Observability: prom-client (for Prometheus metrics)

Core Data Structures: Doubly Linked Lists (for O(1) order queue and price level operations)

3. How to Build and Run
The entire application stack (Node.js app, PostgreSQL database, and Redis cache) is fully containerized and managed by Docker Compose.

Prerequisites:

(https://www.docker.com/products/docker-desktop/) must be installed and running.

k6 must be installed locally to run load tests.

Run the System:

Clean Start (Recommended): To stop any running containers and delete all persistent data (database volumes), run:

Bash

docker compose down -v
Build and Run: This single command will build the Node.js application image from the Dockerfile, start all three containers (app, postgres, redis), and run the init.sql database initialization script.

Bash

docker compose up --build
You can add the -d flag to run in detached (background) mode. The application will be available at http://localhost:3000.

4. How to Run Tests
Unit Tests
These tests validate the core matching engine logic in isolation. They do not require the Docker containers to be running.

Bash

# Run all Jest unit tests
npm test
Load Tests
These tests run against the live, containerized application.

Ensure the system is running:

Bash

docker compose up --build -d
Run the smoke test (to verify basic API connectivity):

Bash

k6 run load-tests/smoke-test.js
Run the full load test:

Bash

k6 run load-tests/load-test.js
Fixture Burst Test
This script populates the order book with 100,000 limit orders and then fires a burst of market orders to test matching against a deep book.

Ensure the system is running (on a clean database):

Bash

docker compose down -v
docker compose up --build -d
Run the script:

Bash

node fixtures/gen_orders.js
5. API Documentation (Endpoints & Examples)
POST /orders
Places a new order. Requires an Idempotency-Key header for safety.

Example (Limit Order):

Bash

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
POST /orders/{order_id}/cancel
Cancels an existing open order.

Example:

Bash

curl -X POST http://localhost:3000/orders/a1b2c3d4-0001-0001-0001-000000000001/cancel
GET /data/orderbook
Returns a snapshot of the current in-memory order book.

Example (Get top 10 levels):

Bash

curl "http://localhost:3000/data/orderbook?levels=10"
GET /data/trades
Returns a list of the most recent trades from the database.

Example (Get last 50 trades):

Bash

curl "http://localhost:3000/data/trades?limit=50"
GET /data/orders/{order_id}
Retrieves the current status and details of a specific order from the database.

Example:

Bash

curl http://localhost:3000/data/orders/a1b2c3d4-0001-0001-0001-000000000001
GET /stream
Connects to the real-time Server-Sent Events (SSE) stream. This is a persistent connection that will push live updates.

Example (Listen for events):

Bash

curl http://localhost:3000/stream
Events:

event: welcome

event: new_trade

event: order_update

event: orderbook_update

GET /healthz
A simple health check endpoint. Returns OK with a 200 status.

Example:

Bash

curl http://localhost:3000/healthz
GET /metrics
Exposes all application metrics in a Prometheus-compatible format.

Example:

Bash

curl http://localhost:3000/metrics
6. Design Document
6.1. System Architecture
The service is designed as a modular, 5-part system to ensure a clean separation of concerns:

Ingestion Layer (API): A set of express.js routes, controllers, and middleware responsible for handling all incoming HTTP requests. This layer performs initial validation, idempotency checks, and authentication.

Concurrent Queue: A simple, in-memory Array that acts as a buffer. The Ingestion Layer adds validated order commands to this queue.

Core Matching Engine: A single, dedicated processQueue loop in server.js that acts as the "consumer." It pulls one command at a time from the queue and executes it against the in-memory OrderBook.js class. This ensures all state-changing operations are strictly serialized.

Persistence Layer: A dedicated service (persistence/persistenceService.js) that handles all communication with the PostgreSQL database. It is called after the in-memory processing to log all events and persist the results.

Broadcast Layer: A SseService.js that manages a list of connected clients. After an event is persisted, the Core Engine notifies this service to broadcast the new data (trades, order updates) to all subscribers.

6.2. Concurrency Model: The Producer-Consumer Pattern
The core architectural choice is the Producer-Consumer pattern. This is essential for a Node.js application that must perform a stateful, CPU-bound task (like order matching) without compromising on high-throughput I/O.

Producers: The Express.js API endpoints act as concurrent "producers". Thanks to Node.js's non-blocking event loop, the server can handle thousands of simultaneous incoming HTTP requests [],,. The only job of these producers is to perform fast, non-blocking tasks: validate input and check idempotency (a quick Redis query,). A valid request is then placed on the in-memory orderQueue.   

Consumer: A single, asynchronous processQueue loop is the "consumer". It pulls one—and only one—item from the queue at a time. It then performs all the state-changing logic: logging to the WAL, executing the match, persisting the results, and broadcasting the events.

This design guarantees correctness by ensuring that all state-modifying operations (like matching) are processed in a strict, serial order, completely eliminating the possibility of race conditions. It decouples the I/O-bound ingestion from the CPU-bound logic, allowing the system to remain highly responsive.   

6.3. Persistence & Recovery: WAL + Event Replay
To ensure durability and resilience against crashes, the system uses a Write-Ahead Log (WAL) and Event Replay strategy, inspired by the Event Sourcing pattern,,,,,,,,,,,,,,,,,,,,,,,.

Write-Ahead Log (WAL): The system's "source of truth" is the event_log table in PostgreSQL. When the consumer loop processes a task, its very first action is to write the raw command (e.g., NEW_ORDER or CANCEL_ORDER) to this append-only table,,,,,,,,,,,,,,,,,,,,,,,. This guarantees that even if the server crashes during processing, the client's intent is durably saved.

Transactional Persistence: All database changes that result from a processed event (e.g., updating two orders and inserting one trade) are wrapped in a single PostgreSQL transaction (BEGIN/COMMIT/ROLLBACK) [], [], [], [], [],,,,,,,,,,,,,,,,,,, [], [], [], [], [], [],,,,, [], [], [], [],,,,, [], []. This ensures the database state is always atomic and consistent (ACID),,,,,,,,,,,,,,,,,,,,,,,.   

State Recovery: On application startup, the recoverState function runs. It loads the most recent order book snapshot (if one exists) and then queries the event_log for all events that occurred after that snapshot [],,,,,,,,,,,,, [],,,,,,,,, []. It replays these events, one by one, through the in-memory OrderBook.js instance. This deterministically rebuilds the order book to its exact pre-crash state, allowing the server to resume operations with zero data loss.   

6.4. Performance & Data Structure
The matching engine's performance is dictated by its underlying data structures. This implementation evolved to balance simplicity and performance.

Price Levels: Price levels for both bids and asks are stored in a Doubly Linked List, sorted by price. bestBid and bestAsk pointers provide O(1) access to the best price.

Order Queues: Each price level contains a Doubly Linked List of Order objects. This provides O(1) time complexity for adding new orders (enqueuing to the tail) and matching orders (dequeuing from the head), perfectly implementing price-time priority.

Order Lookup: A central Map (ordersById) stores a direct reference to every open order, allowing for O(1) lookups and cancellations.

This doubly linked list architecture provides excellent O(1) performance for matching, cancellation, and retrieving the best price. However, as revealed in the load tests, it has a trade-off: adding a new order at a price level that does not already exist requires a linear scan (O(M)) of the price level list to find the correct insertion point. Under heavy, sustained load with many random prices, this O(M) operation can become a bottleneck and block the Node.js event loop.
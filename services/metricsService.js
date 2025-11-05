import client from 'prom-client';

// Create a Registry to register all metrics
const register = new client.Registry();

// Enable default metrics (like heap size, event loop lag, etc.)
client.collectDefaultMetrics({ register });

// --- Custom Metrics ---

const ordersReceived = new client.Counter({
  name: 'orders_received_total',
  help: 'Total number of orders received',
});

const ordersMatched = new client.Counter({
  name: 'orders_matched_total',
  help: 'Total number of orders (trades) matched',
});

const ordersRejected = new client.Counter({
  name: 'orders_rejected_total',
  help: 'Total number of orders rejected (e.g., validation, idempotency)',
});

const orderbookDepth = new client.Gauge({
  name: 'current_orderbook_depth',
  help: 'The total number of open orders currently in the book',
});

const orderLatency = new client.Histogram({
  name: 'order_latency_seconds',
  help: 'Latency of order processing from receipt to persistence',
  // Buckets in seconds
  buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 5],
});

// Register all custom metrics
register.registerMetric(ordersReceived);
register.registerMetric(ordersMatched);
register.registerMetric(ordersRejected);
register.registerMetric(orderbookDepth);
register.registerMetric(orderLatency);

// Export named and default metrics object
export const metrics = {
  ordersReceived,
  ordersMatched,
  ordersRejected,
  orderbookDepth,
  orderLatency,
};

// Function to get all metrics as a formatted string
export const getMetrics = async () => {
  return await register.metrics();
};

// Export the registry itself (for Prometheus route)
export { register };

// Default export (for convenience)
export default {
  register,
  metrics,
  getMetrics,
};

import { randomUUID } from 'crypto';
import fetch from 'node-fetch'; 

const API_URL = 'http://localhost:3000/orders';
const TOTAL_LIMIT_ORDERS = 100000;
const MARKET_ORDER_BURST = 100;
const CONCURRENT_BATCH_SIZE = 100; // Balanced concurrency to avoid overwhelming
const BATCH_DELAY_MS = 200; // Delay between batches to allow queue processing

/**
 * Sends a single order to the API.
 */
async function sendOrder(order) {
  const idempotencyKey = randomUUID();
  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(order),
      signal: AbortSignal.timeout(30000), // Increased to 30-second timeout
    });

    if (!response.ok) {
      console.error(`Error: ${response.status} - ${await response.text()}`);
      return false;
    }
    return true;
  } catch (error) {
    console.error(`Request failed: ${error.message}`);
    return false;
  }
}

/**
 * Generates a random price within a band, rounded to 2 decimal places.
 */
function randPrice(min, max) {
  return (Math.random() * (max - min) + min).toFixed(2);
}

/**
 * Generates a random quantity, rounded to 4 decimal places.
 */
function randQty() {
  return (Math.random() * 0.5 + 0.01).toFixed(4);
}

/**
 * Creates a single realistic limit order.
 */
function generateLimitOrder() {
  const side = Math.random() < 0.5 ? 'buy' : 'sell';
  const price = side === 'buy' ? randPrice(69000, 69999) : randPrice(70001, 71000);

  return {
    clientId: `fixture-limit-${randomUUID()}`, // Changed from client_id to clientId
    instrument: 'BTC-USD',
    side,
    type: 'limit',
    price: parseFloat(price),
    quantity: parseFloat(randQty()),
  };
}

/**
 * Creates a market order with a larger quantity to test matching.
 */
function generateMarketOrder() {
  return {
    clientId: `fixture-market-${randomUUID()}`, // Changed from client_id to clientId
    instrument: 'BTC-USD',
    side: Math.random() < 0.5 ? 'buy' : 'sell',
    type: 'market',
    quantity: parseFloat((Math.random() * 2 + 0.5).toFixed(2)), // Larger quantity
  };
}

/**
 * Main execution function
 */
async function runFixtureTest() {
  // --- Phase 1: Build the Order Book ---
  console.log(`Starting to build order book with ${TOTAL_LIMIT_ORDERS} limit orders...`);
  console.log(`(This will be done in batches of ${CONCURRENT_BATCH_SIZE})`);

  for (let i = 0; i < TOTAL_LIMIT_ORDERS; i += CONCURRENT_BATCH_SIZE) {
    const promises = [];
    for (let j = 0; j < CONCURRENT_BATCH_SIZE && (i + j) < TOTAL_LIMIT_ORDERS; j++) {
      promises.push(sendOrder(generateLimitOrder()));
    }

    await Promise.all(promises);

    // Add delay between batches to avoid overwhelming the server
    await new Promise(res => setTimeout(res, BATCH_DELAY_MS));

    if ((i + CONCURRENT_BATCH_SIZE) % 1000 === 0) {
      console.log(`... Sent ${Math.min(i + CONCURRENT_BATCH_SIZE, TOTAL_LIMIT_ORDERS)} / ${TOTAL_LIMIT_ORDERS} limit orders`);
    }
  }
  console.log('--- Order book build complete. ---');

  // --- Phase 2: Burst of Market Orders ---
  console.log('\nPausing for 5 seconds before market burst...');
  await new Promise(res => setTimeout(res, 5000));

  console.log(`Sending burst of ${MARKET_ORDER_BURST} market orders...`);
  const burstPromises = [];
  for (let i = 0; i < MARKET_ORDER_BURST; i++) {
    burstPromises.push(sendOrder(generateMarketOrder()));
  }

  await Promise.all(burstPromises);

  console.log('--- Market order burst complete. ---');
  console.log('Test finished. Check server logs and /data/trades endpoint for results.');
}

// Start the script
runFixtureTest().catch(console.error);

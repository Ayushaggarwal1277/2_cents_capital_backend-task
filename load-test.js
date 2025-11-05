// load-tests/load-test.js

import http from 'k6/http';
import { check, sleep } from 'k6';
import { uuidv4 } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

export const options = {
  stages: [
    { duration: '30s', target: 10 },  // Ramp up to 10 users over 30 seconds
    { duration: '1m', target: 20 },   // Ramp up to 20 users over 1 minute
    { duration: '1m', target: 20 },   // Stay at 20 users for 1 minute
    { duration: '30s', target: 0 },   // Ramp down to 0 users over 30 seconds
  ],
  thresholds: {
    // Fail the test if the 95th percentile of response time is > 500ms (more realistic)
    http_req_duration: ['p(95)<500'],
    // Fail the test if more than 5% of requests fail (more realistic for load test)
    http_req_failed: ['rate<0.05'],
  },
};

export default function () {
  const url = 'http://localhost:3000/orders';
  const idempotencyKey = uuidv4();
  const headers = {
    'Content-Type': 'application/json',
    'Idempotency-Key': idempotencyKey,
  };

  // Randomly choose between a limit and a market order to simulate mixed traffic
  const orderType = Math.random() < 0.7? 'limit' : 'market';
  const price = orderType === 'limit'? 70000 + (Math.random() * 100 - 50) : null;

  const payload = JSON.stringify({
    clientId: `client-${__VU}-${__ITER}`, // Unique client ID per iteration
    instrument: 'BTC-USD',
    side: Math.random() < 0.5? 'buy' : 'sell',
    type: orderType,
    price: price,
    quantity: Math.random() * 0.5,
  });

  const res = http.post(url, payload, { headers, timeout: '10s' });

  const passed = check(res, {
    'is status 202 Accepted': (r) => r.status === 202,
    'response time < 1s': (r) => r.timings.duration < 1000,
  });

  // Log failures for debugging (only log first few to avoid spam)
  if (!passed && __ITER < 5) {
    console.log(`Request failed - Status: ${res.status}, Body: ${res.body}, Duration: ${res.timings.duration}ms`);
  }

  sleep(0.5); // Wait for half a second between requests
}
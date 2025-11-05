// load-tests/smoke-test.js

import http from 'k6/http';
import { check, sleep } from 'k6';
import { uuidv4 } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

export const options = {
  vus: 1, // 1 virtual user
  duration: '10s', // for 10 seconds
};

export default function () {
  const url = 'http://localhost:3000/orders';

  // 1. Arrange: Prepare the request payload and headers
  const idempotencyKey = uuidv4();
  const headers = {
    'Content-Type': 'application/json',
    'Idempotency-Key': idempotencyKey,
  };

  const payload = JSON.stringify({
    clientId: 'client-smoke-test',
    instrument: 'BTC-USD',
    side: 'buy',
    type: 'limit',
    price: 70000.5,
    quantity: 0.1,
  });

  // 2. Act: Send the POST request
  const res = http.post(url, payload, { headers });

  // 3. Assert: Check if the response is correct
  check(res, {
    'is status 202 Accepted': (r) => r.status === 202,
    'response has orderId': (r) => r.json('orderId')!== undefined,
  });

  sleep(1); // Wait for 1 second between requests
}
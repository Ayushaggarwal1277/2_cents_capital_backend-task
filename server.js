import express from 'express';
import Redis from 'ioredis';
import OrderBook from './controllers/OrderBook.controller.js';
import  createOrderController from './controllers/manageOrder.controller.js';
import createOrderRoutes from './routes/orders.routes.js';
import persistenceService from './persistence/persistenceService.js';
import db from './persistence/db.js';
import createDataRoutes from './routes/dataRoutes.js';
import SseService from './services/SseService.js';
import { Counter,Histogram } from 'prom-client';
import metricsService from './services/metricsService.js';

const app = express();
const port = 3000;

// Middleware to parse JSON bodies
app.use(express.json());

const orderBook = new OrderBook('BTC-USD');
const orderQueue = [];

// Define metrics
const orderProcessingLatency = new Histogram({
    name: 'order_processing_latency_seconds',
    help: 'Order processing latency in seconds',
    buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1]
});

let isProcessing = false;

//... (other imports)...

// --- Redis Client (Updated) ---
const redisClient = new Redis({
    host: process.env.REDIS_HOST || 'localhost', // Use env var
    port: 6379,
});
//...

// Handle Redis connection errors gracefully
redisClient.on('error', (err) => {
    console.warn('Redis connection error (server will continue without caching):', err.message);
});

redisClient.on('connect', () => {
    console.log('Redis connected successfully');
});

async function processQueue(){
    if(isProcessing || orderQueue.length===0){
        setTimeout(processQueue,10);// Check again after 10ms
        return;
    } 

    isProcessing = true;
    const task = orderQueue.shift();
    const endLatencyTimer = orderProcessingLatency.startTimer();

    try {
        if(task.type==='cancel'){
            await persistenceService.logEvent('CANCEL_ORDER', { orderId: task.orderId });
    
        }
        else{
            await persistenceService.logEvent('NEW_ORDER', task);
        }

        let trades = [];
        let affectedOrders = [];

        if(task.type==='cancel'){
            console.log(`Processing cancel for orderId: ${task.orderId}`);
            const cancelledOrder = orderBook.cancelOrder(task.orderId);
            if (cancelledOrder) {
                affectedOrders.push(cancelledOrder);
            }
        } else {
            console.log(`Processing new order: ${task.orderId}`);
            const result = orderBook.addOrder(task); // Assume addOrder now returns { trades, affectedOrders }
            trades = result.trades;
            affectedOrders = result.affectedOrders;
        }

        if (affectedOrders.length > 0 || trades.length > 0) {
            await persistenceService.persistOutcomes(affectedOrders, trades);
            for(const trade of trades){
                SseService.broadcast('new-trade',trade);
            }
            for(const order of affectedOrders){
                SseService.broadcast('order-update',order);
            }
            SseService.broadcast('order-book-update', orderBook.getSnapshot(20));
        }
        metricsService.metrics.orderbookDepth.set(orderBook.ordersById.size);

    } catch (error) {
        console.error('Error processing task:', error);
        
    } finally{
        endLatencyTimer();
    }

    isProcessing = false;
    setImmediate(processQueue);
        
}
// --- State Recovery Logic ---
async function recoverState() {
    console.log('Starting state recovery...');
    const client = await db.getClient();
    try {
        // 1. Load the latest snapshot
        const snapshotRes = await client.query('SELECT snapshot_data, timestamp FROM order_book_snapshots ORDER BY timestamp DESC LIMIT 1');
        let lastSnapshotTime = new Date(0); // Start from the beginning of time if no snapshot

        if (snapshotRes.rows.length > 0) {
            const snapshot = snapshotRes.rows;
            // Here you would deserialize snapshot.snapshot_data and load it into your orderBook instance
            // For simplicity, we'll just use the timestamp for now.
            lastSnapshotTime = new Date(snapshot.timestamp);
            console.log(`Loaded snapshot from ${lastSnapshotTime.toISOString()}`);
        } else {
            console.log('No snapshot found, replaying all events.');
        }

        // 2. Replay events from the WAL that occurred after the snapshot
        const eventsRes = await client.query('SELECT event_type, payload FROM event_log WHERE timestamp > $1 ORDER BY timestamp ASC', [lastSnapshotTime]);

        console.log(`Replaying ${eventsRes.rows.length} events...`);
        for (const event of eventsRes.rows) {
            if (event.event_type === 'NEW_ORDER') {
                orderBook.addOrder(event.payload);
            } else if (event.event_type === 'CANCEL_ORDER') {
                orderBook.cancelOrder(event.payload.orderId);
            }
        }
        console.log('State recovery complete.');

    } catch (e) {
        console.error('FATAL: State recovery failed. Exiting.', e);
        process.exit(1); // Exit if we can't recover state
    } finally {
        client.release();
    }
}



const orderController = createOrderController(orderQueue, redisClient);

const orderRoutes = createOrderRoutes(orderController, redisClient,metricsService.metrics);

const dataRoutes = createDataRoutes(orderBook);

app.use('/orders',orderRoutes);
app.use('/data',dataRoutes);
app.get('/stream',(req,res)=>{SseService.init(req,res)});
app.get('/healthz', (req, res) => {
  res.status(200).send('OK');
});

app.get('/metrics', async (req, res) => {
  res.set('Content-Type', metricsService.register.contentType);
  res.end(await metricsService.getMetrics());
});

// --- Server Startup (Updated) ---
async function startServer() {
    await recoverState(); // Recover state before starting the server

    app.listen(port, () => {
        console.log(`Trading engine API listening on port ${port}`);
        processQueue(); // Start the consumer loop
    });
}

startServer();
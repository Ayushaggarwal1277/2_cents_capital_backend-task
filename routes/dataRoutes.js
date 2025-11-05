import express from 'express';
import createDataController from '../controllers/dataController.js'; 

export default function createDataRoutes(orderBook) {
    const router = express.Router();
    const dataController = createDataController(orderBook);

    // GET /data/orderbook?levels=N
    router.get('/orderbook', dataController.getOrderBook);

    // GET /data/trades?limit=N
    router.get('/trades', dataController.getRecentTrades);

    // GET /data/orders/:orderId
    router.get('/orders/:orderId', dataController.getOrderStatus);

    return router;
}

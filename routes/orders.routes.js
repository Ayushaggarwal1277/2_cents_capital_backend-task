import express from 'express';
import { body, validationResult } from 'express-validator';


const createOrderRoutes = function(orderController, redisClient, metrics) {
    const router = express.Router();

    // --- Idempotency Middleware ---
    const idempotencyCheck = async (req, res, next) => {
        const idempotencyKey = req.headers['idempotency-key'];
        if (!idempotencyKey) {
            return res.status(400).json({ error: 'Idempotency-Key header is required' });
        }

        try {
            const key = `idempotency:${idempotencyKey}`;
            const isNew = await redisClient.set(key, 'processing', 'EX', 10, 'NX');

            if (!isNew) {
                const cachedResponse = await redisClient.get(key);
                metrics.ordersRejected.inc();
                if (cachedResponse && cachedResponse!== 'processing') {
                    return res.status(200).json(JSON.parse(cachedResponse));
                }
                return res.status(409).json({ error: 'Request with this key is already being processed' });
            }

            res.locals.idempotencyKey = key;
        } catch (err) {
            console.warn('Redis error in idempotency check, continuing without cache:', err.message);
            res.locals.idempotencyKey = null; // Continue without caching
        }
        next();
    };

    const validateOrder = [
        body('side').isIn(['buy', 'sell']).withMessage('Side must be buy or sell'),
        body('type').isIn(['limit', 'market']).withMessage('Type must be limit or market'),
        body('quantity').isFloat({ gt: 0 }).withMessage('Quantity must be greater than 0'),
        body('price').if(body('type').equals('limit')).isFloat({ gt: 0 }).notEmpty().withMessage('Price is required for limit orders'),
        (req, res, next) => {
            const errors = validationResult(req);
            if (!errors.isEmpty()) {
                metrics.ordersRejected.inc(); // Increment rejected counter
                if (res.locals.idempotencyKey) {
                    redisClient.del(res.locals.idempotencyKey); // Clear idempotency key on validation fail
                }
                return res.status(400).json({ errors: errors.array() });
            }
            next();
        }
    ];

   
    router.post('/',
        idempotencyCheck,
        validateOrder,
        [
            body('clientId').notEmpty().withMessage('Client ID is required'),
            body('instrument').notEmpty().withMessage('Instrument is required'),
            body('side').isIn(['buy', 'sell']).withMessage('Side must be buy or sell'),
            body('type').isIn(['limit', 'market']).withMessage('Type must be limit or market'),
            body('quantity').isFloat({ gt: 0 }).withMessage('Quantity must be greater than 0'),
            body('price').if(body('type').equals('limit')).isFloat({ gt: 0 }).notEmpty().withMessage('Price is required for limit orders and must be greater than 0'),
        ],
        orderController.createOrder
    );

    
    router.post('/:orderId/cancel', orderController.cancelOrder);

    return router;
};

export default createOrderRoutes;
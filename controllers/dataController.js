import db from '../persistence/db.js';

// Factory function to create the controller with its dependencies
const createDataController = (orderBook) => {
    return {
        // Get the current snapshot of the order book from memory
        getOrderBook(req, res) {
            try {
                // Parse levels query param, default to 20
                const levels = parseInt(req.query.levels) || 20;

                // Retrieve snapshot from in-memory order book
                const snapshot = orderBook.getSnapshot(levels);
                res.status(200).json(snapshot);
            } catch (err) {
                console.error('Error fetching order book snapshot:', err);
                res.status(500).json({ error: 'Internal server error' });
            }
        },

        // Get the most recent trades from the database
        async getRecentTrades(req, res) {
            const limit = parseInt(req.query.limit) || 50;

            try {
                const query = 'SELECT * FROM trades ORDER BY timestamp DESC LIMIT $1';
                const { rows } = await db.query(query, [limit]);
                res.status(200).json(rows);
            } catch (err) {
                console.error('Error fetching recent trades:', err);
                res.status(500).json({ error: 'Internal server error' });
            }
        },

        // Get the status of a specific order from the database
        async getOrderStatus(req, res) {
            const { orderId } = req.params;

            try {
                const query = 'SELECT * FROM orders WHERE order_id = $1';
                const { rows } = await db.query(query, [orderId]);

                if (rows.length === 0) {
                    return res.status(404).json({ error: 'Order not found' });
                }

                res.status(200).json(rows[0]);
            } catch (err) {
                console.error(`Error fetching order ${orderId}:`, err);
                res.status(500).json({ error: 'Internal server error' });
            }
        }
    };
};

export default createDataController;

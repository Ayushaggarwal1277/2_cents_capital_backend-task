import db from './db.js';

// Logs an incoming command to the event_log (our WAL)
async function logEvent(eventType, payload) {
    const query = 'INSERT INTO event_log(event_type, payload) VALUES($1, $2) RETURNING event_id';
    const values = [eventType, payload];
    const res = await db.query(query, values);
    return res.rows.event_id;
}

// Persists the outcomes of a match (updated orders, new trades) in a single transaction
async function persistOutcomes(updatedOrders, newTrades) {
    const client = await db.getClient();
    try {
        await client.query('BEGIN');

        // Use Promise.all to run queries concurrently within the transaction
        const orderPromises = updatedOrders.map(order => {
            const query = `
                INSERT INTO orders (order_id, client_id, instrument, side, type, price, quantity, filled_quantity, status, created_at, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, to_timestamp($10/1000.0), to_timestamp($11/1000.0))
                ON CONFLICT (order_id) DO UPDATE SET
                    filled_quantity = EXCLUDED.filled_quantity,
                    status = EXCLUDED.status,
                    updated_at = EXCLUDED.updated_at;
            `;
            const values = [order.orderId, order.clientId, order.instrument, order.side, order.type, order.price, order.quantity, order.filledQuantity, order.status, order.createdAt, order.updatedAt];
            return client.query(query, values);
        });

        const tradePromises = newTrades.map(trade => {
            const query = 'INSERT INTO trades (trade_id, buy_order_id, sell_order_id, price, quantity, timestamp) VALUES ($1, $2, $3, $4, $5, to_timestamp($6/1000.0))';
            const values = [trade.tradeId, trade.buyOrderId, trade.sellOrderId, trade.price, trade.quantity, trade.timestamp];
            return client.query(query, values);
        });

        await Promise.all([...orderPromises,...tradePromises]);
        await client.query('COMMIT');
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

export default {
    logEvent,
    persistOutcomes,
};
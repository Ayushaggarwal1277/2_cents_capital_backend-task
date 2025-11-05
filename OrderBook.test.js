import Order from "./models/order.model.js";
import OrderBook from "./controllers/OrderBook.controller.js";
import Trade from "./models/trade.model.js";
/**
 * This test suite validates the core functionality of the in-memory matching engine.
 * Each test is isolated, ensuring that state from one test does not leak into another.
 * The 'beforeEach' block creates a fresh OrderBook instance before every test run.
 */
describe('OrderBook Matching Engine', () => {
    let orderBook;

    beforeEach(() => {
        orderBook = new OrderBook('BTC-USD');
    });

    // --- Test Basic Order Placement and Cancellation ---
    describe('Basic Order Management', () => {
        test('should add a new limit buy order to an empty book', () => {
            // Arrange
            const order = new Order('client-A', 'BTC-USD', 'buy', 'limit', 100, 10);

            // Act
            const { trades } = orderBook.addOrder(order);

            // Assert
            expect(trades).toHaveLength(0);
            const limitAtPrice = orderBook.bids[100];
            expect(limitAtPrice).toBeDefined();
            expect(limitAtPrice.head).toBe(order);
            expect(limitAtPrice.tail).toBe(order);
            expect(limitAtPrice.head.orderId).toBe(order.orderId);
            expect(orderBook.ordersById.get(order.orderId)).toBe(order);
        });

        test('should add a new limit sell order to an empty book', () => {
            // Arrange
            const order = new Order('client-A', 'BTC-USD', 'sell', 'limit', 101, 10);

            // Act
            const { trades } = orderBook.addOrder(order);

            // Assert
            expect(trades).toHaveLength(0);
            const limitAtPrice = orderBook.asks[101];
            expect(limitAtPrice).toBeDefined();
            expect(limitAtPrice.head).toBe(order);
            expect(limitAtPrice.tail).toBe(order);
            expect(orderBook.ordersById.get(order.orderId)).toBe(order);
        });

        test('should successfully cancel an open order', () => {
            // Arrange
            const order = new Order('client-A', 'BTC-USD', 'buy', 'limit', 99, 10);
            orderBook.addOrder(order);

            // Act
            const result = orderBook.cancelOrder(order.orderId);

            // Assert
            expect(result).toBeDefined();
            expect(result).not.toBeNull();
            expect(orderBook.bids[99]).toBeUndefined();
            expect(orderBook.ordersById.has(order.orderId)).toBe(false);
            expect(order.status).toBe('cancelled');
        });

        test('should return false when trying to cancel a non-existent order', () => {
            // Arrange: Book is empty

            // Act
            const result = orderBook.cancelOrder('non-existent-id');

            // Assert
            expect(result).toBeNull();
        });
    });

    // --- Test Matching Logic Scenarios ---
    describe('Order Matching Scenarios', () => {
        test('should execute a full match between a new buy order and one resting sell order', () => {
            // Arrange
            const sellOrder = new Order('client-A', 'BTC-USD', 'sell', 'limit', 100, 10);
            orderBook.addOrder(sellOrder);

            const buyOrder = new Order('client-B', 'BTC-USD', 'buy', 'limit', 100, 10);

            // Act
            const { trades } = orderBook.addOrder(buyOrder);

            // Assert
            expect(trades).toHaveLength(1);
            expect(trades[0].price).toBe(100);
            expect(trades[0].quantity).toBe(10);
            expect(buyOrder.status).toBe('filled');
            expect(sellOrder.status).toBe('filled');
            expect(orderBook.asks[100]).toBeUndefined(); // Price level should be removed
        });

        test('should handle a partial fill of a resting order', () => {
            // Arrange
            const sellOrder = new Order('client-A', 'BTC-USD', 'sell', 'limit', 100, 10);
            orderBook.addOrder(sellOrder);

            const buyOrder = new Order('client-B', 'BTC-USD', 'buy', 'market', null, 5);

            // Act
            const { trades } = orderBook.addOrder(buyOrder);

            // Assert
            expect(trades).toHaveLength(1);
            expect(trades[0].quantity).toBe(5);
            expect(buyOrder.status).toBe('filled');
            expect(sellOrder.status).toBe('partially_filled');
            expect(sellOrder.filledQuantity).toBe(5);
            expect(orderBook.asks[100]).toBeDefined(); // Order remains in book
            expect(orderBook.asks[100].head).toBe(sellOrder);
        });

        test('should handle a partial fill of an incoming order', () => {
            // Arrange
            const sellOrder = new Order('client-A', 'BTC-USD', 'sell', 'limit', 100, 5);
            orderBook.addOrder(sellOrder);

            const buyOrder = new Order('client-B', 'BTC-USD', 'buy', 'limit', 101, 10);

            // Act
            const { trades } = orderBook.addOrder(buyOrder);

            // Assert
            expect(trades).toHaveLength(1);
            expect(trades[0].quantity).toBe(5);
            expect(sellOrder.status).toBe('filled');
            expect(buyOrder.status).toBe('partially_filled');
            expect(buyOrder.filledQuantity).toBe(5);
            expect(orderBook.asks[100]).toBeUndefined(); // Resting order's level is cleared
            expect(orderBook.bids[101]).toBeDefined(); // Remainder of buy order is now in the book
            expect(orderBook.bids[101].head).toBe(buyOrder);
        });

        test('should execute a market order across multiple price levels ("walking the book")', () => {
            // Arrange
            const sellOrder1 = new Order('client-A', 'BTC-USD', 'sell', 'limit', 100, 5);
            const sellOrder2 = new Order('client-B', 'BTC-USD', 'sell', 'limit', 101, 5);
            orderBook.addOrder(sellOrder1);
            orderBook.addOrder(sellOrder2);

            const buyOrder = new Order('client-C', 'BTC-USD', 'buy', 'market', null, 8);

            // Act
            const { trades } = orderBook.addOrder(buyOrder);

            // Assert
            expect(trades).toHaveLength(2);
            expect(trades[0].price).toBe(100);
            expect(trades[0].quantity).toBe(5);
            expect(trades[1].price).toBe(101);
            expect(trades[1].quantity).toBe(3);

            expect(buyOrder.status).toBe('filled');
            expect(sellOrder1.status).toBe('filled');
            expect(sellOrder2.status).toBe('partially_filled');
            expect(sellOrder2.filledQuantity).toBe(3);
            expect(orderBook.asks[100]).toBeUndefined();
            expect(orderBook.asks[101]).toBeDefined();
            expect(orderBook.asks[101].head).toBe(sellOrder2);
        });
    });

    // --- Test Price-Time Priority Algorithm ---
    describe('Price-Time Priority Rules', () => {
        test('should respect Price priority (match lowest ask first)', () => {
            // Arrange
            const sellOrderCheap = new Order('client-A', 'BTC-USD', 'sell', 'limit', 100, 5);
            const sellOrderExpensive = new Order('client-B', 'BTC-USD', 'sell', 'limit', 101, 5);
            orderBook.addOrder(sellOrderExpensive); // Add more expensive order first
            orderBook.addOrder(sellOrderCheap);   // Add cheaper order second

            const buyOrder = new Order('client-C', 'BTC-USD', 'buy', 'market', null, 3);

            // Act
            const { trades } = orderBook.addOrder(buyOrder);

            // Assert
            expect(trades).toHaveLength(1);
            expect(trades[0].price).toBe(100); // Matched against the cheaper sell order
            expect(trades[0].sellOrderId).toBe(sellOrderCheap.orderId);
        });

        test('should respect Time priority (FIFO)', () => {
            // Arrange
            const sellOrderFirst = new Order('client-A', 'BTC-USD', 'sell', 'limit', 100, 5, 'order-1');
            const sellOrderSecond = new Order('client-B', 'BTC-USD', 'sell', 'limit', 100, 5, 'order-2');
            orderBook.addOrder(sellOrderFirst);  // Arrives first
            orderBook.addOrder(sellOrderSecond); // Arrives second

            const buyOrder = new Order('client-C', 'BTC-USD', 'buy', 'market', null, 3);

            // Act
            const { trades } = orderBook.addOrder(buyOrder);

            // Assert
            expect(trades).toHaveLength(1);
            expect(trades[0].sellOrderId).toBe('order-1'); // Matched against the first order in the queue
            expect(sellOrderFirst.status).toBe('partially_filled');
            expect(sellOrderSecond.status).toBe('open');
        });
    });

    // --- Test Edge Cases ---
    describe('Edge Cases', () => {
        test('should not execute a market order if the book is empty', () => {
            // Arrange
            const marketOrder = new Order('client-A', 'BTC-USD', 'buy', 'market', null, 10);

            // Act
            const { trades } = orderBook.addOrder(marketOrder);

            // Assert
            expect(trades).toHaveLength(0);
            expect(marketOrder.status).toBe('open'); // Remains open, though it will never fill
        });

        test('should not execute a limit order if its price does not cross the spread', () => {
            // Arrange
            const sellOrder = new Order('client-A', 'BTC-USD', 'sell', 'limit', 100, 10);
            orderBook.addOrder(sellOrder);

            const buyOrder = new Order('client-B', 'BTC-USD', 'buy', 'limit', 99, 5);

            // Act
            const { trades } = orderBook.addOrder(buyOrder);

            // Assert
            expect(trades).toHaveLength(0);
            expect(orderBook.bids[99]).toBeDefined();
            expect(orderBook.bids[99].head).toBe(buyOrder);
            expect(orderBook.asks[100]).toBeDefined();
            expect(orderBook.asks[100].head).toBe(sellOrder);
        });
    });
});
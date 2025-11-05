import Limit from '../models/limit.model.js';
import Trade from '../models/trade.model.js';
import Order from '../models/order.model.js';


class OrderBook {
    constructor(instrument) {
        this.instrument = instrument;
        
        // Hash map for O(1) price level lookup
        this.bids = {};
        this.asks = {};

        // Pointers to the best bid and ask price levels (heads of the linked lists)
        this.bestBid = null;
        this.bestAsk = null;

        // Hash map for O(1) order lookup by ID
        this.ordersById = new Map();
    }

    addOrder(order) {
        const trades = [];
        const affectedOrders = new Set();
        affectedOrders.add(order);

        let matchResult;
        if (order.side === 'buy') {
            matchResult = this.matchBuyOrder(order);
        } else {
            matchResult = this.matchSellOrder(order);
        }

        // matchResult may be either an array of trades (legacy) or an object { trades, affectedOrders }
        if (Array.isArray(matchResult)) {
            trades.push(...matchResult);
        } else if (matchResult && Array.isArray(matchResult.trades)) {
            trades.push(...matchResult.trades);
        }

        if (matchResult && matchResult.affectedOrders) {
            matchResult.affectedOrders.forEach(o => affectedOrders.add(o));
        }

        if (order.quantity > order.filledQuantity && order.type === 'limit') {
            this.addLimitOrder(order);
        }
        
        if (order.status!== 'filled') {
            this.ordersById.set(order.orderId, order);
        }

        return { trades, affectedOrders: Array.from(affectedOrders) };
    }

    matchBuyOrder(buyOrder) {
        const trades = [];
        const affectedOrders = new Set();

        while (buyOrder.quantity > buyOrder.filledQuantity && this.bestAsk) {
            const bestAskLimit = this.bestAsk;
            
            if (buyOrder.type === 'limit' && buyOrder.price < bestAskLimit.price) {
                break;
            }

            let currentOrderNode = bestAskLimit.head;
            while (currentOrderNode) {
                const sellOrder = currentOrderNode;
                affectedOrders.add(sellOrder);

                const tradeQuantity = Math.min(buyOrder.quantity - buyOrder.filledQuantity, sellOrder.quantity - sellOrder.filledQuantity);

                if (tradeQuantity > 0) {
                    trades.push(new Trade(buyOrder.orderId, sellOrder.orderId, sellOrder.price, tradeQuantity));

                    buyOrder.filledQuantity += tradeQuantity;
                    sellOrder.filledQuantity += tradeQuantity;
                    buyOrder.updatedAt = Date.now();
                    sellOrder.updatedAt = Date.now();

                    buyOrder.status = buyOrder.quantity === buyOrder.filledQuantity? 'filled' : 'partially_filled';
                    sellOrder.status = sellOrder.quantity === sellOrder.filledQuantity? 'filled' : 'partially_filled';

                    if (sellOrder.status === 'filled') {
                        this.removeOrderFromLimit(sellOrder, bestAskLimit);
                        this.ordersById.delete(sellOrder.orderId);
                    }
                }
                
                if (buyOrder.status === 'filled') {
                    break;
                }
                currentOrderNode = currentOrderNode.next;
            }

            if (buyOrder.status === 'filled') break;
        }
        return { trades, affectedOrders: Array.from(affectedOrders) };
    }

    matchSellOrder(sellOrder) {
        const trades = [];
        const affectedOrders = new Set();

        while (sellOrder.quantity > sellOrder.filledQuantity && this.bestBid) {
            const bestBidLimit = this.bestBid;

            if (sellOrder.type === 'limit' && sellOrder.price > bestBidLimit.price) {
                break;
            }

            let currentOrderNode = bestBidLimit.head;
            while (currentOrderNode) {
                const buyOrder = currentOrderNode;
                affectedOrders.add(buyOrder);

                const tradeQuantity = Math.min(sellOrder.quantity - sellOrder.filledQuantity, buyOrder.quantity - buyOrder.filledQuantity);

                if (tradeQuantity > 0) {
                    trades.push(new Trade(buyOrder.orderId, sellOrder.orderId, buyOrder.price, tradeQuantity));

                    sellOrder.filledQuantity += tradeQuantity;
                    buyOrder.filledQuantity += tradeQuantity;
                    sellOrder.updatedAt = Date.now();
                    buyOrder.updatedAt = Date.now();

                    sellOrder.status = sellOrder.quantity === sellOrder.filledQuantity? 'filled' : 'partially_filled';
                    buyOrder.status = buyOrder.quantity === buyOrder.filledQuantity? 'filled' : 'partially_filled';

                    if (buyOrder.status === 'filled') {
                        this.removeOrderFromLimit(buyOrder, bestBidLimit);
                        this.ordersById.delete(buyOrder.orderId);
                    }
                }

                if (sellOrder.status === 'filled') {
                    break;
                }
                currentOrderNode = currentOrderNode.next;
            }

            if (sellOrder.status === 'filled') break;
        }
        return { trades, affectedOrders: Array.from(affectedOrders) };
    }

    addLimitOrder(order) {
        const isBid = order.side === 'buy';
        const side = isBid? this.bids : this.asks;
        let limit = side[order.price];

        if (!limit) {
            limit = new Limit(order.price);
            side[order.price] = limit;
            this.insertLimitIntoSortedList(limit, isBid);
        }

        // Add order to the end of the limit's order queue
        if (!limit.head) {
            limit.head = order;
            limit.tail = order;
        } else {
            limit.tail.next = order;
            order.prev = limit.tail;
            limit.tail = order;
        }
    }

    insertLimitIntoSortedList(limit, isBid) {
        if (isBid) {
            let current = this.bestBid;
            if (!current || limit.price > current.price) {
                limit.next = current;
                if (current) current.prev = limit;
                this.bestBid = limit;
                return;
            }
            while (current.next && current.next.price > limit.price) {
                current = current.next;
            }
            limit.next = current.next;
            limit.prev = current;
            if (current.next) current.next.prev = limit;
            current.next = limit;
        } else { // Ask
            let current = this.bestAsk;
            if (!current || limit.price < current.price) {
                limit.next = current;
                if (current) current.prev = limit;
                this.bestAsk = limit;
                return;
            }
            while (current.next && current.next.price < limit.price) {
                current = current.next;
            }
            limit.next = current.next;
            limit.prev = current;
            if (current.next) current.next.prev = limit;
            current.next = limit;
        }
    }

    removeOrderFromLimit(order, limit) {
        if (order.prev) order.prev.next = order.next;
        if (order.next) order.next.prev = order.prev;
        if (limit.head === order) limit.head = order.next;
        if (limit.tail === order) limit.tail = order.prev;

        // If the limit is now empty, remove it from the book
        if (!limit.head) {
            const isBid = order.side === 'buy';
            const side = isBid? this.bids : this.asks;
            delete side[limit.price];
            this.removeLimitFromSortedList(limit, isBid);
        }
    }

    removeLimitFromSortedList(limit, isBid) {
        if (limit.prev) limit.prev.next = limit.next;
        if (limit.next) limit.next.prev = limit.prev;

        if (isBid && this.bestBid === limit) {
            this.bestBid = limit.next;
        } else if (!isBid && this.bestAsk === limit) {
            this.bestAsk = limit.next;
        }
    }

    cancelOrder(orderId) {
        const order = this.ordersById.get(orderId);
        if (!order || order.status === 'filled' || order.status === 'cancelled') {
            return null; // Return null if order can't be cancelled
        }

        const side = order.side === 'buy'? this.bids : this.asks;
        const limit = side[order.price];
        
        if (limit) {
            this.removeOrderFromLimit(order, limit);
        }
        
        order.status = 'cancelled';
        order.updatedAt = Date.now();
        this.ordersById.delete(orderId);
        return order; // Return the modified order object
    }

    getSnapshot(levels) {
        const bids = [];
        const asks = [];

        // Get Bids (top N highest prices)
        let currentBidLevel = this.bestBid;
        for (let i = 0; i < levels && currentBidLevel; i++) {
            // Iterate through the orders at this price level to sum the volume
            let totalSize = 0;
            let currentOrder = currentBidLevel.head;
            while (currentOrder) {
                totalSize += (currentOrder.quantity - currentOrder.filledQuantity);
                currentOrder = currentOrder.next;
            }

            if (totalSize > 0) {
                bids.push({ price: currentBidLevel.price, size: totalSize });
            }
            
            currentBidLevel = currentBidLevel.next;
        }

        // Get Asks (top N lowest prices)
        let currentAskLevel = this.bestAsk;
        for (let i = 0; i < levels && currentAskLevel; i++) {
            // Iterate through the orders at this price level to sum the volume
            let totalSize = 0;
            let currentOrder = currentAskLevel.head;
            while (currentOrder) {
                totalSize += (currentOrder.quantity - currentOrder.filledQuantity);
                currentOrder = currentOrder.next;
            }
            
            if (totalSize > 0) {
                asks.push({ price: currentAskLevel.price, size: totalSize });
            }

            currentAskLevel = currentAskLevel.next;
        }

        return { bids, asks };
    }
}
export default OrderBook;
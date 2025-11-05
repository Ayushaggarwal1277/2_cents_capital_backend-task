import crypto from 'crypto';

class Trade {
    constructor(buyOrderId, sellOrderId, price, quantity) {
        // Add validation to catch this error earlier and provide a clearer message
        if (!buyOrderId ||!sellOrderId) {
            throw new Error('FATAL: Trade must be created with a valid buyOrderId and sellOrderId');
        }

        this.tradeId = crypto.randomUUID();
        this.buyOrderId = buyOrderId;
        this.sellOrderId = sellOrderId;
        this.price = price;
        this.quantity = quantity;
        this.timestamp = Date.now();
    }
}

export default Trade;
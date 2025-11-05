import crypto from 'crypto';

class Order {
    constructor(clientId, instrument, side, type, price, quantity, orderId = null) {
        this.orderId = orderId || crypto.randomUUID();
        this.clientId = clientId;
        this.instrument = instrument;
        this.side = side;
        this.type = type;
        this.price = price;
        this.quantity = quantity;
        this.filledQuantity = 0;
        this.status = 'open';
        this.createdAt = Date.now();
        this.updatedAt = Date.now();

        // Pointers for the order queue linked list
        this.next = null;
        this.prev = null;
    }
}

export default Order;




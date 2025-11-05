class Limit {
    constructor(price) {
        this.price = price;
        this.totalVolume = 0;

        // Pointers to the head and tail of the order queue (a doubly linked list of Orders)
        this.head = null;
        this.tail = null;

        // Pointers for the price level linked list
        this.next = null;
        this.prev = null;
    }
}

export default Limit;
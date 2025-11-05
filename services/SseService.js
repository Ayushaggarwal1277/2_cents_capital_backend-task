import { EventEmitter } from 'events';

class SseService extends EventEmitter {
    constructor() {
        super();
        this.clients = [];
    }

    // Endpoint handler for new client connections
    init(req, res) {
        console.log('SSE client connected');

        // Set headers for Server-Sent Events
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders(); // Flush headers immediately

        // Add client to active connections
        this.clients.push(res);

        // Send a welcome event
        this.send(res, 'welcome', { message: 'SSE connection established' });

        // Remove client when connection closes
        req.on('close', () => {
            console.log('SSE client disconnected');
            this.clients = this.clients.filter(client => client !== res);
        });
    }

    // Send an event to a specific client
    send(client, event, data) {
        client.write(`event: ${event}\n`);
        client.write(`data: ${JSON.stringify(data)}\n\n`);
    }

    // Send an event to all clients
    broadcast(event, data) {
        console.log(`Broadcasting event: ${event}`);
        for (const client of this.clients) {
            this.send(client, event, data);
        }
    }
}

// Export a singleton instance
export default new SseService();

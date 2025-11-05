import { validationResult } from "express-validator";
import Order from "../models/order.model.js";

const createOrderController = (orderQueue,redisClient) =>{

    return {

        async createOrder(req, res,next) {
        try {
            const errors = validationResult(req);
            if (!errors.isEmpty()) {
                await redisClient.del(res.locals.idempotencyKey);
                return res.status(400).json({ errors: errors.array() });
            }
    
            // --- FIX IS HERE ---
            // We now extract 'orderId' from the request body (camelCase)
            const { clientId, instrument, side, type, price, quantity, orderId } = req.body;
            
            // And we pass it to the constructor.
            // If orderId is not provided, we pass 'null' to trigger the constructor's default UUID generation.
            const order = new Order(clientId, instrument, side, type, price, quantity, orderId || null);
            // --- END FIX ---
    
            orderQueue.push(order);
    
            const responsePayload = {
                message: 'Order accepted for processing',
                orderId: order.orderId,
                status: order.status
            };
    
            await redisClient.set(res.locals.idempotencyKey, JSON.stringify(responsePayload), 'EX', 86400);
    
            res.status(202).json(responsePayload);
        } catch (error) {
            next(error);
        }
    },

        cancelOrder(req,res){
            const {orderId} = req.params;
            const cancelCommand = {type:'cancel',orderId};
            orderQueue.push(cancelCommand); // Push cancel command to the queue

            return res.status(202).json({message:`Cancel request for order ${orderId} received`});
        }

    }

};

export default createOrderController;




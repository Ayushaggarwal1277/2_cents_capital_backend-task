# --- Stage 1: Build ---
# Use an official Node.js image as the base
FROM node:18-alpine AS builder

# Set the working directory in the container
WORKDIR /app

# Copy package.json and package-lock.json
COPY package*.json ./

# Install production dependencies
RUN npm install --only=production

# Copy the rest of your application code
COPY . .

# --- Stage 2: Production ---
# Use a slim, secure base image
FROM node:18-alpine

WORKDIR /app

# Copy the installed dependencies and application code from the builder stage
COPY --from=builder /app .

# Expose the port the app runs on
EXPOSE 3000

# Set the node environment to production
ENV NODE_ENV=production

# The command to run the application
CMD ["node", "server.js"]
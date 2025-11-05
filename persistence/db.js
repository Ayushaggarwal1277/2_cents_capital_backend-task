import { Pool } from 'pg';

const pool = new Pool({
    user: 'user',
    host: process.env.POSTGRES_HOST || 'localhost', // Use env var
    database: 'trading_engine',
    password: 'password',
    port: 5432,
});

export default {
    query: (text, params) => pool.query(text, params),
    getClient: () => pool.connect(),
};
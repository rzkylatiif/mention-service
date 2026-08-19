import pg from 'pg';
import { config } from './config';

// A single shared pool for the whole process.
export const pool = new pg.Pool({ connectionString: config.databaseUrl });

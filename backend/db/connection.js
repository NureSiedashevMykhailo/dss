const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'lb2_library_db',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '',
});

// Additional connection to lb1_library_db for functions and procedures
const poolLb1 = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: 'lb1_library_db',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '',
});

// Test connections
pool.on('connect', () => {
  console.log('Connected to PostgreSQL database: lb2_library_db');
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client (lb2_library_db)', err);
  process.exit(-1);
});

poolLb1.on('connect', () => {
  console.log('Connected to PostgreSQL database: lb1_library_db');
});

poolLb1.on('error', (err) => {
  console.error('Unexpected error on idle client (lb1_library_db)', err);
  // Don't exit, just log - lb1 is optional
});

module.exports = pool;
module.exports.poolLb1 = poolLb1;


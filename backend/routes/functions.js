const express = require('express');
const router = express.Router();
const pool = require('../db/connection');
const poolLb1 = require('../db/connection').poolLb1;

// Execute scalar function - try both databases
// Example: GET /api/functions/scalar?name=count_books_published_before&params=[1950]
router.get('/scalar', async (req, res, next) => {
  try {
    const functionName = req.query.name;
    const params = req.query.params ? JSON.parse(req.query.params) : [];
    
    if (!functionName) {
      return res.status(400).json({ error: 'Function name is required' });
    }
    
    // Build query with parameters
    const placeholders = params.map((_, i) => `$${i + 1}`).join(', ');
    const query = `SELECT ${functionName}(${placeholders}) as result;`;
    
    // Try to execute in lb1_library_db first (where most functions are)
    let result;
    let executedIn = 'lb1_library_db';
    
    try {
      result = await poolLb1.query(query, params);
    } catch (errorLb1) {
      // If function doesn't exist in lb1, try lb2
      try {
        result = await pool.query(query, params);
        executedIn = 'lb2_library_db';
      } catch (errorLb2) {
        // Check if it's a trigger function error
        if (errorLb1.message && errorLb1.message.includes('trigger')) {
          return res.status(400).json({
            error: 'Trigger function error',
            message: 'This function can only be called as a trigger. Please select a different function.'
          });
        }
        // Return the first error
        throw errorLb1;
      }
    }
    
    res.json({ 
      function: functionName,
      parameters: params,
      result: result.rows[0].result,
      executed_in: executedIn
    });
  } catch (error) {
    // Handle specific PostgreSQL error for trigger functions
    if (error.message && error.message.includes('trigger')) {
      return res.status(400).json({
        error: 'Trigger function error',
        message: 'This function can only be called as a trigger. Please select a different function.'
      });
    }
    next(error);
  }
});

// Execute table function - try both databases
// Example: GET /api/functions/table?name=get_longest_loans_by_author&params=["Doe"]
router.get('/table', async (req, res, next) => {
  try {
    const functionName = req.query.name;
    const params = req.query.params ? JSON.parse(req.query.params) : [];
    
    if (!functionName) {
      return res.status(400).json({ error: 'Function name is required' });
    }
    
    // Build query with parameters
    const placeholders = params.map((_, i) => `$${i + 1}`).join(', ');
    const query = `SELECT * FROM ${functionName}(${placeholders});`;
    
    // Try to execute in lb1_library_db first (where most functions are)
    let result;
    let executedIn = 'lb1_library_db';
    
    try {
      result = await poolLb1.query(query, params);
    } catch (errorLb1) {
      // If function doesn't exist in lb1, try lb2
      try {
        result = await pool.query(query, params);
        executedIn = 'lb2_library_db';
      } catch (errorLb2) {
        // Check if it's a trigger function error
        if (errorLb1.message && errorLb1.message.includes('trigger')) {
          return res.status(400).json({
            error: 'Trigger function error',
            message: 'This function can only be called as a trigger. Please select a different function.'
          });
        }
        // Return the first error
        throw errorLb1;
      }
    }
    
    res.json({ 
      function: functionName,
      parameters: params,
      data: result.rows,
      executed_in: executedIn
    });
  } catch (error) {
    // Handle specific PostgreSQL error for trigger functions
    if (error.message && error.message.includes('trigger')) {
      return res.status(400).json({
        error: 'Trigger function error',
        message: 'This function can only be called as a trigger. Please select a different function.'
      });
    }
    next(error);
  }
});

// Helper function to get functions from a database
async function getFunctionsFromDb(dbPool, dbName) {
  const query = `
    SELECT 
      p.proname as function_name,
      COALESCE(pg_get_function_arguments(p.oid), '') as arguments,
      CASE 
        WHEN p.prokind = 't' OR pg_get_function_result(p.oid) LIKE '%TABLE%' THEN 'table'
        WHEN p.prokind = 'f' THEN 'scalar'
        ELSE 'unknown'
      END as type,
      '${dbName}' as source_db
    FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname = 'public'
    AND p.prokind IN ('f', 't')
    AND (SELECT typname FROM pg_type WHERE oid = p.prorettype) != 'trigger'
    AND NOT EXISTS (
      SELECT 1 
      FROM pg_trigger t 
      WHERE t.tgfoid = p.oid
    )
    ORDER BY p.proname;
  `;
  
  try {
    const result = await dbPool.query(query);
    return result.rows;
  } catch (error) {
    console.error(`Error fetching functions from ${dbName}:`, error.message);
    return []; // Return empty array if connection fails
  }
}

// Get list of available functions (excluding trigger functions) from both databases
router.get('/list', async (req, res, next) => {
  try {
    // Get functions from lb2_library_db (main database)
    const functionsLb2 = await getFunctionsFromDb(pool, 'lb2_library_db');
    console.log('=== FUNCTIONS FROM lb2_library_db ===');
    console.log(JSON.stringify(functionsLb2, null, 2));
    
    // Get functions from lb1_library_db (additional database)
    let functionsLb1 = [];
    try {
      functionsLb1 = await getFunctionsFromDb(poolLb1, 'lb1_library_db');
      console.log('=== FUNCTIONS FROM lb1_library_db ===');
      console.log(JSON.stringify(functionsLb1, null, 2));
    } catch (error) {
      console.warn('Could not connect to lb1_library_db:', error.message);
      console.warn('Continuing with functions from lb2_library_db only');
    }
    
    // Combine results, removing duplicates (by function_name)
    const allFunctions = [...functionsLb2, ...functionsLb1];
    const uniqueFunctions = [];
    const seen = new Set();
    
    for (const func of allFunctions) {
      if (!seen.has(func.function_name)) {
        seen.add(func.function_name);
        uniqueFunctions.push(func);
      }
    }
    
    console.log('=== COMBINED FUNCTIONS (unique) ===');
    console.log(JSON.stringify(uniqueFunctions, null, 2));
    
    // Remove source_db from response (it was just for debugging)
    const response = uniqueFunctions.map(({ source_db, ...rest }) => rest);
    
    res.json(response);
  } catch (error) {
    console.error('Error fetching functions:', error);
    next(error);
  }
});

module.exports = router;


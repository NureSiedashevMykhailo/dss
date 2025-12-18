const express = require('express');
const router = express.Router();
const pool = require('../db/connection');
const poolLb1 = require('../db/connection').poolLb1;

// Execute stored procedure - try both databases
// Example: POST /api/procedures/add_new_author
// Body: { params: ["John", "Doe", 1990] }
router.post('/:name', async (req, res, next) => {
  try {
    const procedureName = req.params.name;
    let params = req.body.params || [];
    
    // Convert empty strings to null for optional parameters
    params = params.map(p => {
      if (p === '' || p === null || p === undefined) {
        return null;
      }
      return p;
    });
    
    // Build CALL and SELECT statements with smart type casting
    const placeholdersWithCasts = params.map((p, i) => {
      // If it's a number, cast to integer
      if (typeof p === 'number') return `$${i + 1}::integer`;
      
      // If it's a string that looks like a number, let Postgres handle it or cast to integer
      if (typeof p === 'string' && /^\d+$/.test(p)) {
        return `$${i + 1}::integer`;
      }
      
      // If it's a boolean
      if (typeof p === 'boolean' || p === 'true' || p === 'false') {
        return `$${i + 1}::boolean`;
      }
      
      // Default to text
      return `$${i + 1}::text`;
    }).join(', ');
    
    const callQuery = `CALL ${procedureName}(${placeholdersWithCasts});`;
    const selectQuery = `SELECT ${procedureName}(${placeholdersWithCasts});`;
    
    async function tryExecute(dbPool) {
      try {
        // Try as PROCEDURE first
        return await dbPool.query(callQuery, params);
      } catch (err) {
        // If it's not a procedure, try as a FUNCTION
        if (err.message.includes('is a function') || err.message.includes('does not exist')) {
          return await dbPool.query(selectQuery, params);
        }
        throw err;
      }
    }

    // Try to execute in lb1_library_db first
    let executedIn = 'lb1_library_db';
    try {
      await tryExecute(poolLb1);
    } catch (errorLb1) {
      const isNotFoundErr = errorLb1.message && (
        errorLb1.message.includes('не знайдена') || 
        errorLb1.message.includes('not found') ||
        errorLb1.message.includes('no found')
      );
      
      const isMethodNotExists = errorLb1.code === '42883' || errorLb1.message.includes('does not exist');

      if (isMethodNotExists || isNotFoundErr) {
        try {
          await tryExecute(pool);
          executedIn = 'lb2_library_db';
        } catch (errorLb2) {
          throw errorLb2;
        }
      } else {
        throw errorLb1;
      }
    }
    
    // Generate user-friendly success message based on procedure name
    let message = `Procedure ${procedureName} executed successfully`;
    if (procedureName.includes('add_new_author')) {
      message = `Автор "${params[0]} ${params[1]}" успішно додано!`;
    } else if (procedureName.includes('issue_book_loan')) {
      message = `Книга з ID ${params[0]} успішно видана читачу з ID ${params[1]}`;
    } else if (procedureName.includes('update_author_info')) {
      message = `Інформацію про автора з ID ${params[0]} оновлено`;
    }
    
    res.json({ 
      success: true,
      message: message,
      parameters: params,
      executed_in: executedIn
    });
  } catch (error) {
    // Handle custom exceptions from database
    if (error.code === 'P0001' || error.message.includes('RAISE')) {
      return res.status(400).json({
        error: 'Database Exception',
        message: error.message,
        code: error.code
      });
    }
    
    // Handle constraint violations
    if (error.code === '23505') { // unique_violation
      return res.status(400).json({
        error: 'Duplicate Entry',
        message: 'Запис з такими даними вже існує',
        details: error.message
      });
    }
    
    if (error.code === '23503') { // foreign_key_violation
      return res.status(400).json({
        error: 'Foreign Key Violation',
        message: 'Пов\'язаний запис не знайдено. Перевірте правильність ID.',
        details: error.message
      });
    }
    
    if (error.code === '23502') { // not_null_violation
      return res.status(400).json({
        error: 'Required Field Missing',
        message: 'Не всі обов\'язкові поля заповнені',
        details: error.message
      });
    }
    
    next(error);
  }
});

// Helper function to get procedures from a database
async function getProceduresFromDb(dbPool, dbName) {
  const query = `
    SELECT 
      p.proname as procedure_name,
      COALESCE(pg_get_function_arguments(p.oid), '') as arguments,
      '${dbName}' as source_db
    FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname = 'public'
    AND p.prokind = 'p'
    ORDER BY p.proname;
  `;
  
  try {
    const result = await dbPool.query(query);
    return result.rows;
  } catch (error) {
    console.error(`Error fetching procedures from ${dbName}:`, error.message);
    return []; // Return empty array if connection fails
  }
}

// Get list of available procedures from both databases
router.get('/list', async (req, res, next) => {
  try {
    // Get procedures from lb2_library_db (main database)
    const proceduresLb2 = await getProceduresFromDb(pool, 'lb2_library_db');
    console.log('=== PROCEDURES FROM lb2_library_db ===');
    console.log(JSON.stringify(proceduresLb2, null, 2));
    
    // Get procedures from lb1_library_db (additional database)
    let proceduresLb1 = [];
    try {
      proceduresLb1 = await getProceduresFromDb(poolLb1, 'lb1_library_db');
      console.log('=== PROCEDURES FROM lb1_library_db ===');
      console.log(JSON.stringify(proceduresLb1, null, 2));
    } catch (error) {
      console.warn('Could not connect to lb1_library_db:', error.message);
      console.warn('Continuing with procedures from lb2_library_db only');
    }
    
    // Combine results, removing duplicates (by procedure_name)
    const allProcedures = [...proceduresLb2, ...proceduresLb1];
    const uniqueProcedures = [];
    const seen = new Set();
    
    for (const proc of allProcedures) {
      if (!seen.has(proc.procedure_name)) {
        seen.add(proc.procedure_name);
        uniqueProcedures.push(proc);
      }
    }
    
    console.log('=== COMBINED PROCEDURES (unique) ===');
    console.log(JSON.stringify(uniqueProcedures, null, 2));
    
    // Remove source_db from response (it was just for debugging)
    const response = uniqueProcedures.map(({ source_db, ...rest }) => rest);
    
    res.json(response);
  } catch (error) {
    console.error('Error fetching procedures:', error);
    next(error);
  }
});

module.exports = router;


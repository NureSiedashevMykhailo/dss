const express = require('express');
const router = express.Router();
const pool = require('../db/connection');

// GET database structure information
router.get('/structure', async (req, res, next) => {
  try {
    // Get all tables
    const tablesQuery = `
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_type = 'BASE TABLE'
      ORDER BY table_name;
    `;
    const tablesResult = await pool.query(tablesQuery);
    
    // Get columns for each table
    const tablesWithColumns = await Promise.all(
      tablesResult.rows.map(async (table) => {
        const columnsQuery = `
          SELECT 
            column_name,
            data_type,
            is_nullable,
            column_default
          FROM information_schema.columns
          WHERE table_schema = 'public'
          AND table_name = $1
          ORDER BY ordinal_position;
        `;
        const columnsResult = await pool.query(columnsQuery, [table.table_name]);
        return {
          table_name: table.table_name,
          columns: columnsResult.rows
        };
      })
    );
    
    // Get procedures
    const proceduresQuery = `
      SELECT 
        p.proname as procedure_name,
        pg_get_function_arguments(p.oid) as arguments
      FROM pg_proc p
      JOIN pg_namespace n ON p.pronamespace = n.oid
      WHERE n.nspname = 'public'
      AND p.prokind = 'p'
      ORDER BY p.proname;
    `;
    const proceduresResult = await pool.query(proceduresQuery);
    
    // Get ALL functions first for debugging
    const allFunctionsQuery = `
      SELECT 
        p.proname as function_name,
        pg_get_function_arguments(p.oid) as arguments,
        (SELECT typname FROM pg_type WHERE oid = p.prorettype) as return_type,
        p.prokind,
        EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgfoid = p.oid) as is_trigger_used
      FROM pg_proc p
      JOIN pg_namespace n ON p.pronamespace = n.oid
      WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 't')
      ORDER BY p.proname;
    `;
    const allFunctionsResult = await pool.query(allFunctionsQuery);
    console.log('=== ALL FUNCTIONS IN DATABASE (including triggers) ===');
    console.log(JSON.stringify(allFunctionsResult.rows, null, 2));
    
    // Get functions (excluding trigger functions)
    const functionsQuery = `
      SELECT 
        p.proname as function_name,
        pg_get_function_arguments(p.oid) as arguments,
        (SELECT typname FROM pg_type WHERE oid = p.prorettype) as return_type,
        CASE 
          WHEN p.prokind = 'f' THEN 'scalar'
          WHEN p.prokind = 't' THEN 'table'
          ELSE 'unknown'
        END as type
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
    const functionsResult = await pool.query(functionsQuery);
    console.log('=== NON-TRIGGER FUNCTIONS ===');
    console.log(JSON.stringify(functionsResult.rows, null, 2));
    
    res.json({
      tables: tablesWithColumns,
      procedures: proceduresResult.rows,
      functions: functionsResult.rows
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;


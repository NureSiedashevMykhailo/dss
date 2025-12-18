const pool = require('./connection');

async function checkDatabaseStructure() {
  try {
    console.log('Checking database structure...\n');

    // Check tables
    const tablesQuery = `
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_type = 'BASE TABLE'
      ORDER BY table_name;
    `;
    const tablesResult = await pool.query(tablesQuery);
    console.log('Tables:');
    tablesResult.rows.forEach(row => {
      console.log(`  - ${row.table_name}`);
    });

    // Check procedures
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
    console.log('\nProcedures:');
    if (proceduresResult.rows.length > 0) {
      proceduresResult.rows.forEach(row => {
        console.log(`  - ${row.procedure_name}(${row.arguments || ''})`);
      });
    } else {
      console.log('  No procedures found');
    }

    // Check functions (scalar and table)
    const functionsQuery = `
      SELECT 
        p.proname as function_name,
        pg_get_function_arguments(p.oid) as arguments,
        CASE 
          WHEN p.prorettype = 'pg_catalog.void'::regtype THEN 'procedure'
          WHEN p.prokind = 'f' THEN 'function'
          WHEN p.prokind = 't' THEN 'table function'
          ELSE 'unknown'
        END as type
      FROM pg_proc p
      JOIN pg_namespace n ON p.pronamespace = n.oid
      WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 't')
      ORDER BY p.proname;
    `;
    const functionsResult = await pool.query(functionsQuery);
    console.log('\nFunctions:');
    if (functionsResult.rows.length > 0) {
      functionsResult.rows.forEach(row => {
        console.log(`  - ${row.function_name}(${row.arguments || ''}) [${row.type}]`);
      });
    } else {
      console.log('  No functions found');
    }

    // Check columns for main tables (assuming books table exists)
    const columnsQuery = `
      SELECT 
        table_name,
        column_name,
        data_type,
        is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position
      LIMIT 50;
    `;
    const columnsResult = await pool.query(columnsQuery);
    console.log('\nSample columns (first 50):');
    let currentTable = '';
    columnsResult.rows.forEach(row => {
      if (row.table_name !== currentTable) {
        currentTable = row.table_name;
        console.log(`  ${currentTable}:`);
      }
      console.log(`    - ${row.column_name} (${row.data_type})`);
    });

  } catch (error) {
    console.error('Error checking database structure:', error.message);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  checkDatabaseStructure();
}

module.exports = checkDatabaseStructure;


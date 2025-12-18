const pool = require('./connection');
const poolLb1 = require('./connection').poolLb1;

async function listTableFunctions() {
  console.log('=== Табличные функции в базе данных ===\n');
  
  // Check lb2_library_db
  try {
    const query = `
      SELECT 
        p.proname as function_name,
        pg_get_function_arguments(p.oid) as arguments,
        pg_get_function_result(p.oid) as return_type
      FROM pg_proc p
      JOIN pg_namespace n ON p.pronamespace = n.oid
      WHERE n.nspname = 'public'
      AND (p.prokind = 't' OR pg_get_function_result(p.oid) LIKE '%TABLE%')
      ORDER BY p.proname;
    `;
    
    const result = await pool.query(query);
    console.log('lb2_library_db:');
    if (result.rows.length > 0) {
      result.rows.forEach(f => {
        console.log(`  ✓ ${f.function_name}(${f.arguments || ''})`);
        console.log(`    Возвращает: ${f.return_type}`);
      });
    } else {
      console.log('  (нет табличных функций)');
    }
  } catch (error) {
    console.error('Ошибка при проверке lb2_library_db:', error.message);
  }
  
  // Check lb1_library_db
  try {
    const query = `
      SELECT 
        p.proname as function_name,
        pg_get_function_arguments(p.oid) as arguments,
        pg_get_function_result(p.oid) as return_type
      FROM pg_proc p
      JOIN pg_namespace n ON p.pronamespace = n.oid
      WHERE n.nspname = 'public'
      AND (p.prokind = 't' OR pg_get_function_result(p.oid) LIKE '%TABLE%')
      ORDER BY p.proname;
    `;
    
    const result = await poolLb1.query(query);
    console.log('\nlb1_library_db:');
    if (result.rows.length > 0) {
      result.rows.forEach(f => {
        console.log(`  ✓ ${f.function_name}(${f.arguments || ''})`);
        console.log(`    Возвращает: ${f.return_type}`);
      });
    } else {
      console.log('  (нет табличных функций)');
    }
  } catch (error) {
    console.error('Ошибка при проверке lb1_library_db:', error.message);
  }
  
  await pool.end();
  try {
    await poolLb1.end();
  } catch (error) {
    // Ignore
  }
}

listTableFunctions().catch(console.error);


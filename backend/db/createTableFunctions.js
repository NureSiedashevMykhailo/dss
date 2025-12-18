const pool = require('./connection');
const poolLb1 = require('./connection').poolLb1;

async function checkTableFunctions(dbPool, dbName) {
  const query = `
    SELECT 
      p.proname as function_name,
      pg_get_function_arguments(p.oid) as arguments
    FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname = 'public'
    AND (p.prokind = 't' OR pg_get_function_result(p.oid) LIKE '%TABLE%')
    ORDER BY p.proname;
  `;
  
  try {
    const result = await dbPool.query(query);
    return result.rows;
  } catch (error) {
    console.error(`Error checking table functions in ${dbName}:`, error.message);
    return [];
  }
}

async function createTableFunctions(dbPool, dbName) {
  console.log(`\nCreating table functions in ${dbName}...`);
  
  // First, let's check what tables exist
  const tablesQuery = `
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_type = 'BASE TABLE'
    ORDER BY table_name;
  `;
  
  let tables;
  try {
    const tablesResult = await dbPool.query(tablesQuery);
    tables = tablesResult.rows.map(r => r.table_name);
    console.log(`Found tables: ${tables.join(', ')}`);
  } catch (error) {
    console.error(`Error getting tables from ${dbName}:`, error.message);
    return;
  }
  
  // Find book table and author table
  const bookTable = tables.find(t => 
    t.toLowerCase().includes('book') || 
    t.toLowerCase().includes('книг') ||
    t.toLowerCase().includes('товар')
  );
  
  const authorTable = tables.find(t => 
    t.toLowerCase().includes('author') || 
    t.toLowerCase().includes('автор')
  );
  
  if (!bookTable) {
    console.log(`No book table found in ${dbName}, skipping table function creation`);
    return;
  }
  
  // Get columns from book table
  let bookColumns;
  try {
    const colsQuery = `
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_schema = 'public' 
      AND table_name = $1
      ORDER BY ordinal_position;
    `;
    const colsResult = await dbPool.query(colsQuery, [bookTable]);
    bookColumns = colsResult.rows;
    console.log(`Book table columns: ${bookColumns.map(c => c.column_name).join(', ')}`);
  } catch (error) {
    console.error(`Error getting columns:`, error.message);
    return;
  }
  
  // Find relevant columns
  const idCol = bookColumns.find(c => 
    c.column_name.toLowerCase() === 'id' || 
    c.column_name.toLowerCase().includes('book') && c.column_name.toLowerCase().includes('id')
  )?.column_name || bookColumns[0]?.column_name;
  
  const titleCol = bookColumns.find(c => 
    c.column_name.toLowerCase().includes('title') || 
    c.column_name.toLowerCase().includes('назва') ||
    c.column_name.toLowerCase().includes('name')
  )?.column_name || bookColumns.find(c => c.column_name !== idCol)?.column_name;
  
  const yearCol = bookColumns.find(c => 
    c.column_name.toLowerCase().includes('year') || 
    c.column_name.toLowerCase().includes('рік') ||
    c.column_name.toLowerCase().includes('date')
  )?.column_name;
  
  const authorIdCol = bookColumns.find(c => 
    c.column_name.toLowerCase().includes('author') && c.column_name.toLowerCase().includes('id')
  )?.column_name;
  
  console.log(`Using columns: id=${idCol}, title=${titleCol}, year=${yearCol}, author_id=${authorIdCol}`);
  
  // Create first table function: get books by author name (if author table exists)
  if (authorTable && authorIdCol) {
    try {
      // Get author table columns
      const authorColsQuery = `
        SELECT column_name 
        FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = $1;
      `;
      const authorColsResult = await dbPool.query(authorColsQuery, [authorTable]);
      const authorCols = authorColsResult.rows.map(r => r.column_name);
      const authorIdColInAuthor = authorCols.find(c => c.toLowerCase() === 'id') || authorCols[0];
      const authorNameCol = authorCols.find(c => 
        c.toLowerCase().includes('name') || 
        c.toLowerCase().includes('назва')
      ) || authorCols.find(c => c !== authorIdColInAuthor);
      
      const createFunction1 = `
        CREATE OR REPLACE FUNCTION get_books_by_author(search_author_name TEXT)
        RETURNS TABLE (
          book_id INTEGER,
          book_title TEXT,
          author_name TEXT,
          publication_year INTEGER
        ) AS $$
        BEGIN
          RETURN QUERY
          SELECT 
            b."${idCol}"::INTEGER as book_id,
            b."${titleCol}"::TEXT as book_title,
            a."${authorNameCol}"::TEXT as author_name,
            ${yearCol ? `b."${yearCol}"::INTEGER` : 'NULL::INTEGER'} as publication_year
          FROM "${bookTable}" b
          JOIN "${authorTable}" a ON b."${authorIdCol}" = a."${authorIdColInAuthor}"
          WHERE LOWER(a."${authorNameCol}") LIKE LOWER('%' || search_author_name || '%')
          ORDER BY b."${idCol}";
        END;
        $$ LANGUAGE plpgsql;
      `;
      
      await dbPool.query(createFunction1);
      console.log(`✓ Created table function: get_books_by_author`);
    } catch (error) {
      console.error(`Error creating get_books_by_author:`, error.message);
    }
  }
  
  // Create second table function: get books by year range (if year column exists)
  if (yearCol) {
    try {
      const createFunction2 = `
        CREATE OR REPLACE FUNCTION get_books_by_year_range(start_year INTEGER, end_year INTEGER)
        RETURNS TABLE (
          book_id INTEGER,
          book_title TEXT,
          publication_year INTEGER
        ) AS $$
        BEGIN
          RETURN QUERY
          SELECT 
            b."${idCol}"::INTEGER as book_id,
            b."${titleCol}"::TEXT as book_title,
            b."${yearCol}"::INTEGER as publication_year
          FROM "${bookTable}" b
          WHERE b."${yearCol}" BETWEEN start_year AND end_year
          ORDER BY b."${yearCol}", b."${idCol}";
        END;
        $$ LANGUAGE plpgsql;
      `;
      
      await dbPool.query(createFunction2);
      console.log(`✓ Created table function: get_books_by_year_range`);
    } catch (error) {
      console.error(`Error creating get_books_by_year_range:`, error.message);
    }
  } else {
    // Alternative: get books by title pattern
    try {
      const createFunction2 = `
        CREATE OR REPLACE FUNCTION get_books_by_title_pattern(pattern TEXT)
        RETURNS TABLE (
          book_id INTEGER,
          book_title TEXT
        ) AS $$
        BEGIN
          RETURN QUERY
          SELECT 
            b."${idCol}"::INTEGER as book_id,
            b."${titleCol}"::TEXT as book_title
          FROM "${bookTable}" b
          WHERE LOWER(b."${titleCol}") LIKE LOWER('%' || pattern || '%')
          ORDER BY b."${titleCol}";
        END;
        $$ LANGUAGE plpgsql;
      `;
      
      await dbPool.query(createFunction2);
      console.log(`✓ Created table function: get_books_by_title_pattern`);
    } catch (error) {
      console.error(`Error creating get_books_by_title_pattern:`, error.message);
    }
  }
}

async function main() {
  console.log('=== Checking for existing table functions ===\n');
  
  // Check in lb2_library_db
  console.log('Checking lb2_library_db...');
  const functionsLb2 = await checkTableFunctions(pool, 'lb2_library_db');
  if (functionsLb2.length > 0) {
    console.log('Existing table functions in lb2_library_db:');
    functionsLb2.forEach(f => {
      console.log(`  - ${f.function_name}(${f.arguments || ''})`);
    });
  } else {
    console.log('No table functions found in lb2_library_db');
  }
  
  // Check in lb1_library_db
  let functionsLb1 = [];
  try {
    console.log('\nChecking lb1_library_db...');
    functionsLb1 = await checkTableFunctions(poolLb1, 'lb1_library_db');
    if (functionsLb1.length > 0) {
      console.log('Existing table functions in lb1_library_db:');
      functionsLb1.forEach(f => {
        console.log(`  - ${f.function_name}(${f.arguments || ''})`);
      });
    } else {
      console.log('No table functions found in lb1_library_db');
    }
  } catch (error) {
    console.log(`Could not check lb1_library_db: ${error.message}`);
  }
  
  // If no table functions exist, create them
  if (functionsLb2.length === 0 && functionsLb1.length === 0) {
    console.log('\n=== No table functions found. Creating example table functions... ===');
    await createTableFunctions(pool, 'lb2_library_db');
    
    try {
      await createTableFunctions(poolLb1, 'lb1_library_db');
    } catch (error) {
      console.log(`Could not create functions in lb1_library_db: ${error.message}`);
    }
    
    console.log('\n=== Verification: Checking created functions ===');
    const newFunctionsLb2 = await checkTableFunctions(pool, 'lb2_library_db');
    if (newFunctionsLb2.length > 0) {
      console.log('\nTable functions in lb2_library_db:');
      newFunctionsLb2.forEach(f => {
        console.log(`  - ${f.function_name}(${f.arguments || ''})`);
      });
    }
  } else {
    console.log('\n✓ Table functions already exist. No need to create new ones.');
  }
  
  await pool.end();
  try {
    await poolLb1.end();
  } catch (error) {
    // Ignore
  }
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = { checkTableFunctions, createTableFunctions };


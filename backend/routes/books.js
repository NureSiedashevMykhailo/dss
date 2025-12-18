const express = require('express');
const router = express.Router();
const pool = require('../db/connection');
const poolLb1 = require('../db/connection').poolLb1;

// Helper function to find table by name pattern
async function findTable(pattern) {
  const query = `
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_type = 'BASE TABLE'
    AND LOWER(table_name) LIKE LOWER($1)
    ORDER BY table_name
    LIMIT 1;
  `;
  const result = await pool.query(query, [`%${pattern}%`]);
  return result.rows.length > 0 ? result.rows[0].table_name : null;
}

// Helper function to get table columns
async function getTableColumns(tableName) {
  const query = `
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = $1
    ORDER BY ordinal_position;
  `;
  const result = await pool.query(query, [tableName]);
  return result.rows;
}

// Helper function to find primary key column
async function findPrimaryKey(tableName) {
  const query = `
    SELECT a.attname
    FROM pg_index i
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
    WHERE i.indrelid = $1::regclass
    AND i.indisprimary;
  `;
  try {
    const result = await pool.query(query, [tableName]);
    return result.rows.length > 0 ? result.rows[0].attname : null;
  } catch (e) {
    // Try common ID column names
    const commonIds = ['id', 'book_id', 'товар_id', `${tableName}_id`];
    const columns = await getTableColumns(tableName);
    for (const idName of commonIds) {
      if (columns.some(col => col.column_name === idName)) {
        return idName;
      }
    }
    return columns.length > 0 ? columns[0].column_name : 'id';
  }
}

// GET all books with related information
router.get('/', async (req, res, next) => {
  try {
    // First, find the main table (books, товари, etc.)
    const mainTable = await findTable('book') || await findTable('товар') || await findTable('product');
    
    if (!mainTable) {
      // If no book-like table found, get all tables and return first one
      const allTablesQuery = `
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_type = 'BASE TABLE'
        ORDER BY table_name
        LIMIT 1;
      `;
      const allTablesResult = await pool.query(allTablesQuery);
      if (allTablesResult.rows.length === 0) {
        return res.status(404).json({ 
          error: 'No tables found in database',
          message: 'Please check database structure at /api/database/structure'
        });
      }
      const firstTable = allTablesResult.rows[0].table_name;
      
      // Get all data from first table
      const query = `SELECT * FROM "${firstTable}" ORDER BY 1 LIMIT 100;`;
      const result = await pool.query(query);
      return res.json({
        table: firstTable,
        data: result.rows,
        note: 'Using first available table. Check /api/database/structure for all tables.'
      });
    }
    
    // Get columns of main table
    const columns = await getTableColumns(mainTable);
    const idColumn = await findPrimaryKey(mainTable);
    
    // Find author table for JOIN
    const authorTable = await findTable('author') || await findTable('автор');
    
    // Build query - try with author join if exists
    let query = '';
    if (authorTable) {
      // Check if there's a foreign key to authors
      const fkQuery = `
        SELECT
          kcu.column_name, 
          ccu.column_name AS foreign_column_name 
        FROM information_schema.table_constraints AS tc 
        JOIN information_schema.key_column_usage AS kcu
          ON tc.constraint_name = kcu.constraint_name
        JOIN information_schema.constraint_column_usage AS ccu
          ON ccu.constraint_name = tc.constraint_name
        WHERE tc.constraint_type = 'FOREIGN KEY' 
        AND tc.table_name = $1
        AND ccu.table_name = $2;
      `;
      const fkResult = await pool.query(fkQuery, [mainTable, authorTable]);
      
      if (fkResult.rows.length > 0) {
        const fkColumn = fkResult.rows[0].column_name;
        const authorIdColumn = fkResult.rows[0].foreign_column_name;
        
        // Get author name column
        const authorCols = await getTableColumns(authorTable);
        const authorNameCol = authorCols.find(col => 
          col.column_name.includes('name') || 
          col.column_name.includes('назва') ||
          col.column_name.toLowerCase().includes('author')
        ) || authorCols.find(col => col.column_name !== authorIdColumn);
        
        if (authorNameCol) {
          query = `
            SELECT 
              "${mainTable}".*,
              "${authorTable}"."${authorNameCol.column_name}" AS author_name
            FROM "${mainTable}"
            LEFT JOIN "${authorTable}" ON "${mainTable}"."${fkColumn}" = "${authorTable}"."${authorIdColumn}"
            ORDER BY "${mainTable}"."${idColumn}";
          `;
        } else {
          query = `SELECT * FROM "${mainTable}" ORDER BY "${idColumn}";`;
        }
      } else {
        // Try common column names
        const commonAuthorIdCols = ['author_id', 'authorId', 'автор_id'];
        const authorCols = await getTableColumns(authorTable);
        const authorIdCol = authorCols.find(col => 
          col.column_name.includes('id') && 
          (col.column_name.includes('author') || col.column_name.includes('автор'))
        ) || (authorCols.find(col => col.column_name === 'id') ? 'id' : null);
        const authorNameCol = authorCols.find(col => 
          col.column_name.includes('name') || 
          col.column_name.includes('назва')
        );
        
        const mainAuthorIdCol = columns.find(col => 
          commonAuthorIdCols.includes(col.column_name) ||
          (col.column_name.includes('author') && col.column_name.includes('id'))
        );
        
        if (mainAuthorIdCol && authorIdCol && authorNameCol) {
          query = `
            SELECT 
              "${mainTable}".*,
              "${authorTable}"."${authorNameCol.column_name}" AS author_name
            FROM "${mainTable}"
            LEFT JOIN "${authorTable}" ON "${mainTable}"."${mainAuthorIdCol.column_name}" = "${authorTable}"."${authorIdCol.column_name}"
            ORDER BY "${mainTable}"."${idColumn}";
          `;
        } else {
          query = `SELECT * FROM "${mainTable}" ORDER BY "${idColumn}";`;
        }
      }
    } else {
      query = `SELECT * FROM "${mainTable}" ORDER BY "${idColumn}";`;
    }
    
    const result = await pool.query(query);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// GET book by ID with all related information (including loans/issues)
router.get('/:id', async (req, res, next) => {
  try {
    const itemId = parseInt(req.params.id);
    
    // Find main table
    const mainTable = await findTable('book') || await findTable('товар') || await findTable('product');
    if (!mainTable) {
      return res.status(404).json({ error: 'Main table not found' });
    }
    
    const idColumn = await findPrimaryKey(mainTable);
    
    // Find author table for JOIN
    const authorTable = await findTable('author') || await findTable('автор');
    
    // Build query with author join if exists
    let bookQuery = '';
    if (authorTable) {
      const columns = await getTableColumns(mainTable);
      const authorCols = await getTableColumns(authorTable);
      
      const mainAuthorIdCol = columns.find(col => 
        col.column_name.includes('author') && col.column_name.includes('id')
      );
      const authorIdCol = authorCols.find(col => 
        col.column_name.includes('id') && 
        (col.column_name.includes('author') || col.column_name === 'id')
      ) || (authorCols.find(col => col.column_name === 'id') ? 'id' : null);
      const authorNameCol = authorCols.find(col => 
        col.column_name.includes('name') || 
        col.column_name.includes('назва')
      );
      
      if (mainAuthorIdCol && authorIdCol && authorNameCol) {
        bookQuery = `
          SELECT 
            "${mainTable}".*,
            "${authorTable}"."${authorNameCol.column_name}" AS author_name
          FROM "${mainTable}"
          LEFT JOIN "${authorTable}" ON "${mainTable}"."${mainAuthorIdCol.column_name}" = "${authorTable}"."${authorIdCol.column_name}"
          WHERE "${mainTable}"."${idColumn}" = $1;
        `;
      } else {
        bookQuery = `SELECT * FROM "${mainTable}" WHERE "${idColumn}" = $1;`;
      }
    } else {
      bookQuery = `SELECT * FROM "${mainTable}" WHERE "${idColumn}" = $1;`;
    }
    
    const bookResult = await pool.query(bookQuery, [itemId]);
    
    if (bookResult.rows.length === 0) {
      return res.status(404).json({ error: 'Item not found' });
    }
    
    // Try to find related loans/issues table
    const loanTable = await findTable('loan') || 
                      await findTable('issue') || 
                      await findTable('видача') ||
                      await findTable('видача');
    
    let loansResult = { rows: [] };
    
    if (loanTable) {
      // Find foreign key relationship
      const fkQuery = `
        SELECT
          kcu.column_name,
          ccu.table_name AS foreign_table_name,
          ccu.column_name AS foreign_column_name 
        FROM information_schema.table_constraints AS tc 
        JOIN information_schema.key_column_usage AS kcu
          ON tc.constraint_name = kcu.constraint_name
        JOIN information_schema.constraint_column_usage AS ccu
          ON ccu.constraint_name = tc.constraint_name
        WHERE tc.constraint_type = 'FOREIGN KEY' 
        AND tc.table_name = $1
        AND ccu.table_name = $2;
      `;
      const fkResult = await pool.query(fkQuery, [loanTable, mainTable]);
      
      if (fkResult.rows.length > 0) {
        const fkColumn = fkResult.rows[0].column_name;
        
        // Try to find reader table
        const readerTable = await findTable('reader') || await findTable('читач');
        let readerJoin = '';
        let readerSelect = '';
        
        if (readerTable) {
          const readerFkQuery = `
            SELECT kcu.column_name, ccu.column_name AS foreign_column_name
            FROM information_schema.table_constraints AS tc 
            JOIN information_schema.key_column_usage AS kcu
              ON tc.constraint_name = kcu.constraint_name
            JOIN information_schema.constraint_column_usage AS ccu
              ON ccu.constraint_name = tc.constraint_name
            WHERE tc.constraint_type = 'FOREIGN KEY' 
            AND tc.table_name = $1
            AND ccu.table_name = $2;
          `;
          const readerFkResult = await pool.query(readerFkQuery, [loanTable, readerTable]);
          
          if (readerFkResult.rows.length > 0) {
            const readerCols = await getTableColumns(readerTable);
            const nameCol = readerCols.find(col => 
              col.column_name.includes('name') || 
              col.column_name.includes('назва')
            );
            const phoneCol = readerCols.find(col => 
              col.column_name.includes('phone') || 
              col.column_name.includes('телефон')
            );
            
            readerJoin = `LEFT JOIN "${readerTable}" ON "${loanTable}"."${readerFkResult.rows[0].column_name}" = "${readerTable}"."${readerFkResult.rows[0].foreign_column_name}"`;
            readerSelect = nameCol ? `, "${readerTable}"."${nameCol.column_name}" AS reader_name` : '';
            readerSelect += phoneCol ? `, "${readerTable}"."${phoneCol.column_name}" AS reader_phone` : '';
          }
        }
        
        // Find primary key for loan table
        const loanIdColumn = await findPrimaryKey(loanTable);
        
        // Try to find date column for sorting
        const loanCols = await getTableColumns(loanTable);
        const dateCol = loanCols.find(col => 
          col.column_name.includes('date') || 
          col.column_name.includes('дата') ||
          col.data_type.includes('date')
        );
        const sortColumn = dateCol ? dateCol.column_name : loanIdColumn;
        
        const loansQuery = `
          SELECT "${loanTable}".*${readerSelect}
          FROM "${loanTable}"
          ${readerJoin}
          WHERE "${loanTable}"."${fkColumn}" = $1
          ORDER BY "${loanTable}"."${sortColumn}" DESC;
        `;
        
        // Try to get loans from both databases
        const loansFromLb2 = await pool.query(loansQuery, [itemId]);
        let loansFromLb1 = { rows: [] };
        
        try {
          // Try to get loans from lb1 as well
          loansFromLb1 = await poolLb1.query(loansQuery, [itemId]);
        } catch (error) {
          // If lb1 doesn't have the table or connection fails, just use lb2
          console.log('Could not fetch loans from lb1_library_db:', error.message);
        }
        
        // Combine loans from both databases, making IDs unique per database
        const allLoans = [
          ...loansFromLb2.rows.map(l => ({ ...l, source_db: 'lb2' })),
          ...loansFromLb1.rows.map(l => ({ ...l, source_db: 'lb1' }))
        ];
        
        // Use a composite key for uniqueness: database + loan_id
        const uniqueLoans = [];
        const seenKeys = new Set();
        
        for (const loan of allLoans) {
          const loanId = loan.loan_id || loan.id;
          const key = `${loan.source_db}_${loanId}`;
          
          if (loanId && !seenKeys.has(key)) {
            seenKeys.add(key);
            uniqueLoans.push(loan);
          } else if (!loanId) {
            uniqueLoans.push(loan);
          }
        }
        
        // Sort by date descending
        uniqueLoans.sort((a, b) => {
          const dateA = a.loan_date || a.date || null;
          const dateB = b.loan_date || b.date || null;
          
          if (!dateA && !dateB) return 0;
          if (!dateA) return 1;
          if (!dateB) return -1;
          
          const dateAObj = dateA instanceof Date ? dateA : new Date(dateA);
          const dateBObj = dateB instanceof Date ? dateB : new Date(dateB);
          
          return dateBObj.getTime() - dateAObj.getTime();
        });
        
        loansResult.rows = uniqueLoans;
      }
    }
    
    res.json({
      book: bookResult.rows[0],
      loans: loansResult.rows
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;


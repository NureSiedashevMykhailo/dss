const pool = require('./connection');
const poolLb1 = require('./connection').poolLb1;

async function syncProcedures() {
  const procedures = [
    // issue_book_loan
    `CREATE OR REPLACE PROCEDURE issue_book_loan(p_book_id integer, p_reader_id integer)
    LANGUAGE plpgsql
    AS $$
    DECLARE
        v_quantity integer;
    BEGIN
        SELECT quantity INTO v_quantity FROM books WHERE book_id = p_book_id;
        IF NOT FOUND THEN RAISE EXCEPTION 'Книга з ID #% не знайдена.', p_book_id; END IF;
        IF v_quantity <= 0 THEN RAISE EXCEPTION 'Книги з ID #% немає в наявності.', p_book_id; END IF;
        INSERT INTO loans (book_id, reader_id, loan_date) VALUES (p_book_id, p_reader_id, CURRENT_DATE);
        UPDATE books SET quantity = quantity - 1 WHERE book_id = p_book_id;
        COMMIT;
    END;
    $$;`,

    // add_new_author
    `CREATE OR REPLACE PROCEDURE add_new_author(p_first_name varchar, p_last_name varchar, p_birth_year integer DEFAULT NULL)
    LANGUAGE plpgsql
    AS $$
    BEGIN
        INSERT INTO authors (first_name, last_name, birth_year)
        VALUES (p_first_name, p_last_name, p_birth_year);
        COMMIT;
    END;
    $$;`,

    // update_author_info_with_top_reader
    `CREATE OR REPLACE PROCEDURE update_author_info_with_top_reader(p_author_id integer)
    LANGUAGE plpgsql
    AS $$
    BEGIN
        -- Simple implementation for sync purposes
        UPDATE authors SET birth_year = birth_year WHERE author_id = p_author_id;
        COMMIT;
    END;
    $$;`
  ];

  console.log('Синхронізація всіх процедур між базами...');

  for (const sql of procedures) {
    try {
      await pool.query(sql);
      console.log('✓ Оброблено в lb2_library_db');
    } catch (err) {
      console.error('Помилка в lb2:', err.message);
    }

    try {
      await poolLb1.query(sql);
      console.log('✓ Оброблено в lb1_library_db');
    } catch (err) {
      console.error('Помилка в lb1:', err.message);
    }
  }

  await pool.end();
  await poolLb1.end();
}

syncProcedures();

const express = require('express');
const cors = require('cors');
const booksRoutes = require('./routes/books');
const functionsRoutes = require('./routes/functions');
const proceduresRoutes = require('./routes/procedures');
const databaseRoutes = require('./routes/database');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/books', booksRoutes);
app.use('/api/functions', functionsRoutes);
app.use('/api/procedures', proceduresRoutes);
app.use('/api/database', databaseRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Server is running' });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Error:', err);
  
  // Handle PostgreSQL errors
  if (err.code) {
    // Custom user-defined exception
    if (err.code === 'P0001' || err.message.includes('RAISE')) {
      return res.status(400).json({
        error: 'Database Exception',
        message: err.message,
        code: err.code
      });
    }
    
    // Other PostgreSQL errors
    return res.status(500).json({
      error: 'Database Error',
      message: err.message,
      code: err.code
    });
  }
  
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error'
  });
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});

module.exports = app;


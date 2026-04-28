const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

// Импорт маршрутов
const authRoutes = require('./routes/auth');
const paintingsRoutes = require('./routes/paintings');
const articlesRoutes = require('./routes/articles');
const testsRoutes = require('./routes/tests');
const commentsRoutes = require('./routes/comments');
const reviewsRoutes = require('./routes/reviews');
const resultsRoutes = require('./routes/results');
const adminRoutes = require('./routes/admin');

const app = express();

// Middleware
app.use(cors({
  origin: 'http://localhost:3000',
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Статическая раздача загруженных файлов
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Маршруты
app.use('/api/auth', authRoutes);
app.use('/api/paintings', paintingsRoutes);
app.use('/api/articles', articlesRoutes);
app.use('/api/tests', testsRoutes);
app.use('/api/comments', commentsRoutes);
app.use('/api/reviews', reviewsRoutes);
app.use('/api/results', resultsRoutes);
app.use('/api/admin', adminRoutes);

// Обработка ошибок
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

const PORT = process.env.PORT || 5000;

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`Сервер запущен на порту ${PORT}`);
    console.log(`http://localhost:${PORT}`);
  });
}

module.exports = app;
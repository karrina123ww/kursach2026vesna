const router = require('express').Router();
const pool = require('../db');
const { authenticateToken } = require('../middleware/auth');

// Получение отзывов к тесту
router.get('/test/:testId', async (req, res) => {
  try {
    const reviews = await pool.query(
      `SELECT r.*, u.username 
       FROM reviews r 
       JOIN users u ON r.user_id = u.id 
       WHERE r.test_id = $1 
       ORDER BY r.published_at DESC`,
      [req.params.testId]
    );

    // Средний рейтинг
    const avgRating = await pool.query(
      'SELECT AVG(rating)::numeric(10,1) as avg_rating, COUNT(*) as count FROM reviews WHERE test_id = $1',
      [req.params.testId]
    );

    res.json({
      reviews: reviews.rows,
      avgRating: avgRating.rows[0].avg_rating || 0,
      totalReviews: parseInt(avgRating.rows[0].count) || 0,
    });
  } catch (err) {
    console.error('Ошибка получения отзывов:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Добавление отзыва (только после прохождения теста)
router.post('/test/:testId', authenticateToken, async (req, res) => {
  try {
    const { rating, content } = req.body;
    const testId = req.params.testId;
    const userId = req.user.id;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Оценка должна быть от 1 до 5' });
    }

    // Проверяем, проходил ли пользователь тест
    const testResult = await pool.query(
      'SELECT id FROM test_results WHERE user_id = $1 AND test_id = $2',
      [userId, testId]
    );

    if (testResult.rows.length === 0) {
      return res.status(403).json({ error: 'Вы должны пройти тест перед тем как оставить отзыв' });
    }

    // Проверяем, оставлял ли уже отзыв
    const existingReview = await pool.query(
      'SELECT id FROM reviews WHERE user_id = $1 AND test_id = $2',
      [userId, testId]
    );

    if (existingReview.rows.length > 0) {
      return res.status(400).json({ error: 'Вы уже оставили отзыв к этому тесту' });
    }

    const newReview = await pool.query(
      `INSERT INTO reviews (test_id, user_id, rating, content, published_at) 
       VALUES ($1, $2, $3, $4, NOW()) 
       RETURNING *`,
      [testId, userId, rating, content || '']
    );

    const reviewWithUser = await pool.query(
      `SELECT r.*, u.username 
       FROM reviews r 
       JOIN users u ON r.user_id = u.id 
       WHERE r.id = $1`,
      [newReview.rows[0].id]
    );

    res.status(201).json(reviewWithUser.rows[0]);
  } catch (err) {
    console.error('Ошибка добавления отзыва:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
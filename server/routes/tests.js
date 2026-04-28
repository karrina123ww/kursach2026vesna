const router = require('express').Router();
const pool = require('../db');
const { authenticateToken } = require('../middleware/auth');

// Получение всех тестов
router.get('/', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 6;
    const offset = (page - 1) * limit;

    const countResult = await pool.query(
      `SELECT COUNT(*) FROM tests t 
       JOIN articles a ON t.article_id = a.id 
       WHERE a.status = 'approved'`
    );
    const totalItems = parseInt(countResult.rows[0].count);
    const totalPages = Math.ceil(totalItems / limit);

    const tests = await pool.query(
      `SELECT t.*, a.title as article_title, a.image_path as article_image,
              u.username as creator_name
       FROM tests t 
       JOIN articles a ON t.article_id = a.id
       LEFT JOIN users u ON t.created_by = u.id
       WHERE a.status = 'approved'
       ORDER BY t.published_at DESC 
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({
      tests: tests.rows,
      currentPage: page,
      totalPages: totalPages,
      totalItems: totalItems,
      hasMore: page < totalPages,
    });
  } catch (err) {
    console.error('Ошибка получения тестов:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Получение одного теста по ID
router.get('/:id', async (req, res) => {
  try {
    const test = await pool.query(
      `SELECT t.*, a.title as article_title, a.content as article_content,
              u.username as creator_name
       FROM tests t 
       JOIN articles a ON t.article_id = a.id
       LEFT JOIN users u ON t.created_by = u.id
       WHERE t.id = $1`,
      [req.params.id]
    );

    if (test.rows.length === 0) {
      return res.status(404).json({ error: 'Тест не найден' });
    }

    res.json(test.rows[0]);
  } catch (err) {
    console.error('Ошибка получения теста:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Получение теста по ID статьи
router.get('/article/:articleId', async (req, res) => {
  try {
    const test = await pool.query(
      `SELECT t.* FROM tests t 
       JOIN articles a ON t.article_id = a.id 
       WHERE t.article_id = $1 AND a.status = 'approved'`,
      [req.params.articleId]
    );

    if (test.rows.length === 0) {
      return res.status(404).json({ error: 'Тест для этой статьи не найден' });
    }

    res.json(test.rows[0]);
  } catch (err) {
    console.error('Ошибка получения теста:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Отправка результатов теста (только для авторизованных)
router.post('/:id/submit', authenticateToken, async (req, res) => {
  try {
    const { score, maxScore } = req.body;
    const testId = req.params.id;
    const userId = req.user.id;

    // Проверяем существование теста
    const test = await pool.query('SELECT * FROM tests WHERE id = $1', [testId]);
    if (test.rows.length === 0) {
      return res.status(404).json({ error: 'Тест не найден' });
    }

    const percentage = maxScore > 0 ? (score / maxScore * 100).toFixed(2) : 0;

    const result = await pool.query(
      `INSERT INTO test_results (user_id, test_id, score, max_score, percentage, completed_at) 
       VALUES ($1, $2, $3, $4, $5, NOW()) 
       RETURNING *`,
      [userId, testId, score, maxScore, percentage]
    );

    res.status(201).json({
      message: 'Результат сохранён',
      result: result.rows[0],
    });
  } catch (err) {
    console.error('Ошибка сохранения результата:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
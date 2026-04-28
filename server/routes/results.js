const router = require('express').Router();
const pool = require('../db');
const { authenticateToken } = require('../middleware/auth');

// Получение результатов текущего пользователя
router.get('/my', authenticateToken, async (req, res) => {
  try {
    const results = await pool.query(
      `SELECT tr.*, t.title as test_title, 
              a.title as article_title, a.id as article_id
       FROM test_results tr 
       JOIN tests t ON tr.test_id = t.id 
       JOIN articles a ON t.article_id = a.id 
       WHERE tr.user_id = $1 
       ORDER BY tr.completed_at DESC`,
      [req.user.id]
    );

    res.json(results.rows);
  } catch (err) {
    console.error('Ошибка получения результатов:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Получение результатов по конкретному тесту (для админа)
router.get('/test/:testId', authenticateToken, async (req, res) => {
  try {
    const { requireAdmin } = require('../middleware/auth');
    
    // Проверка прав
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Доступ запрещён' });
    }

    const results = await pool.query(
      `SELECT tr.*, u.username, u.email 
       FROM test_results tr 
       JOIN users u ON tr.user_id = u.id 
       WHERE tr.test_id = $1 
       ORDER BY tr.percentage DESC`,
      [req.params.testId]
    );

    res.json(results.rows);
  } catch (err) {
    console.error('Ошибка получения результатов теста:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
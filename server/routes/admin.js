const router = require('express').Router();
const pool = require('../db');
const { authenticateToken, requireAdmin } = require('../middleware/auth');

// Все middleware для админ-маршрутов
router.use(authenticateToken, requireAdmin);

// ===== МОДЕРАЦИЯ КАРТИН =====

// Получение всех картин на модерации
router.get('/paintings/pending', async (req, res) => {
  try {
    const paintings = await pool.query(
      `SELECT p.*, u.username as creator_name 
       FROM paintings p 
       LEFT JOIN users u ON p.created_by = u.id 
       WHERE p.status = 'pending' 
       ORDER BY p.published_at DESC`
    );
    res.json(paintings.rows);
  } catch (err) {
    console.error('Ошибка получения картин на модерации:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Одобрение картины
router.put('/paintings/:id/approve', async (req, res) => {
  try {
    const result = await pool.query(
      "UPDATE paintings SET status = 'approved', published_at = NOW() WHERE id = $1 RETURNING *",
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Картина не найдена' });
    }

    res.json({ message: 'Картина одобрена', painting: result.rows[0] });
  } catch (err) {
    console.error('Ошибка одобрения картины:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Отклонение картины
router.put('/paintings/:id/reject', async (req, res) => {
  try {
    const result = await pool.query(
      "UPDATE paintings SET status = 'rejected' WHERE id = $1 RETURNING *",
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Картина не найдена' });
    }

    res.json({ message: 'Картина отклонена', painting: result.rows[0] });
  } catch (err) {
    console.error('Ошибка отклонения картины:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ===== МОДЕРАЦИЯ СТАТЕЙ =====

// Получение всех статей на модерации
router.get('/articles/pending', async (req, res) => {
  try {
    const articles = await pool.query(
      `SELECT a.*, u.username as creator_name,
              t.id as test_id, t.title as test_title
       FROM articles a 
       LEFT JOIN users u ON a.created_by = u.id 
       LEFT JOIN tests t ON a.id = t.article_id
       WHERE a.status = 'pending' 
       ORDER BY a.published_at DESC`
    );
    res.json(articles.rows);
  } catch (err) {
    console.error('Ошибка получения статей на модерации:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Одобрение статьи
router.put('/articles/:id/approve', async (req, res) => {
  try {
    const result = await pool.query(
      "UPDATE articles SET status = 'approved', published_at = NOW() WHERE id = $1 RETURNING *",
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Статья не найдена' });
    }

    res.json({ message: 'Статья одобрена', article: result.rows[0] });
  } catch (err) {
    console.error('Ошибка одобрения статьи:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Отклонение статьи
router.put('/articles/:id/reject', async (req, res) => {
  try {
    const result = await pool.query(
      "UPDATE articles SET status = 'rejected' WHERE id = $1 RETURNING *",
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Статья не найдена' });
    }

    res.json({ message: 'Статья отклонена', article: result.rows[0] });
  } catch (err) {
    console.error('Ошибка отклонения статьи:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ===== ПОЛУЧЕНИЕ ВСЕХ РЕЗУЛЬТАТОВ ТЕСТОВ =====

// Список всех тестов с количеством прохождений
router.get('/tests/stats', async (req, res) => {
  try {
    const stats = await pool.query(
      `SELECT t.id, t.title, 
              COUNT(tr.id) as total_attempts,
              AVG(tr.percentage)::numeric(10,1) as avg_percentage,
              MAX(tr.percentage)::numeric(10,1) as max_percentage
       FROM tests t 
       LEFT JOIN test_results tr ON t.id = tr.test_id 
       GROUP BY t.id, t.title 
       ORDER BY total_attempts DESC`
    );
    res.json(stats.rows);
  } catch (err) {
    console.error('Ошибка получения статистики:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Получение всех пользователей
router.get('/users', async (req, res) => {
  try {
    const users = await pool.query(
      `SELECT id, username, email, role, created_at FROM users ORDER BY created_at DESC`
    );
    res.json(users.rows);
  } catch (err) {
    console.error('Ошибка получения пользователей:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
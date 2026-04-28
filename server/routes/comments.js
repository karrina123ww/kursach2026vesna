const router = require('express').Router();
const pool = require('../db');
const { authenticateToken } = require('../middleware/auth');

// Получение комментариев к статье
router.get('/article/:articleId', async (req, res) => {
  try {
    const comments = await pool.query(
      `SELECT c.*, u.username, u.role
       FROM comments c 
       JOIN users u ON c.user_id = u.id 
       WHERE c.article_id = $1 
       ORDER BY c.published_at ASC`,
      [req.params.articleId]
    );

    res.json(comments.rows);
  } catch (err) {
    console.error('Ошибка получения комментариев:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Добавление комментария
router.post('/article/:articleId', authenticateToken, async (req, res) => {
  try {
    const { content } = req.body;
    const articleId = req.params.articleId;
    const userId = req.user.id;

    if (!content || content.trim().length === 0) {
      return res.status(400).json({ error: 'Комментарий не может быть пустым' });
    }

    // Проверяем существование статьи
    const article = await pool.query(
      "SELECT id FROM articles WHERE id = $1 AND status = 'approved'",
      [articleId]
    );

    if (article.rows.length === 0) {
      return res.status(404).json({ error: 'Статья не найдена' });
    }

    const newComment = await pool.query(
      `INSERT INTO comments (article_id, user_id, content, published_at) 
       VALUES ($1, $2, $3, NOW()) 
       RETURNING *`,
      [articleId, userId, content]
    );

    // Получаем комментарий с данными пользователя
    const commentWithUser = await pool.query(
      `SELECT c.*, u.username, u.role
       FROM comments c 
       JOIN users u ON c.user_id = u.id 
       WHERE c.id = $1`,
      [newComment.rows[0].id]
    );

    res.status(201).json(commentWithUser.rows[0]);
  } catch (err) {
    console.error('Ошибка добавления комментария:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Удаление комментария (только свой или админ)
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const comment = await pool.query('SELECT * FROM comments WHERE id = $1', [req.params.id]);
    
    if (comment.rows.length === 0) {
      return res.status(404).json({ error: 'Комментарий не найден' });
    }

    if (comment.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Нет прав на удаление' });
    }

    await pool.query('DELETE FROM comments WHERE id = $1', [req.params.id]);
    res.json({ message: 'Комментарий удалён' });
  } catch (err) {
    console.error('Ошибка удаления комментария:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
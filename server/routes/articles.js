const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const pool = require('../db');
const { authenticateToken, requireAdmin, requireUser } = require('../middleware/auth');

// Настройка multer для обложек статей
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, '..', 'uploads', 'articles'));
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'article-' + uniqueSuffix + path.extname(file.originalname));
  },
});

const fileFilter = (req, file, cb) => {
  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Разрешены только изображения'), false);
  }
};

const upload = multer({ 
  storage: storage,
  fileFilter: fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
});

// Получение всех одобренных статей
router.get('/', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 6;
    const offset = (page - 1) * limit;

    const countResult = await pool.query(
      "SELECT COUNT(*) FROM articles WHERE status = 'approved'"
    );
    const totalItems = parseInt(countResult.rows[0].count);
    const totalPages = Math.ceil(totalItems / limit);

    const articles = await pool.query(
      `SELECT a.*, u.username as creator_name,
              t.id as test_id, t.title as test_title
       FROM articles a 
       LEFT JOIN users u ON a.created_by = u.id
       LEFT JOIN tests t ON a.id = t.article_id
       WHERE a.status = 'approved' 
       ORDER BY a.published_at DESC 
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({
      articles: articles.rows,
      currentPage: page,
      totalPages: totalPages,
      totalItems: totalItems,
      hasMore: page < totalPages,
    });
  } catch (err) {
    console.error('Ошибка получения статей:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Получение одной статьи по ID
router.get('/:id', async (req, res) => {
  try {
    const article = await pool.query(
      `SELECT a.*, u.username as creator_name,
              t.id as test_id, t.title as test_title,
              t.questions as test_questions
       FROM articles a 
       LEFT JOIN users u ON a.created_by = u.id
       LEFT JOIN tests t ON a.id = t.article_id
       WHERE a.id = $1 AND a.status = 'approved'`,
      [req.params.id]
    );

    if (article.rows.length === 0) {
      return res.status(404).json({ error: 'Статья не найдена' });
    }

    res.json(article.rows[0]);
  } catch (err) {
    console.error('Ошибка получения статьи:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Создание статьи с тестом (для пользователей и админов)
router.post('/', authenticateToken, requireUser, upload.single('image'), async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');

    const { title, author, content, test } = req.body;

    if (!title || !author || !content) {
      return res.status(400).json({ error: 'Название, автор и содержание обязательны' });
    }

    let image_path = null;
    if (req.file) {
      image_path = '/uploads/articles/' + req.file.filename;
    }

    const status = req.user.role === 'admin' ? 'approved' : 'pending';

    // Создаём статью
    const newArticle = await client.query(
      `INSERT INTO articles (image_path, title, author, content, status, created_by, published_at) 
       VALUES ($1, $2, $3, $4, $5, $6, NOW()) 
       RETURNING *`,
      [image_path, title, author, content, status, req.user.id]
    );

    const articleId = newArticle.rows[0].id;

    // Если есть данные теста, создаём тест
    if (test) {
      const testData = JSON.parse(test);
      await client.query(
        `INSERT INTO tests (title, article_id, description, questions, created_by, published_at) 
         VALUES ($1, $2, $3, $4, $5, NOW())`,
        [testData.title, articleId, testData.description || '', JSON.stringify(testData.questions), req.user.id]
      );
    }

    await client.query('COMMIT');

    // Получаем созданную статью с тестом
    const result = await pool.query(
      `SELECT a.*, t.id as test_id, t.title as test_title
       FROM articles a
       LEFT JOIN tests t ON a.id = t.article_id
       WHERE a.id = $1`,
      [articleId]
    );

    res.status(201).json({
      message: status === 'approved' ? 'Статья опубликована' : 'Статья отправлена на модерацию',
      article: result.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Ошибка создания статьи:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  } finally {
    client.release();
  }
});

// Обновление статьи
router.put('/:id', authenticateToken, requireAdmin, upload.single('image'), async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');

    const { title, author, content, test } = req.body;
    const articleId = req.params.id;

    let image_path = null;
    if (req.file) {
      image_path = '/uploads/articles/' + req.file.filename;
    }

    // Обновляем статью
    let query;
    let params;
    if (image_path) {
      query = `UPDATE articles SET title=$1, author=$2, content=$3, image_path=$4 WHERE id=$5 RETURNING *`;
      params = [title, author, content, image_path, articleId];
    } else {
      query = `UPDATE articles SET title=$1, author=$2, content=$3 WHERE id=$4 RETURNING *`;
      params = [title, author, content, articleId];
    }

    const updated = await client.query(query, params);

    if (updated.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Статья не найдена' });
    }

    // Если есть тест, обновляем или создаём его
    if (test) {
      const testData = JSON.parse(test);
      
      const existingTest = await client.query(
        'SELECT id FROM tests WHERE article_id = $1',
        [articleId]
      );

      if (existingTest.rows.length > 0) {
        await client.query(
          `UPDATE tests SET title=$1, description=$2, questions=$3 WHERE article_id=$4`,
          [testData.title, testData.description || '', JSON.stringify(testData.questions), articleId]
        );
      } else {
        await client.query(
          `INSERT INTO tests (title, article_id, description, questions, created_by, published_at) 
           VALUES ($1, $2, $3, $4, $5, NOW())`,
          [testData.title, articleId, testData.description || '', JSON.stringify(testData.questions), req.user.id]
        );
      }
    }

    await client.query('COMMIT');

    const result = await pool.query(
      `SELECT a.*, t.id as test_id, t.title as test_title
       FROM articles a
       LEFT JOIN tests t ON a.id = t.article_id
       WHERE a.id = $1`,
      [articleId]
    );

    res.json({ message: 'Статья обновлена', article: result.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Ошибка обновления статьи:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  } finally {
    client.release();
  }
});

// Удаление статьи (каскадно удалит тест, комментарии)
router.delete('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM articles WHERE id = $1 RETURNING *',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Статья не найдена' });
    }

    res.json({ message: 'Статья и связанный тест удалены' });
  } catch (err) {
    console.error('Ошибка удаления статьи:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Получение статей пользователя
router.get('/user/my', authenticateToken, requireUser, async (req, res) => {
  try {
    const articles = await pool.query(
      `SELECT a.*, t.id as test_id, t.title as test_title
       FROM articles a
       LEFT JOIN tests t ON a.id = t.article_id
       WHERE a.created_by = $1 
       ORDER BY a.published_at DESC`,
      [req.user.id]
    );

    res.json(articles.rows);
  } catch (err) {
    console.error('Ошибка получения статей пользователя:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
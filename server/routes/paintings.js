const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const pool = require('../db');
const { authenticateToken, requireAdmin, requireUser } = require('../middleware/auth');

// Настройка multer для загрузки изображений
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, '..', 'uploads', 'paintings'));
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'painting-' + uniqueSuffix + path.extname(file.originalname));
  },
});

const fileFilter = (req, file, cb) => {
  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Разрешены только изображения (JPEG, JPG, PNG, WebP)'), false);
  }
};

const upload = multer({ 
  storage: storage,
  fileFilter: fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});

// Получение всех одобренных картин с пагинацией
router.get('/', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 12;
    const offset = (page - 1) * limit;

    // Получаем общее количество
    const countResult = await pool.query(
      "SELECT COUNT(*) FROM paintings WHERE status = 'approved'"
    );
    const totalItems = parseInt(countResult.rows[0].count);
    const totalPages = Math.ceil(totalItems / limit);

    // Получаем картины
    const paintings = await pool.query(
      `SELECT p.*, u.username as creator_name 
       FROM paintings p 
       LEFT JOIN users u ON p.created_by = u.id 
       WHERE p.status = 'approved' 
       ORDER BY p.published_at DESC 
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({
      paintings: paintings.rows,
      currentPage: page,
      totalPages: totalPages,
      totalItems: totalItems,
      hasMore: page < totalPages,
    });
  } catch (err) {
    console.error('Ошибка получения картин:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Получение одной картины по ID
router.get('/:id', async (req, res) => {
  try {
    const painting = await pool.query(
      `SELECT p.*, u.username as creator_name 
       FROM paintings p 
       LEFT JOIN users u ON p.created_by = u.id 
       WHERE p.id = $1 AND p.status = 'approved'`,
      [req.params.id]
    );

    if (painting.rows.length === 0) {
      return res.status(404).json({ error: 'Картина не найдена' });
    }

    res.json(painting.rows[0]);
  } catch (err) {
    console.error('Ошибка получения картины:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Создание картины (для зарегистрированных пользователей)
router.post('/', authenticateToken, requireUser, upload.single('image'), async (req, res) => {
  try {
    const { title, author, year, description } = req.body;

    if (!req.file) {
      return res.status(400).json({ error: 'Изображение обязательно' });
    }

    if (!title || !author) {
      return res.status(400).json({ error: 'Название и автор обязательны' });
    }

    const image_path = '/uploads/paintings/' + req.file.filename;

    // Вот эта строка важна:
    const status = req.user.role === 'admin' ? 'approved' : 'pending';

    const newPainting = await pool.query(
      `INSERT INTO paintings (title, author, year, description, image_path, status, created_by, published_at) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW()) 
       RETURNING *`,
      [title, author, year || null, description || '', image_path, status, req.user.id]
    );

    res.status(201).json({
      message: status === 'approved' ? 'Картина добавлена' : 'Картина отправлена на модерацию',
      painting: newPainting.rows[0],
    });
  } catch (err) {
    console.error('Ошибка создания картины:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Обновление картины
router.put('/:id', authenticateToken, requireAdmin, upload.single('image'), async (req, res) => {
  try {
    const { title, author, year, description } = req.body;
    const paintingId = req.params.id;

    let image_path = null;
    if (req.file) {
      image_path = '/uploads/paintings/' + req.file.filename;
    }

    let query;
    let params;

    if (image_path) {
      query = `UPDATE paintings SET title=$1, author=$2, year=$3, description=$4, image_path=$5 WHERE id=$6 RETURNING *`;
      params = [title, author, year, description, image_path, paintingId];
    } else {
      query = `UPDATE paintings SET title=$1, author=$2, year=$3, description=$4 WHERE id=$5 RETURNING *`;
      params = [title, author, year, description, paintingId];
    }

    const updated = await pool.query(query, params);

    if (updated.rows.length === 0) {
      return res.status(404).json({ error: 'Картина не найдена' });
    }

    res.json({ message: 'Картина обновлена', painting: updated.rows[0] });
  } catch (err) {
    console.error('Ошибка обновления картины:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Удаление картины
router.delete('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM paintings WHERE id = $1 RETURNING *',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Картина не найдена' });
    }

    res.json({ message: 'Картина удалена' });
  } catch (err) {
    console.error('Ошибка удаления картины:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Получение картин созданных пользователем
router.get('/user/my', authenticateToken, requireUser, async (req, res) => {
  try {
    const paintings = await pool.query(
      `SELECT * FROM paintings WHERE created_by = $1 ORDER BY published_at DESC`,
      [req.user.id]
    );

    res.json(paintings.rows);
  } catch (err) {
    console.error('Ошибка получения картин пользователя:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
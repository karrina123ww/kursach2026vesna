const router = require('express').Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const nodemailer = require('nodemailer');
require('dotenv').config();

// Настройка почтового транспортера
const transporter = nodemailer.createTransport({
  host: 'smtp.mail.ru',
  port: 465,
  secure: true,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// Регистрация
router.post('/register', async (req, res) => {
  try {
    const { username, email, password } = req.body;

    // Проверка обязательных полей
    if (!username || !email || !password) {
      return res.status(400).json({ error: 'Все поля обязательны для заполнения' });
    }

    // Проверка длины пароля
    if (password.length < 6) {
      return res.status(400).json({ error: 'Пароль должен быть не менее 6 символов' });
    }

    // Проверка существования пользователя
    const existingUser = await pool.query(
      'SELECT id FROM users WHERE email = $1 OR username = $2',
      [email, username]
    );

    if (existingUser.rows.length > 0) {
      return res.status(400).json({ error: 'Пользователь с таким email или именем уже существует' });
    }

    // Хеширование пароля
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    // Создание пользователя
    const newUser = await pool.query(
      'INSERT INTO users (username, email, password_hash) VALUES ($1, $2, $3) RETURNING id, username, email, role, created_at',
      [username, email, password_hash]
    );

    // Создание токена
    const token = jwt.sign(
      { 
        id: newUser.rows[0].id, 
        username: newUser.rows[0].username, 
        email: newUser.rows[0].email, 
        role: newUser.rows[0].role 
      },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Отправка приветственного письма
    try {
      await transporter.sendMail({
        from: `"Импрессионизм" <${process.env.EMAIL_USER}>`,
        to: email,
        subject: 'Добро пожаловать на портал Импрессионизма!',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #3E3B39;">Здравствуйте, ${username}!</h2>
            <p>Вы успешно зарегистрировались на портале, посвящённом импрессионизму.</p>
            <p>Теперь вы можете:</p>
            <ul>
              <li>Просматривать галерею картин</li>
              <li>Читать статьи об импрессионизме</li>
              <li>Проходить тесты и проверять свои знания</li>
              <li>Оставлять комментарии и отзывы</li>
              <li>Предлагать свои картины и статьи</li>
            </ul>
            <p style="color: #666;">С уважением, команда портала Импрессионизм</p>
          </div>
        `,
      });
    } catch (emailError) {
      console.error('Ошибка отправки письма:', emailError);
      // Не прерываем регистрацию, если письмо не отправилось
    }

    res.status(201).json({
      message: 'Регистрация успешна. Проверьте почту.',
      token,
      user: {
        id: newUser.rows[0].id,
        username: newUser.rows[0].username,
        email: newUser.rows[0].email,
        role: newUser.rows[0].role,
      },
    });
  } catch (err) {
    console.error('Ошибка регистрации:', err);
    res.status(500).json({ error: 'Ошибка сервера при регистрации' });
  }
});

// Вход в систему
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email и пароль обязательны' });
    }

    // Поиск пользователя
    const user = await pool.query(
      'SELECT * FROM users WHERE email = $1',
      [email]
    );

    if (user.rows.length === 0) {
      return res.status(401).json({ error: 'Неверный email или пароль' });
    }

    // Проверка пароля
    const validPassword = await bcrypt.compare(password, user.rows[0].password_hash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Неверный email или пароль' });
    }

    // Создание токена
    const token = jwt.sign(
      { 
        id: user.rows[0].id, 
        username: user.rows[0].username, 
        email: user.rows[0].email, 
        role: user.rows[0].role 
      },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      message: 'Вход выполнен успешно',
      token,
      user: {
        id: user.rows[0].id,
        username: user.rows[0].username,
        email: user.rows[0].email,
        role: user.rows[0].role,
      },
    });
  } catch (err) {
    console.error('Ошибка входа:', err);
    res.status(500).json({ error: 'Ошибка сервера при входе' });
  }
});

// Получение текущего пользователя
router.get('/me', require('../middleware/auth').authenticateToken, async (req, res) => {
  try {
    const user = await pool.query(
      'SELECT id, username, email, role, created_at FROM users WHERE id = $1',
      [req.user.id]
    );
    
    if (user.rows.length === 0) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }

    res.json(user.rows[0]);
  } catch (err) {
    console.error('Ошибка получения пользователя:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

const app = express();
app.use(cors());
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || 'secret123';
let db;

(async () => {
  db = await open({ filename: './ecom.db', driver: sqlite3.Database });
  await db.exec(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE, password TEXT)`);
  await db.exec(`CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY, name TEXT, category TEXT, price REAL)`);
  await db.exec(`CREATE TABLE IF NOT EXISTS cart (id INTEGER PRIMARY KEY, userId INTEGER, itemId INTEGER, qty INTEGER)`);
})();

// Auth APIs
app.post('/auth/register', async (req, res) => {
  const { email, password } = req.body;
  const hash = await bcrypt.hash(password, 10);
  try {
    await db.run('INSERT INTO users (email, password) VALUES (?, ?)', [email, hash]);
    res.json({ message: 'User registered' });
  } catch {
    res.status(400).json({ error: 'User already exists' });
  }
});

app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const user = await db.get('SELECT * FROM users WHERE email=?', [email]);
  if (!user) return res.status(400).json({ error: 'Invalid credentials' });
  const match = await bcrypt.compare(password, user.password);
  if (!match) return res.status(400).json({ error: 'Invalid credentials' });
  const token = jwt.sign({ id: user.id }, JWT_SECRET);
  res.json({ token });
});

// Middleware
function auth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(403).json({ error: 'Invalid token' });
  }
}

// CRUD for items
app.get('/items', async (req, res) => {
  const { category, minPrice, maxPrice, q } = req.query;
  let query = 'SELECT * FROM items WHERE 1=1';
  let params = [];
  if (category) { query += ' AND category=?'; params.push(category); }
  if (minPrice) { query += ' AND price>=?'; params.push(minPrice); }
  if (maxPrice) { query += ' AND price<=?'; params.push(maxPrice); }
  if (q) { query += ' AND name LIKE ?'; params.push(`%${q}%`); }
  const rows = await db.all(query, params);
  res.json(rows);
});

app.post('/items', auth, async (req, res) => {
  const { name, category, price } = req.body;
  await db.run('INSERT INTO items (name, category, price) VALUES (?, ?, ?)', [name, category, price]);
  res.json({ message: 'Item created' });
});

// Cart APIs
app.get('/cart', auth, async (req, res) => {
  const items = await db.all('SELECT * FROM cart WHERE userId=?', [req.user.id]);
  res.json(items);
});

app.post('/cart', auth, async (req, res) => {
  const { itemId, qty } = req.body;
  await db.run('INSERT INTO cart (userId, itemId, qty) VALUES (?, ?, ?)',
    [req.user.id, itemId, qty]);
  res.json({ message: 'Added to cart' });
});

app.delete('/cart/:id', auth, async (req, res) => {
  await db.run('DELETE FROM cart WHERE id=? AND userId=?', [req.params.id, req.user.id]);
  res.json({ message: 'Removed from cart' });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log('Backend running on ' + PORT));
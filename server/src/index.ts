import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mysql from 'mysql2/promise';
import { z } from 'zod';
import { cloudDataSchema, mergeCloudData } from './cloudMerge.js';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const DB_HOST = process.env.DB_HOST || 'localhost';
const DB_PORT = Number(process.env.DB_PORT) || 3306;
const DB_USER = process.env.DB_USER || 'root';
const DB_PASSWORD = process.env.DB_PASSWORD || '';
const DB_NAME = process.env.DB_NAME || 'work_encourage';
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  console.error('错误：环境变量 JWT_SECRET 未设置。请复制 server/.env.example 为 server/.env 并填写。');
  process.exit(1);
}

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(express.json({ limit: '5mb' }));
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
  }),
);

const pool = mysql.createPool({
  host: DB_HOST,
  port: DB_PORT,
  user: DB_USER,
  password: DB_PASSWORD,
  database: DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
});

async function initDb() {
  const conn = await pool.getConnection();
  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(100) NOT NULL,
        account VARCHAR(100) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        data_json LONGTEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uk_account (account),
        KEY idx_updated_at (updated_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  } finally {
    conn.release();
  }
}

interface AuthPayload {
  userId: number;
  account: string;
}

interface AuthenticatedRequest extends Request {
  auth?: AuthPayload;
}

function authMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ message: '请先登录', code: 'UNAUTHORIZED' });
    return;
  }
  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET as string) as unknown as AuthPayload;
    req.auth = payload;
    next();
  } catch {
    res.status(401).json({ message: '登录已过期，请重新登录', code: 'TOKEN_INVALID' });
  }
}

const registerSchema = z.object({
  username: z.string().min(1).max(100),
  account: z.string().min(1).max(100),
  password: z.string().min(6).max(128),
});

const loginSchema = z.object({
  account: z.string().min(1),
  password: z.string().min(1),
});

app.post('/api/auth/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: '参数错误：' + parsed.error.errors[0].message, code: 'VALIDATION_ERROR' });
    return;
  }
  const { username, account, password } = parsed.data;

  try {
    const [existing] = await pool.execute(
      'SELECT id FROM users WHERE account = ?',
      [account],
    );
    if (Array.isArray(existing) && existing.length > 0) {
      res.status(409).json({ message: '该账号已被注册', code: 'ACCOUNT_EXISTS' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute(
      'INSERT INTO users (username, account, password_hash, data_json) VALUES (?, ?, ?, ?)',
      [username, account, passwordHash, null],
    );
    const insertId = (result as mysql.ResultSetHeader).insertId;
    const token = jwt.sign({ userId: insertId, account }, JWT_SECRET, { expiresIn: '30d' });

    res.status(201).json({ token, username, account });
  } catch (err) {
    console.error('注册失败', err);
    res.status(500).json({ message: '服务器内部错误', code: 'INTERNAL_ERROR' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: '参数错误', code: 'VALIDATION_ERROR' });
    return;
  }
  const { account, password } = parsed.data;

  try {
    const [rows] = await pool.execute(
      'SELECT id, username, account, password_hash FROM users WHERE account = ?',
      [account],
    );
    const users = rows as Array<{ id: number; username: string; account: string; password_hash: string }>;
    if (users.length === 0) {
      res.status(401).json({ message: '账号或密码错误', code: 'LOGIN_FAILED' });
      return;
    }
    const user = users[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      res.status(401).json({ message: '账号或密码错误', code: 'LOGIN_FAILED' });
      return;
    }

    const token = jwt.sign({ userId: user.id, account: user.account }, JWT_SECRET, { expiresIn: '30d' });
    res.json({ token, username: user.username, account: user.account });
  } catch (err) {
    console.error('登录失败', err);
    res.status(500).json({ message: '服务器内部错误', code: 'INTERNAL_ERROR' });
  }
});

app.get('/api/data', authMiddleware, async (req: AuthenticatedRequest, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT data_json FROM users WHERE id = ?',
      [req.auth!.userId],
    );
    const users = rows as Array<{ data_json: string | null }>;
    if (users.length === 0) {
      res.status(404).json({ message: '用户不存在', code: 'USER_NOT_FOUND' });
      return;
    }
    const data = users[0].data_json ? JSON.parse(users[0].data_json) : null;
    res.json({ data });
  } catch (err) {
    console.error('拉取数据失败', err);
    res.status(500).json({ message: '服务器内部错误', code: 'INTERNAL_ERROR' });
  }
});

app.post('/api/data', authMiddleware, async (req: AuthenticatedRequest, res) => {
  const uploaded = cloudDataSchema.safeParse(req.body?.data);
  if (!uploaded.success) {
    res.status(400).json({ message: '无效的应用数据', code: 'VALIDATION_ERROR' });
    return;
  }
  try {
    const connection = await pool.getConnection();
    let merged: ReturnType<typeof mergeCloudData>;
    try {
      await connection.beginTransaction();
      const [users] = await connection.execute<(mysql.RowDataPacket & { data_json: string | null })[]>(
        'SELECT data_json FROM users WHERE id = ? FOR UPDATE',
        [req.auth!.userId],
      );
      if (!users.length) {
        await connection.rollback();
        res.status(404).json({ message: '用户不存在', code: 'USER_NOT_FOUND' });
        return;
      }
      const cloud = cloudDataSchema.parse(JSON.parse(users[0].data_json ?? 'null') ?? {});
      merged = mergeCloudData(cloud, uploaded.data);
      await connection.execute(
        'UPDATE users SET data_json = ? WHERE id = ?',
        [JSON.stringify(merged), req.auth!.userId],
      );
      await connection.commit();
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
    res.json({ ok: true, data: merged });
  } catch (err) {
    console.error('保存数据失败', err);
    res.status(500).json({ message: '服务器内部错误', code: 'INTERNAL_ERROR' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ message: err.message || '服务器内部错误', code: 'INTERNAL_ERROR' });
});

async function main() {
  await initDb();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`上班鼓励器后端已启动: http://0.0.0.0:${PORT}`);
  });
}

main().catch((err) => {
  console.error('启动失败', err);
  process.exit(1);
});

// backend/server.js
require("dotenv").config();

const path = require("path");
const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");

const app = express();

// Если ты за прокси (Render) — полезно:
app.set("trust proxy", 1);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// =========================
// CORS
// =========================
// CORS_ORIGINS="https://your-frontend.onrender.com,http://localhost:5500"
const corsOriginsRaw = process.env.CORS_ORIGINS || "";
const corsOrigins = corsOriginsRaw
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: function (origin, cb) {
      // Запросы без origin (curl/postman) — разрешаем
      if (!origin) return cb(null, true);

      // Если список не задан — разрешим всё (чтобы не словить блок на старте).
      // Но в проде лучше задавать CORS_ORIGINS
      if (corsOrigins.length === 0) return cb(null, true);

      if (corsOrigins.includes(origin)) return cb(null, true);
      return cb(new Error("Not allowed by CORS: " + origin));
    },
  })
);

// =========================
// Static (локально опционально)
// =========================
// На Render фронт деплоим отдельным Static Site, тут статику НЕ раздаем.
// Если хочешь локально — ставь SERVE_STATIC=true
if (process.env.SERVE_STATIC === "true") {
  const publicDir = path.join(__dirname, "../old-frontend");
  app.use(express.static(publicDir));

  app.get("/", (_req, res) => {
    res.sendFile(path.join(publicDir, "index.html"));
  });
}

// =========================
// Database (PostgreSQL)
// =========================
// Рекомендовано на Render: DATABASE_URL (Internal Database URL)
const poolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl:
        process.env.NODE_ENV === "production"
          ? { rejectUnauthorized: false }
          : false,
    }
  : {
      host: process.env.PGHOST,
      port: process.env.PGPORT,
      database: process.env.PGDATABASE,
      user: process.env.PGUSER,
      password: process.env.PGPASSWORD,
      ssl:
        process.env.NODE_ENV === "production"
          ? { rejectUnauthorized: false }
          : false,
    };

const pool = new Pool(poolConfig);

// Bearer <id>
function getUserIdFromAuth(req) {
  const h = req.headers["authorization"] || "";
  const m = /^Bearer\s+(.+)$/.exec(h);
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isFinite(id) ? id : null;
}

// =========================
// API
// =========================

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true });
  } catch (e) {
    console.error("Health check error:", e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get("/api/products", async (_req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, name, description, price, image_url, category, stock FROM products ORDER BY id"
    );
    res.json(rows);
  } catch (e) {
    console.error("Products error:", e);
    res.status(500).json({ error: "Failed to load products" });
  }
});

// LOGIN (только существующий email)
app.post("/api/auth/login", async (req, res) => {
  try {
    const { full_name, phone, email } = req.body;

    if (!email) {
      return res.status(400).json({ error: "EMAIL_REQUIRED" });
    }

    const sel = await pool.query(
      "SELECT id, full_name, email, phone FROM users WHERE email = $1",
      [email]
    );

    if (sel.rowCount === 0) {
      return res.status(404).json({ error: "USER_NOT_FOUND" });
    }

    let user = sel.rows[0];

    let needUpdate = false;
    let newName = user.full_name;
    let newPhone = user.phone;

    if (full_name && full_name !== user.full_name) {
      newName = full_name;
      needUpdate = true;
    }

    if (phone && phone !== user.phone) {
      newPhone = phone;
      needUpdate = true;
    }

    if (needUpdate) {
      const upd = await pool.query(
        "UPDATE users SET full_name = $1, phone = $2 WHERE id = $3 RETURNING id, full_name, email, phone",
        [newName, newPhone, user.id]
      );
      user = upd.rows[0];
    }

    res.json({ token: String(user.id), user });
  } catch (e) {
    console.error("Login error:", e);
    res.status(500).json({ error: "Login failed" });
  }
});

// REGISTER
app.post("/api/auth/register", async (req, res) => {
  try {
    const { full_name, phone, email } = req.body;

    if (!full_name || !email) {
      return res.status(400).json({ error: "full_name and email required" });
    }

    const sel = await pool.query("SELECT id FROM users WHERE email = $1", [
      email,
    ]);

    if (sel.rowCount > 0) {
      return res.status(409).json({ error: "EMAIL_EXISTS" });
    }

    const ins = await pool.query(
      "INSERT INTO users(full_name, phone, email) VALUES ($1, $2, $3) RETURNING id, full_name, email, phone",
      [full_name, phone || null, email]
    );

    const user = ins.rows[0];

    res.status(201).json({
      ok: true,
      token: String(user.id),
      user,
    });
  } catch (e) {
    console.error("Register error:", e);
    res.status(500).json({ error: "Register failed" });
  }
});

// ME
app.get("/api/me", async (req, res) => {
  const userId = getUserIdFromAuth(req);
  if (!userId) return res.status(401).json({ error: "AUTH_REQUIRED" });

  try {
    const { rows } = await pool.query(
      "SELECT id, full_name, email, phone FROM users WHERE id = $1",
      [userId]
    );

    const user = rows[0];
    if (!user) return res.status(404).json({ error: "USER_NOT_FOUND" });

    res.json(user);
  } catch (e) {
    console.error("Me error:", e);
    res.status(500).json({ error: "Failed to load profile" });
  }
});

// my orders (users.orders)
app.get("/api/my/orders", async (req, res) => {
  const userId = getUserIdFromAuth(req);
  if (!userId) return res.status(401).json({ error: "AUTH_REQUIRED" });

  try {
    const { rows } = await pool.query("SELECT orders FROM users WHERE id = $1", [
      userId,
    ]);

    if (!rows.length) return res.status(404).json({ error: "USER_NOT_FOUND" });

    let orders = rows[0].orders ?? [];

    if (typeof orders === "string") {
      try {
        orders = JSON.parse(orders);
      } catch {
        orders = [];
      }
    }

    if (!Array.isArray(orders)) orders = [];

    res.json(orders);
  } catch (e) {
    console.error("My orders error:", e);
    res.status(500).json({ error: "Failed to load orders" });
  }
});

// create order + decrease stock
app.post("/api/orders", async (req, res) => {
  const { token, items } = req.body;

  if (!token) return res.status(401).json({ error: "AUTH_REQUIRED" });
  if (!Array.isArray(items) || !items.length)
    return res.status(400).json({ error: "No items" });

  const userId = Number(token);
  if (!Number.isFinite(userId))
    return res.status(401).json({ error: "INVALID_TOKEN" });

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const uRes = await client.query("SELECT id, orders FROM users WHERE id = $1", [
      userId,
    ]);

    if (!uRes.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "USER_NOT_FOUND" });
    }

    let userOrders = uRes.rows[0].orders ?? [];
    if (typeof userOrders === "string") {
      try {
        userOrders = JSON.parse(userOrders);
      } catch {
        userOrders = [];
      }
    }
    if (!Array.isArray(userOrders)) userOrders = [];

    const ids = items.map((i) => Number(i.id));
    const { rows: dbProducts } = await client.query(
      "SELECT id, price, stock FROM products WHERE id = ANY($1) FOR UPDATE",
      [ids]
    );

    const productById = new Map(dbProducts.map((p) => [p.id, p]));

    let total = 0;
    const normalizedItems = [];
    const stockUpdates = [];

    for (const i of items) {
      const productId = Number(i.id);
      const qty = Math.max(1, Number(i.qty || 1));

      const prod = productById.get(productId);
      if (!prod) throw new Error("Товар не найден: " + productId);
      if (prod.stock < qty)
        throw new Error(`Недостаточно товара на складе (id=${productId})`);

      const unit = prod.price;
      const lineTotal = unit * qty;
      total += lineTotal;

      normalizedItems.push({
        product_id: productId,
        qty,
        unit_price: unit,
        line_total: lineTotal,
      });

      stockUpdates.push({ productId, newStock: prod.stock - qty });
    }

    const last = userOrders[userOrders.length - 1];
    const nextId = last ? Number(last.id) + 1 : 1;

    const newOrder = {
      id: nextId,
      created_at: new Date().toISOString(),
      total_price: total,
      items: normalizedItems,
    };

    userOrders.push(newOrder);

    await client.query("UPDATE users SET orders = $1::jsonb WHERE id = $2", [
      JSON.stringify(userOrders),
      userId,
    ]);

    for (const u of stockUpdates) {
      await client.query("UPDATE products SET stock = $1 WHERE id = $2", [
        u.newStock,
        u.productId,
      ]);
    }

    await client.query("COMMIT");
    res.json({ ok: true, orderId: newOrder.id, total });
  } catch (e) {
    console.error("Order error:", e);
    try {
      await client.query("ROLLBACK");
    } catch {}
    res.status(500).json({ ok: false, error: e.message });
  } finally {
    client.release();
  }
});

// =========================
// Start + graceful shutdown
// =========================
const port = process.env.PORT || 4000;

const server = app.listen(port, () => {
  console.log(`Backend started on port ${port}`);
});

async function shutdown(signal) {
  console.log(`\n${signal} received. Shutting down...`);
  server.close(async () => {
    try {
      await pool.end();
    } catch {}
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

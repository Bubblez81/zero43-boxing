
const express = require("express");
const { Pool } = require("pg");
const cors = require("cors");
const helmet = require("helmet");
const { randomUUID } = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet());

app.use(cors({
  origin: ["https://bubblez81.github.io"],
  methods: ["GET", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true
}));

app.use(express.json({ limit: "1mb" }));

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

pool.on("error", (error) => {
  console.error("Unexpected database error:", error.message);
});

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY || "";

// Verify a Supabase access token with Supabase Auth
async function verifySupabaseUser(req, res, next) {
  try {
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      return res.status(503).json({
        success: false,
        error: "Authentication service is not configured."
      });
    }

    const authorization = req.headers.authorization || "";
    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return res.status(401).json({
        success: false,
        error: "A valid login session is required."
      });
    }

    const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`
      }
    });

    if (!response.ok) {
      return res.status(401).json({
        success: false,
        error: "Your login session is invalid or expired."
      });
    }

    const user = await response.json();

    if (!user || !user.id) {
      return res.status(401).json({
        success: false,
        error: "Unable to verify your login."
      });
    }

    req.authUser = user;
    next();

  } catch (error) {
    console.error("Authentication verification failed:", error.message);

    res.status(503).json({
      success: false,
      error: "Unable to verify login at this time."
    });
  }
}

// Verify that the authenticated Supabase user is a Neon administrator
async function requireAdmin(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT auth_user_id
       FROM zero43_admins
       WHERE auth_user_id = $1
       LIMIT 1`,
      [req.authUser.id]
    );

    if (result.rows.length === 0) {
      return res.status(403).json({
        success: false,
        error: "Administrator access is not authorised."
      });
    }

    req.admin = result.rows[0];
    next();

  } catch (error) {
    console.error("Admin verification failed:", error.message);

    res.status(500).json({
      success: false,
      error: "Unable to verify administrator access."
    });
  }
}

// Basic service check
app.get("/", (req, res) => {
  res.json({
    service: "ZERO43 Boxing API",
    status: "running"
  });
});

// Health check
app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      status: "healthy",
      database: "connected"
    });
  } catch (error) {
    console.error("Health check failed:", error.message);

    res.status(503).json({
      status: "unhealthy",
      database: "unavailable"
    });
  }
});

// Get published boxing content
app.get("/api/content", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        id,
        title,
        slug,
        content_type,
        excerpt,
        body,
        media_url,
        thumbnail_url,
        status,
        published_at,
        metadata,
        created_at
      FROM zero43_content
      WHERE status = 'published'
      ORDER BY published_at DESC NULLS LAST, created_at DESC
    `);

    res.json({
      success: true,
      data: result.rows
    });

  } catch (error) {
    console.error("Content request failed:", error.message);

    res.status(500).json({
      success: false,
      error: "Unable to load content."
    });
  }
});

// Record a page visit
app.post("/api/visits", async (req, res) => {
  try {
    const page = typeof req.body.page === "string"
      ? req.body.page.trim().slice(0, 200)
      : "/";

    await pool.query(
      `INSERT INTO zero43_visits (visitor_id, page)
       VALUES ($1, $2)`,
      [randomUUID(), page]
    );

    res.status(201).json({
      success: true
    });

  } catch (error) {
    console.error("Visit tracking failed:", error.message);

    res.status(500).json({
      success: false,
      error: "Unable to record visit."
    });
  }
});

// Check the identity of a signed-in Supabase user
app.get("/api/auth/me", verifySupabaseUser, (req, res) => {
  res.json({
    success: true,
    user_id: req.authUser.id
  });
});

// Check administrator access
app.get(
  "/api/admin/me",
  verifySupabaseUser,
  requireAdmin,
  (req, res) => {
    res.json({
      success: true,
      admin: true,
      user_id: req.authUser.id
    });
  }
);

// Unknown API route
app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    error: "API route not found."
  });
});

// General error handler
app.use((error, req, res, next) => {
  console.error("Server error:", error.message);

  res.status(500).json({
    success: false,
    error: "An unexpected server error occurred."
  });
});

app.listen(PORT, () => {
  console.log(`ZERO43 Boxing API running on port ${PORT}`);
});


const express = require("express");
const { Pool } = require("pg");
const cors = require("cors");
const helmet = require("helmet");
const { randomUUID } = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet());

app.use(cors({
  origin: [
    "https://bubblez81.github.io"
  ],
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
  ssl: {
    rejectUnauthorized: false
  }
});

pool.on("error", (error) => {
  console.error("Unexpected database error:", error.message);
});

// Basic service check
app.get("/", (req, res) => {
  res.json({
    service: "ZERO43 Boxing API",
    status: "running"
  });
});

// Health check, including database connection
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

    const visitorId = randomUUID();

    await pool.query(
      `INSERT INTO zero43_visits (visitor_id, page)
       VALUES ($1, $2)`,
      [visitorId, page]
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

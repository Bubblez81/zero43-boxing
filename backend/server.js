
const express = require("express");
const { Pool } = require("pg");
const cors = require("cors");
const helmet = require("helmet");
const {
  randomUUID,
  createHmac,
  timingSafeEqual
} = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet());

app.use(cors({
  origin: ["https://bubblez81.github.io"],
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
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

const GUEST_SESSION_SECRET =
  process.env.GUEST_SESSION_SECRET || "";

// --------------------------------------------------
// GENERAL HELPERS
// --------------------------------------------------

function sendError(res, status, message) {
  return res.status(status).json({
    success: false,
    error: message
  });
}

function createGuestToken(userId, displayName) {
  const payload = Buffer.from(JSON.stringify({
    user_id: userId,
    display_name: displayName,
    expires_at: Date.now() + (30 * 24 * 60 * 60 * 1000)
  })).toString("base64url");

  const signature = createHmac("sha256", GUEST_SESSION_SECRET)
    .update(payload)
    .digest("base64url");

  return `${payload}.${signature}`;
}

function verifyGuestToken(token) {
  if (!GUEST_SESSION_SECRET || typeof token !== "string") {
    return null;
  }

  const parts = token.split(".");

  if (parts.length !== 2) {
    return null;
  }

  const [payload, signature] = parts;

  const expected = createHmac("sha256", GUEST_SESSION_SECRET)
    .update(payload)
    .digest();

  let supplied;

  try {
    supplied = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }

  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    return null;
  }

  try {
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    );

    if (!data.user_id || !data.display_name) return null;
    if (data.expires_at < Date.now()) return null;

    return data;
  } catch {
    return null;
  }
}

// --------------------------------------------------
// SUPABASE AUTHENTICATION
// --------------------------------------------------

async function verifySupabaseUser(req, res, next) {
  try {
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      return sendError(
        res,
        503,
        "Authentication service is not configured."
      );
    }

    const authorization = req.headers.authorization || "";

    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return sendError(
        res,
        401,
        "A valid login session is required."
      );
    }

    const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`
      }
    });

    if (!response.ok) {
      return sendError(
        res,
        401,
        "Your login session is invalid or expired."
      );
    }

    const user = await response.json();

    if (!user || !user.id) {
      return sendError(res, 401, "Unable to verify your login.");
    }

    req.authUser = user;
    next();

  } catch (error) {
    console.error("Authentication verification failed:", error.message);

    return sendError(
      res,
      503,
      "Unable to verify login at this time."
    );
  }
}

// --------------------------------------------------
// ADMINISTRATOR PROTECTION
// --------------------------------------------------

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
      return sendError(
        res,
        403,
        "Administrator access is not authorised."
      );
    }

    req.admin = result.rows[0];
    next();

  } catch (error) {
    console.error("Admin verification failed:", error.message);

    return sendError(
      res,
      500,
      "Unable to verify administrator access."
    );
  }
}

// --------------------------------------------------
// GUEST COMMENT SESSION
// --------------------------------------------------

function verifyGuest(req, res, next) {
  if (!GUEST_SESSION_SECRET) {
    return sendError(
      res,
      503,
      "Guest comment sessions are not configured."
    );
  }

  const authorization = req.headers.authorization || "";

  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  const guest = verifyGuestToken(token);

  if (!guest) {
    return sendError(
      res,
      401,
      "Your comment session is invalid or expired."
    );
  }

  req.guest = guest;
  next();
}

// --------------------------------------------------
// BASIC SERVICE CHECK
// --------------------------------------------------

app.get("/", (req, res) => {
  res.json({
    service: "ZERO43 Boxing API",
    status: "running"
  });
});

// --------------------------------------------------
// DATABASE HEALTH CHECK
// --------------------------------------------------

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

// --------------------------------------------------
// PUBLIC PUBLISHED CONTENT
// --------------------------------------------------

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

    return sendError(res, 500, "Unable to load content.");
  }
});

// --------------------------------------------------
// ADMIN: VIEW ALL CONTENT
// --------------------------------------------------

app.get(
  "/api/admin/content",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT *
        FROM zero43_content
        ORDER BY created_at DESC
      `);

      res.json({
        success: true,
        data: result.rows
      });

    } catch (error) {
      console.error("Admin content request failed:", error.message);

      return sendError(res, 500, "Unable to load admin content.");
    }
  }
);

// --------------------------------------------------
// ADMIN: PUBLISH CONTENT
// --------------------------------------------------

app.post(
  "/api/admin/content",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const {
        title,
        slug,
        content_type,
        excerpt,
        body,
        media_url,
        thumbnail_url,
        status,
        metadata
      } = req.body;

      if (!title || typeof title !== "string" || !title.trim()) {
        return sendError(res, 400, "A content title is required.");
      }

      const allowedStatuses = ["published", "draft"];

      const safeStatus = allowedStatuses.includes(status)
        ? status
        : "published";

      const safeMetadata =
        metadata && typeof metadata === "object" && !Array.isArray(metadata)
          ? metadata
          : {};

      const result = await pool.query(
        `INSERT INTO zero43_content (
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
          created_by,
          created_at,
          updated_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9,
          CASE WHEN $9 = 'published' THEN NOW() ELSE NULL END,
          $10, $11, NOW(), NOW()
        )
        RETURNING *`,
        [
          randomUUID(),
          title.trim(),
          slug || null,
          content_type || "video",
          excerpt || "",
          body || "",
          media_url || null,
          thumbnail_url || null,
          safeStatus,
          JSON.stringify(safeMetadata),
          req.authUser.id
        ]
      );

      res.status(201).json({
        success: true,
        data: result.rows[0]
      });

    } catch (error) {
      console.error("Publishing failed:", error.message);

      return sendError(res, 500, "Unable to publish content.");
    }
  }
);

// --------------------------------------------------
// ADMIN: UPDATE CONTENT
// --------------------------------------------------

app.put(
  "/api/admin/content/:id",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const {
        title,
        slug,
        content_type,
        excerpt,
        body,
        media_url,
        thumbnail_url,
        status,
        metadata
      } = req.body;

      const allowedStatuses = ["published", "draft"];

      if (status && !allowedStatuses.includes(status)) {
        return sendError(res, 400, "Invalid content status.");
      }

      const result = await pool.query(
        `UPDATE zero43_content
         SET
           title = COALESCE($2, title),
           slug = COALESCE($3, slug),
           content_type = COALESCE($4, content_type),
           excerpt = COALESCE($5, excerpt),
           body = COALESCE($6, body),
           media_url = COALESCE($7, media_url),
           thumbnail_url = COALESCE($8, thumbnail_url),
           status = COALESCE($9, status),
           published_at = CASE
             WHEN $9 = 'published' AND published_at IS NULL THEN NOW()
             WHEN $9 = 'draft' THEN NULL
             ELSE published_at
           END,
           metadata = COALESCE($10::jsonb, metadata),
           updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
          req.params.id,
          title ?? null,
          slug ?? null,
          content_type ?? null,
          excerpt ?? null,
          body ?? null,
          media_url ?? null,
          thumbnail_url ?? null,
          status ?? null,
          metadata === undefined ? null : JSON.stringify(metadata)
        ]
      );

      if (result.rows.length === 0) {
        return sendError(res, 404, "Content not found.");
      }

      res.json({
        success: true,
        data: result.rows[0]
      });

    } catch (error) {
      console.error("Content update failed:", error.message);

      return sendError(res, 500, "Unable to update content.");
    }
  }
);

// --------------------------------------------------
// ADMIN: DELETE CONTENT
// --------------------------------------------------

app.delete(
  "/api/admin/content/:id",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await pool.query(
        `DELETE FROM zero43_content
         WHERE id = $1
         RETURNING id`,
        [req.params.id]
      );

      if (result.rows.length === 0) {
        return sendError(res, 404, "Content not found.");
      }

      res.json({
        success: true,
        deleted_id: result.rows[0].id
      });

    } catch (error) {
      console.error("Content deletion failed:", error.message);

      return sendError(res, 500, "Unable to delete content.");
    }
  }
);

// --------------------------------------------------
// VISITOR TRACKING
// --------------------------------------------------


app.post("/api/visits", async (req, res) => {
  try {
    const page = typeof req.body.page === "string"
      ? req.body.page.trim().slice(0, 200)
      : "/";

    const suppliedVisitorId = typeof req.body.visitor_id === "string"
      ? req.body.visitor_id.trim()
      : "";

    // Accept a valid UUID supplied by the visitor's browser.
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    const visitorId = uuidPattern.test(suppliedVisitorId)
      ? suppliedVisitorId
      : randomUUID();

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

    return sendError(res, 500, "Unable to record visit.");
  }
});


// --------------------------------------------------
// ADMIN: VISITOR ANALYTICS
// --------------------------------------------------

app.get(
  "/api/admin/analytics",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT
          COUNT(*)::int AS total_visits,

          COUNT(DISTINCT visitor_id)::int
            AS estimated_unique_visitors,

          COUNT(*) FILTER (
            WHERE visited_at >= CURRENT_DATE
          )::int AS visits_today,

          COUNT(*) FILTER (
            WHERE visited_at >= NOW() - INTERVAL '7 days'
          )::int AS visits_last_7_days,

          COUNT(*) FILTER (
            WHERE visited_at >= NOW() - INTERVAL '30 days'
          )::int AS visits_last_30_days

        FROM zero43_visits
      `);

      res.json({
        success: true,
        data: result.rows[0]
      });

    } catch (error) {
      console.error("Analytics request failed:", error.message);

      return sendError(res, 500, "Unable to load analytics.");
    }
  }
);

// --------------------------------------------------
// CREATE GUEST COMMENT SESSION
// --------------------------------------------------

app.post("/api/guest/session", async (req, res) => {
  try {
    if (!GUEST_SESSION_SECRET) {
      return sendError(
        res,
        503,
        "Guest comment sessions are not configured."
      );
    }

    const displayName =
      typeof req.body.display_name === "string"
        ? req.body.display_name.trim().slice(0, 40)
        : "";

    if (displayName.length < 2) {
      return sendError(
        res,
        400,
        "Please enter a display name of at least 2 characters."
      );
    }

    const userId = randomUUID();

    await pool.query(
      `INSERT INTO zero43_comment_profiles (
        user_id,
        display_name,
        created_at
      )
      VALUES ($1, $2, NOW())`,
      [userId, displayName]
    );

    const token = createGuestToken(userId, displayName);

    res.status(201).json({
      success: true,
      token,
      display_name: displayName
    });

  } catch (error) {
    console.error("Guest session creation failed:", error.message);

    return sendError(
      res,
      500,
      "Unable to create a comment session."
    );
  }
});

// --------------------------------------------------
// PUBLIC: VIEW COMMENTS FOR CONTENT
// --------------------------------------------------



app.get("/api/comments/:contentId", async (req, res) => {
  try {
    const contentId = req.params.contentId;

    // Identify the visitor if they have a valid guest session
    const authorization = req.headers.authorization || "";
    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    const guest = verifyGuestToken(token);

    const result = await pool.query(
      `SELECT
        c.id,
        c.content_id,
        c.display_name,
        c.body,
        c.created_at,
        CASE
          WHEN $2 IS NOT NULL
           AND c.user_id::text = $2
          THEN TRUE
          ELSE FALSE
        END AS is_mine
       FROM zero43_comments AS c
       INNER JOIN zero43_content AS v
         ON v.id = c.content_id
       WHERE c.content_id = $1
         AND LOWER(TRIM(c.status)) IN ('published', 'approved')
         AND v.status = 'published'
       ORDER BY c.created_at ASC`,
      [contentId, guest ? guest.user_id : null]
    );

    res.json({
      success: true,
      data: result.rows
    });

  } catch (error) {
    console.error("Could not load public comments:", error.message);

    return sendError(res, 500, "Unable to load comments.");
  }
});

// --------------------------------------------------
// GUEST: POST COMMENT
// --------------------------------------------------

app.post(
  "/api/comments",
  verifyGuest,
  async (req, res) => {
    try {
      const contentId = req.body.content_id;

      const body = typeof req.body.body === "string"
        ? req.body.body.trim().slice(0, 2000)
        : "";

      if (!contentId || !body) {
        return sendError(
          res,
          400,
          "A content ID and comment are required."
        );
      }

      const content = await pool.query(
        `SELECT id
         FROM zero43_content
         WHERE id = $1
           AND status = 'published'
         LIMIT 1`,
        [contentId]
      );

      if (content.rows.length === 0) {
        return sendError(res, 404, "Published content not found.");
      }

      const result = await pool.query(
        `INSERT INTO zero43_comments (
          id,
          content_id,
          display_name,
          body,
          status,
          created_at,
          user_id
        )
        VALUES ($1, $2, $3, $4, 'published', NOW(), $5)
        RETURNING id, content_id, display_name, body, created_at`,
        [
          randomUUID(),
          contentId,
          req.guest.display_name,
          body,
          req.guest.user_id
        ]
      );

      res.status(201).json({
        success: true,
        data: result.rows[0]
      });

    } catch (error) {
      console.error("Comment submission failed:", error.message);

      return sendError(res, 500, "Unable to publish comment.");
    }
  }
);
app.put("/api/comments/:id", verifyGuest, async (req, res) => {
  try {
    const commentId = req.params.id;

    const body = typeof req.body.body === "string"
      ? req.body.body.trim().slice(0, 2000)
      : "";

    if (!body) {
      return sendError(res, 400, "A comment cannot be empty.");
    }

    const result = await pool.query(
      `UPDATE zero43_comments
       SET body = $1
       WHERE id = $2
         AND user_id = $3
         AND LOWER(TRIM(status)) IN ('published', 'approved')
         AND EXISTS (
           SELECT 1
           FROM zero43_content AS v
           WHERE v.id = zero43_comments.content_id
             AND v.status = 'published'
         )
       RETURNING id, content_id, display_name, body, created_at`,
      [body, commentId, req.guest.user_id]
    );

    if (result.rows.length === 0) {
      return sendError(
        res,
        404,
        "Comment not found or you do not have permission to edit it."
      );
    }

    res.json({
      success: true,
      data: result.rows[0]
    });

  } catch (error) {
    console.error("Comment editing failed:", error.message);

    return sendError(res, 500, "Unable to edit comment.");
  }
});
// --------------------------------------------------
// ADMIN: VIEW ALL COMMENTS
// --------------------------------------------------

app.get(
  "/api/admin/comments",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT
          id,
          content_id,
          display_name,
          body,
          status,
          created_at,
          user_id
        FROM zero43_comments
        ORDER BY created_at DESC
      `);
     
      res.json({
        success: true,
        data: result.rows
      });

    } catch (error) {
      console.error("Admin comments request failed:", error.message);

      return sendError(res, 500, "Unable to load comments.");
    }
  }
);

// --------------------------------------------------
// ADMIN: DELETE COMMENT
// --------------------------------------------------

app.delete(
  "/api/admin/comments/:id",
  verifySupabaseUser,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await pool.query(
        `DELETE FROM zero43_comments
         WHERE id = $1
         RETURNING id`,
        [req.params.id]
      );

      if (result.rows.length === 0) {
        return sendError(res, 404, "Comment not found.");
      }

      res.json({
        success: true,
        deleted_id: result.rows[0].id
      });

    } catch (error) {
      console.error("Comment deletion failed:", error.message);

      return sendError(res, 500, "Unable to delete comment.");
    }
  }
);

// --------------------------------------------------
// CHECK AUTHENTICATED USER
// --------------------------------------------------

app.get(
  "/api/auth/me",
  verifySupabaseUser,
  (req, res) => {
    res.json({
      success: true,
      user_id: req.authUser.id
    });
  }
);

// --------------------------------------------------
// CHECK ADMINISTRATOR ACCESS
// --------------------------------------------------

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

// --------------------------------------------------
// UNKNOWN API ROUTE
// --------------------------------------------------

app.use("/api", (req, res) => {
  return sendError(res, 404, "API route not found.");
});

// --------------------------------------------------
// GENERAL ERROR HANDLER
// --------------------------------------------------

app.use((error, req, res, next) => {
  console.error("Server error:", error.message);

  return sendError(
    res,
    500,
    "An unexpected server error occurred."
  );
});

// --------------------------------------------------
// START SERVER
// --------------------------------------------------

app.listen(PORT, () => {
  console.log(`ZERO43 Boxing API running on port ${PORT}`);
});

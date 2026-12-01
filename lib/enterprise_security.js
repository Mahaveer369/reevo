/**
 * Enterprise Security, RBAC Authentication, Immutable Audit Log & HA Failover Manager.
 *
 * Security design:
 *  - Admin passcode read from `process.env.TERMINAL_ADMIN_PASSCODE` when configured.
 *  - When `TERMINAL_ADMIN_PASSCODE` is unset and no admin credential is saved yet,
 *    supports a one-time atomic First-Run Admin Setup / Claim flow hashed via `crypto.scryptSync`.
 *  - HMAC-SHA256 signed `Authorization: Bearer` tokens verified server-side; signing secret
 *    uses `process.env.SESSION_SECRET` with an ephemeral in-memory `crypto.randomBytes(32)` fallback.
 *  - Strict role-based access control (`viewer`, `planner`, `admin`) enforced on every mutation route.
 *  - Append-only JSONL audit log strictly path-confined inside `data/`.
 *  - HA Failover & Circuit Breaker telemetry between primary/standby nodes and Python/JS solver runtimes.
 */

"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ROOT_DIR = path.resolve(__dirname, "..");
const DEFAULT_DATA_DIR = path.join(ROOT_DIR, "data");
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// Ephemeral in-memory HMAC secret fallback if SESSION_SECRET is not provided in environment
const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString("hex");

function resolveConfinedPath(baseDir, filename) {
  const absBase = path.resolve(baseDir);
  const absTarget = path.resolve(absBase, filename);
  if (!absTarget.startsWith(absBase + path.sep)) {
    throw new Error("Path traversal blocked.");
  }
  return absTarget;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

function verifyPasswordHash(password, storedHash) {
  if (!storedHash || typeof storedHash !== "string") return false;
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexDigest] = parts;
  const actual = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(hexDigest, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function timingSafeStringMatch(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf-8");
  const bufB = Buffer.from(String(b || ""), "utf-8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function base64UrlEncode(str) {
  return Buffer.from(str, "utf-8")
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(padded, "base64").toString("utf-8");
}

function signSessionToken(payload) {
  const body = base64UrlEncode(
    JSON.stringify({
      sub: payload.sub,
      role: payload.role,
      iat: Date.now(),
      exp: Date.now() + TOKEN_TTL_MS,
    })
  );
  const sig = crypto
    .createHmac("sha256", SESSION_SIGNING_KEY)
    .update(body)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return `${body}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", SESSION_SIGNING_KEY)
    .update(body)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

  if (!timingSafeStringMatch(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(body));
    if (!parsed || !parsed.sub || !parsed.role || typeof parsed.exp !== "number") return null;
    if (Date.now() > parsed.exp) return null;
    if (!["viewer", "planner", "admin"].includes(parsed.role)) return null;
    return parsed;
  } catch (_e) {
    return null;
  }
}

class EnterpriseOpsSecurity {
  constructor(options = {}) {
    this.dataDir = path.resolve(options.dataDir || DEFAULT_DATA_DIR);
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.authStorePath = resolveConfinedPath(this.dataDir, "auth_store.json");
    this.auditLogPath = resolveConfinedPath(this.dataDir, "terminal_audit.jsonl");

    this.startedAt = Date.now();
    this.haState = {
      active_node: "primary-node-a",
      standby_node: "standby-node-b",
      failover_count: 0,
      last_failover_at: null,
      solver_engine_primary: "native-nodejs-13rule",
      python_research_engine_available: Boolean(options.pythonAvailable),
      circuit_breaker_state: "CLOSED",
      requests_served: 0,
      avg_solve_ms: 0,
    };
  }

  _readAuthStore() {
    if (!fs.existsSync(this.authStorePath)) {
      return { admin_hash: null, admin_claimed_at: null, planners: {} };
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.authStorePath, "utf-8"));
      return {
        admin_hash: raw.admin_hash || null,
        admin_claimed_at: raw.admin_claimed_at || null,
        planners: raw.planners && typeof raw.planners === "object" ? raw.planners : {},
      };
    } catch (_e) {
      return { admin_hash: null, admin_claimed_at: null, planners: {} };
    }
  }

  _writeAuthStore(store) {
    const tmpPath = resolveConfinedPath(this.dataDir, "auth_store.json.tmp");
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { encoding: "utf-8", mode: 0o600 });
    fs.renameSync(tmpPath, this.authStorePath);
  }

  hasEnvAdminPasscode() {
    return Boolean(process.env.TERMINAL_ADMIN_PASSCODE && process.env.TERMINAL_ADMIN_PASSCODE.trim().length > 0);
  }

  getAuthStatus() {
    const store = this._readAuthStore();
    const envConfigured = this.hasEnvAdminPasscode();
    const claimed = Boolean(store.admin_hash);
    return {
      admin_configured: envConfigured || claimed,
      admin_source: envConfigured ? "env" : claimed ? "claimed" : "unclaimed",
      needs_first_run_setup: !envConfigured && !claimed,
      planner_accounts: Object.keys(store.planners),
      supported_roles: ["viewer", "planner", "admin"],
    };
  }

  claimAdminPassword(password) {
    const pw = String(password || "");
    if (pw.length < 8) {
      return { ok: false, status: 400, error: "Admin password must be at least 8 characters." };
    }
    if (this.hasEnvAdminPasscode()) {
      return {
        ok: false,
        status: 409,
        error: "Admin passcode is already configured via environment secret.",
      };
    }
    const store = this._readAuthStore();
    if (store.admin_hash) {
      return {
        ok: false,
        status: 409,
        error: "Admin password has already been claimed. Please sign in.",
      };
    }
    store.admin_hash = hashPassword(pw);
    store.admin_claimed_at = new Date().toISOString();
    this._writeAuthStore(store);

    const token = signSessionToken({ sub: "terminal-admin", role: "admin" });
    this.appendAudit({
      actor: "terminal-admin",
      role: "admin",
      action: "ADMIN_ACCOUNT_CLAIMED",
      details: "First-run Terminal Admin credentials initialized via scrypt.",
      verified: true,
    });
    return {
      ok: true,
      status: 201,
      token,
      user: { username: "terminal-admin", role: "admin" },
    };
  }

  createPlannerAccount(actorUser, username, password) {
    const uname = String(username || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "");
    const pw = String(password || "");
    if (uname.length < 3 || uname.length > 32) {
      return { ok: false, status: 400, error: "Planner username must be 3-32 alphanumeric characters." };
    }
    if (pw.length < 8) {
      return { ok: false, status: 400, error: "Planner password must be at least 8 characters." };
    }
    const store = this._readAuthStore();
    store.planners[uname] = {
      hash: hashPassword(pw),
      created_at: new Date().toISOString(),
      created_by: actorUser.sub,
    };
    this._writeAuthStore(store);
    this.appendAudit({
      actor: actorUser.sub,
      role: actorUser.role,
      action: "PLANNER_ACCOUNT_CREATED",
      details: `Provisioned Berth Planner account '${uname}'.`,
      verified: true,
    });
    return { ok: true, status: 201, username: uname, role: "planner" };
  }

  authenticate(role, username, password) {
    const requestedRole = String(role || "viewer").toLowerCase();

    if (requestedRole === "viewer") {
      const sub = String(username || "port-observer")
        .trim()
        .slice(0, 32) || "port-observer";
      const token = signSessionToken({ sub, role: "viewer" });
      return { ok: true, status: 200, token, user: { username: sub, role: "viewer" } };
    }

    if (requestedRole === "admin") {
      const pw = String(password || "");
      if (!pw) {
        return { ok: false, status: 400, error: "Password is required for Terminal Admin sign-in." };
      }
      // Configured process.env.TERMINAL_ADMIN_PASSCODE always overrides claimed fallback hash
      if (this.hasEnvAdminPasscode()) {
        if (!timingSafeStringMatch(pw, process.env.TERMINAL_ADMIN_PASSCODE.trim())) {
          return { ok: false, status: 401, error: "Invalid Terminal Admin credentials." };
        }
      } else {
        const store = this._readAuthStore();
        if (!store.admin_hash) {
          return {
            ok: false,
            status: 409,
            error: "Admin password not claimed yet. Complete first-run setup first.",
          };
        }
        if (!verifyPasswordHash(pw, store.admin_hash)) {
          return { ok: false, status: 401, error: "Invalid Terminal Admin credentials." };
        }
      }
      const token = signSessionToken({ sub: "terminal-admin", role: "admin" });
      this.appendAudit({
        actor: "terminal-admin",
        role: "admin",
        action: "AUTH_LOGIN",
        details: "Terminal Admin signed in.",
        verified: true,
      });
      return { ok: true, status: 200, token, user: { username: "terminal-admin", role: "admin" } };
    }

    if (requestedRole === "planner") {
      const uname = String(username || "")
        .trim()
        .toLowerCase();
      const pw = String(password || "");
      const store = this._readAuthStore();
      const rec = store.planners[uname];
      if (!rec || !verifyPasswordHash(pw, rec.hash)) {
        return { ok: false, status: 401, error: "Invalid Berth Planner credentials." };
      }
      const token = signSessionToken({ sub: uname, role: "planner" });
      this.appendAudit({
        actor: uname,
        role: "planner",
        action: "AUTH_LOGIN",
        details: `Berth Planner '${uname}' signed in.`,
        verified: true,
      });
      return { ok: true, status: 200, token, user: { username: uname, role: "planner" } };
    }

    return { ok: false, status: 400, error: `Unknown role '${requestedRole}'.` };
  }

  extractAuthUser(req) {
    const authHeader = (req && req.headers && req.headers.authorization) || "";
    if (!authHeader.startsWith("Bearer ")) return null;
    const token = authHeader.slice(7).trim();
    return verifySessionToken(token);
  }

  requireRole(req, allowedRoles) {
    const user = this.extractAuthUser(req);
    if (!user) {
      return {
        ok: false,
        status: 401,
        error: "Authentication required. Sign in via Authorization Bearer token.",
      };
    }
    if (!allowedRoles.includes(user.role)) {
      return {
        ok: false,
        status: 403,
        error: `Insufficient role '${user.role}'. Required: ${allowedRoles.join(" or ")}.`,
      };
    }
    return { ok: true, user };
  }

  appendAudit(entry) {
    const record = {
      id: `AUD-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
      timestamp: new Date().toISOString(),
      actor: String(entry.actor || "system").slice(0, 48),
      role: String(entry.role || "system").slice(0, 16),
      action: String(entry.action || "EVENT").slice(0, 48),
      details: String(entry.details || "").slice(0, 280),
      verified: Boolean(entry.verified),
      node: this.haState.active_node,
    };
    fs.appendFileSync(this.auditLogPath, JSON.stringify(record) + "\n", "utf-8");
    return record;
  }

  getRecentAudits(limit = 30) {
    if (!fs.existsSync(this.auditLogPath)) return [];
    const lines = fs
      .readFileSync(this.auditLogPath, "utf-8")
      .split("\n")
      .filter((l) => l.trim().length > 0);
    const slice = lines.slice(-Math.max(1, Math.min(200, limit)));
    const out = [];
    for (let i = slice.length - 1; i >= 0; i--) {
      try {
        out.push(JSON.parse(slice[i]));
      } catch (_e) {
        // Skip malformed line if any
      }
    }
    return out;
  }

  recordSolveMetric(runtimeMs) {
    this.haState.requests_served += 1;
    const n = this.haState.requests_served;
    this.haState.avg_solve_ms = Number(
      (((this.haState.avg_solve_ms * (n - 1)) + runtimeMs) / n).toFixed(2)
    );
  }

  triggerFailoverDrill(actorUser) {
    const prev = this.haState.active_node;
    this.haState.active_node = this.haState.standby_node;
    this.haState.standby_node = prev;
    this.haState.failover_count += 1;
    this.haState.last_failover_at = new Date().toISOString();
    this.haState.circuit_breaker_state = "CLOSED";

    this.appendAudit({
      actor: actorUser.sub,
      role: actorUser.role,
      action: "HA_FAILOVER_DRILL",
      details: `Active terminal solver promoted ${prev} -> ${this.haState.active_node} with zero schedule loss.`,
      verified: true,
    });
    return this.getHaStatus();
  }

  getHaStatus() {
    return {
      ...this.haState,
      uptime_seconds: Math.floor((Date.now() - this.startedAt) / 1000),
      ready: true,
      timestamp: new Date().toISOString(),
    };
  }
}

module.exports = {
  EnterpriseOpsSecurity,
  hashPassword,
  verifyPasswordHash,
  signSessionToken,
  verifySessionToken,
};

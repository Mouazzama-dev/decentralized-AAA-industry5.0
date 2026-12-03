/*
 * Admin-token guard.
 *
 * Protects privileged endpoints (/api/identity/approve, /api/permit/issue and the
 * batch recover/acknowledge/discard endpoints) with a shared Keystone admin token.
 *
 * Behaviour (per team decision — "enforce only if token set"):
 *   • KEYSTONE_ADMIN_TOKEN unset  → guard is DISABLED (local-dev). A one-time
 *     startup warning is logged from server.js; requests pass through.
 *   • KEYSTONE_ADMIN_TOKEN set    → the request MUST present a matching token in
 *     either  Authorization: Bearer <token>  or  X-Keystone-Admin-Token: <token>.
 *     Otherwise 401.
 *
 * The comparison is constant-time to avoid leaking the token via timing.
 *
 * TODO (Phase 3): swap the shared-secret check for real validation of a Keystone
 * admin token against Keystone. This middleware is the seam for that change.
 */

import crypto from "crypto";

const extractToken = (req) => {
    const auth = req.get("authorization") || req.get("Authorization");
    if (auth && auth.toLowerCase().startsWith("bearer ")) {
        return auth.slice(7).trim();
    }
    const header = req.get("x-keystone-admin-token");
    return header ? header.trim() : null;
};

// Constant-time string compare that never throws on length mismatch.
const safeEqual = (a, b) => {
    const bufA = Buffer.from(String(a));
    const bufB = Buffer.from(String(b));
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
};

export const requireAdminToken = (req, res, next) => {
    const expected = process.env.KEYSTONE_ADMIN_TOKEN;

    // Guard disabled when no token is configured (dev mode). server.js warns at startup.
    if (!expected) return next();

    const provided = extractToken(req);
    if (!provided || !safeEqual(provided, expected)) {
        return res.status(401).json({
            error:
                "Admin token required. Provide it as 'Authorization: Bearer <token>' " +
                "or 'X-Keystone-Admin-Token: <token>'."
        });
    }

    return next();
};

export default requireAdminToken;

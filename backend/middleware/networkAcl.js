import { AUTHZ_ALLOWED_CIDRS } from "../config/env.js";

/*
 * Network ACL for the IoTronic authorization endpoint (spec item 5 security:
 * "Only our network may call item 5").
 *
 * Behaviour (consistent with the admin-token guard — enforce only if configured):
 *   • AUTHZ_ALLOWED_CIDRS empty  → allow all (local dev). A startup warning is
 *     logged from server.js.
 *   • AUTHZ_ALLOWED_CIDRS set    → only source IPs inside one of the listed IPv4
 *     CIDRs / exact IPs may call; everyone else gets 403.
 *
 * IPv4 only (the IoTronic/Keystone network is IPv4). IPv6-mapped IPv4 addresses
 * (::ffff:a.b.c.d) are unwrapped. A non-IPv4 client with a configured allowlist
 * is denied.
 */

const ipv4ToInt = (ip) => {
    const parts = ip.split(".");
    if (parts.length !== 4) return null;
    let n = 0;
    for (const p of parts) {
        const o = Number(p);
        if (!Number.isInteger(o) || o < 0 || o > 255) return null;
        n = (n << 8) | o;
    }
    return n >>> 0;
};

// Match an IPv4 string against "a.b.c.d" (exact) or "a.b.c.d/len" (CIDR).
const matchCidr = (ip, cidr) => {
    const ipInt = ipv4ToInt(ip);
    if (ipInt === null) return false;

    const [base, lenStr] = cidr.split("/");
    const baseInt = ipv4ToInt(base);
    if (baseInt === null) return false;

    const len = lenStr === undefined ? 32 : Number(lenStr);
    if (!Number.isInteger(len) || len < 0 || len > 32) return false;

    if (len === 0) return true;
    const mask = len === 32 ? 0xffffffff : (~((1 << (32 - len)) - 1)) >>> 0;
    return (ipInt & mask) === (baseInt & mask);
};

const normalize = (ip) => {
    if (!ip) return "";
    // Unwrap IPv6-mapped IPv4, e.g. ::ffff:10.0.0.5
    const m = ip.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    return m ? m[1] : ip;
};

export const clientIp = (req) =>
    normalize(req.ip || req.socket?.remoteAddress || "");

export const requireAllowedNetwork = (req, res, next) => {
    // Not configured => allow (dev). server.js warns at startup.
    if (AUTHZ_ALLOWED_CIDRS.length === 0) return next();

    const ip = clientIp(req);
    if (ip && AUTHZ_ALLOWED_CIDRS.some((cidr) => matchCidr(ip, cidr))) {
        return next();
    }

    return res.status(403).json({
        error: "Forbidden: caller not in the allowed network."
    });
};

export default requireAllowedNetwork;

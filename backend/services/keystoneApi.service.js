import {
    KEYSTONE_AUTH_URL,
    KEYSTONE_SVC_USERNAME,
    KEYSTONE_SVC_PASSWORD,
    KEYSTONE_SVC_PROJECT,
    KEYSTONE_SVC_USER_DOMAIN,
    KEYSTONE_SVC_PROJECT_DOMAIN
} from "../config/env.js";

/*
 * Keystone API client   (Mohsen fix 6)
 * ------------------------------------
 * Uses a Keystone service account to:
 *   - resolve role ID -> name dynamically via GET /v3/roles (IDs differ per
 *     install, so no fixed list), and
 *   - provide the reconcile source via GET /v3/role_assignments.
 *
 * Entirely dormant until KEYSTONE_AUTH_URL (+ service creds) are set — every
 * exported function no-ops/returns null so the gateway runs the same locally.
 * Untested against a live Keystone yet (needs the service account from Mohsen);
 * follows the standard Keystone v3 password-auth + API shapes.
 */

const base = KEYSTONE_AUTH_URL.replace(/\/+$/, ""); // e.g. http://keystone:5000/v3
const ROLE_TTL_MS = 10 * 60 * 1000;

let token = null;
let tokenExpiresAt = 0;
let roleMap = null;          // { roleId: roleName }
let roleMapAt = 0;

export const isKeystoneApiConfigured = () =>
    Boolean(base && KEYSTONE_SVC_USERNAME && KEYSTONE_SVC_PASSWORD && KEYSTONE_SVC_PROJECT);

// Fetch (or reuse) a project-scoped token.
const getToken = async () => {
    if (token && Date.now() < tokenExpiresAt - 30000) return token;

    const body = {
        auth: {
            identity: {
                methods: ["password"],
                password: {
                    user: {
                        name: KEYSTONE_SVC_USERNAME,
                        domain: { name: KEYSTONE_SVC_USER_DOMAIN },
                        password: KEYSTONE_SVC_PASSWORD
                    }
                }
            },
            scope: {
                project: {
                    name: KEYSTONE_SVC_PROJECT,
                    domain: { name: KEYSTONE_SVC_PROJECT_DOMAIN }
                }
            }
        }
    };

    const res = await fetch(`${base}/auth/tokens`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(`Keystone auth failed: ${res.status}`);

    token = res.headers.get("X-Subject-Token");
    const data = await res.json().catch(() => ({}));
    tokenExpiresAt = data?.token?.expires_at
        ? Date.parse(data.token.expires_at)
        : Date.now() + 30 * 60 * 1000;
    return token;
};

const apiGet = async (path) => {
    const t = await getToken();
    const res = await fetch(`${base}${path}`, { headers: { "X-Auth-Token": t } });
    if (!res.ok) throw new Error(`Keystone GET ${path} failed: ${res.status}`);
    return res.json();
};

// role ID -> name map (cached), from GET /v3/roles.
export const getRoleIdNameMap = async () => {
    if (roleMap && Date.now() - roleMapAt < ROLE_TTL_MS) return roleMap;
    const data = await apiGet("/roles");
    roleMap = Object.fromEntries((data.roles || []).map((r) => [r.id, r.name]));
    roleMapAt = Date.now();
    return roleMap;
};

// Resolve one role ID to its name, or null if unknown / API not configured.
export const resolveRoleNameApi = async (roleId) => {
    if (!isKeystoneApiConfigured()) return null;
    try {
        const map = await getRoleIdNameMap();
        return map[roleId] || null;
    } catch (err) {
        console.warn(`[keystoneApi] role resolve failed: ${err.message}`);
        return null;
    }
};

// Current role assignments as [{ keystoneUserId, projectId, role(name) }].
// Returns null if the API is not configured (reconcile then skips).
export const fetchRoleAssignmentsApi = async () => {
    if (!isKeystoneApiConfigured()) return null;
    const [assignmentsData, map] = await Promise.all([
        apiGet("/role_assignments"),
        getRoleIdNameMap()
    ]);
    const out = [];
    for (const a of assignmentsData.role_assignments || []) {
        const keystoneUserId = a.user?.id;
        const projectId = a.scope?.project?.id;
        const roleName = map[a.role?.id];
        if (keystoneUserId && projectId && roleName) {
            out.push({ keystoneUserId, projectId, role: roleName });
        }
    }
    return out;
};

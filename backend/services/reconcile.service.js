import { listPermits, issuePermit, revokePermit } from "./keystonePermit.service.js";
import { fetchRoleAssignmentsApi } from "./keystoneApi.service.js";

/*
 * Nightly reconcile   (spec item 6)
 * ---------------------------------
 * "Every night, compare Keystone roles with your permits and fix any difference."
 *
 * Immediate revocation on role removal is already handled by the CADF
 * role_assignment.deleted event; this is the safety-net that catches drift from
 * missed/rearranged notifications, in BOTH directions:
 *   - a permit we hold that Keystone no longer backs  -> revoke
 *   - a Keystone assignment we are missing            -> issue
 *
 * The diff logic is pure and testable. The authoritative source of Keystone's
 * current assignments is fetched via fetchKeystoneRoleAssignments(), which is a
 * placeholder until Keystone API access is wired (see TODO).
 */

const keyOf = (userId, projectId, role) => `${userId}|${projectId}|${role}`;

/*
 * Reconcile against a snapshot of Keystone's ACTIVE role assignments.
 * assignments: [{ keystoneUserId, projectId, role }]  (role already name-resolved)
 * Returns a summary of what changed.
 */
export const reconcilePermits = async (assignments = []) => {
    const desired = new Map();
    for (const a of assignments) {
        if (!a?.keystoneUserId || !a?.projectId || !a?.role) continue;
        desired.set(keyOf(a.keystoneUserId, a.projectId, a.role), a);
    }

    const active = await listPermits({ status: "active" });
    const activeKeys = new Set(
        active.map((p) => keyOf(p.keystoneUserId, p.projectId, p.role))
    );

    let revoked = 0;
    let issued = 0;

    // Revoke permits no longer backed by a Keystone assignment.
    for (const p of active) {
        const k = keyOf(p.keystoneUserId, p.projectId, p.role);
        if (!desired.has(k)) {
            await revokePermit({
                keystoneUserId: p.keystoneUserId,
                projectId: p.projectId,
                role: p.role,
                reason: "reconcile.not_in_keystone"
            });
            revoked++;
        }
    }

    // Issue permits for Keystone assignments we are missing.
    for (const [k, a] of desired) {
        if (!activeKeys.has(k)) {
            try {
                await issuePermit({
                    keystoneUserId: a.keystoneUserId,
                    projectId: a.projectId,
                    role: a.role
                });
                issued++;
            } catch (err) {
                console.warn(`[reconcile] could not issue ${k}: ${err.message}`);
            }
        }
    }

    return { keystoneDesired: desired.size, activeBefore: active.length, revoked, issued };
};

/*
 * Fetch Keystone's current role assignments via the Keystone API service account
 * (Mohsen fix 6): GET /v3/role_assignments with role IDs resolved through
 * GET /v3/roles. Returns null when the Keystone API is not configured, so the
 * scheduler safely skips.
 */
export const fetchKeystoneRoleAssignments = async () => {
    return fetchRoleAssignmentsApi();
};

/*
 * Run a reconcile: use a provided snapshot (tests/manual trigger) or fetch from
 * Keystone. Skips cleanly when no source is available.
 */
export const runReconcile = async (providedAssignments = null) => {
    const assignments = providedAssignments ?? (await fetchKeystoneRoleAssignments());

    if (!assignments) {
        console.warn(
            "[reconcile] Keystone role source not configured — skipping nightly " +
            "reconcile (immediate CADF revocation remains active)."
        );
        return { skipped: true };
    }

    const summary = await reconcilePermits(assignments);
    console.log(
        `[reconcile] done — desired=${summary.keystoneDesired} ` +
        `revoked=${summary.revoked} issued=${summary.issued}`
    );
    return summary;
};

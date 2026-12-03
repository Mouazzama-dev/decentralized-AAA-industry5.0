import { runReconcile } from "../services/reconcile.service.js";
import { RECONCILE_HOUR } from "../config/env.js";

/*
 * Nightly reconcile scheduler   (spec item 6)
 * Runs runReconcile() once a day at RECONCILE_HOUR (server local time).
 */

const msUntilNextHour = (hour) => {
    const now = new Date();
    const next = new Date(now);
    next.setHours(hour, 0, 0, 0);
    if (next <= now) next.setDate(next.getDate() + 1);
    return next - now;
};

const safeRun = async () => {
    try {
        await runReconcile();
    } catch (err) {
        console.error("[reconcile] run error:", err.message);
    }
};

export const startReconcileWorker = () => {
    const delay = msUntilNextHour(RECONCILE_HOUR);
    setTimeout(() => {
        safeRun();
        setInterval(safeRun, 24 * 60 * 60 * 1000).unref();
    }, delay).unref();

    console.log(
        `[reconcile] scheduled daily at ${RECONCILE_HOUR}:00 ` +
        `(first run in ${Math.round(delay / 60000)} min)`
    );
};

import express from "express";
import cors from "cors";

import healthRoutes from "./routes/health.routes.js";
import identityRoutes from "./routes/identity.routes.js";
// import testRoutes from "./routes/test.routes.js";
import permitRoutes from "./routes/permit.routes.js";
import authorizationRoutes from "./routes/authorization.routes.js";
import auditRoutes from "./routes/audit.routes.js";
import batchRoutes from "./routes/batch.routes.js";
import actionRoutes from "./routes/action.routes.js";
import factoryRegistryRoutes from "./routes/factoryRegistry.routes.js";



const app = express();


app.use(cors());

app.use(express.json());


// Health/readiness probe (no /api prefix — spec item 1: GET /health)
app.use("/health", healthRoutes);


// Test route
// app.use(
//     "/api/test",
//     testRoutes
// );


// Identity routes
app.use(
    "/api/identity",
    identityRoutes
);

//Permit issuande and verification routes
app.use(
    "/api/permit",
    permitRoutes
);
//Authorization routes
app.use(
    "/api/authorization",
    authorizationRoutes
);
//Audit routes
app.use(
    "/api/audit",
    auditRoutes
);


app.use(
    "/api/batch",
    batchRoutes
);

// Combined action endpoint: authorization check → audit event (the full AAA chain)
app.use(
    "/api/action",
    actionRoutes
);

// C3: FactoryRegistry — on-chain factory directory (register + lookup)
app.use(
    "/api/factory",
    factoryRegistryRoutes
);

export default app;
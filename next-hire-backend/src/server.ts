import path from "path";
import { shapeResponse } from "./middleware/shapeResponse";
import express, { type RequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import compression from "compression";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";

import { closeDatabases, DATABASES, inDatabase } from "./config/database";
import { appOrigins, isAppOrigin } from "./utils/appUrl";
import { loggedUrl } from "./utils/loggedUrl";
import { logger } from "./utils/logger";
import { errorHandler } from "./middleware/errorHandler";
import { notFoundHandler } from "./middleware/notFoundHandler";
import { apiLimiter } from "./middleware/rateLimits";
import { isValidLocalLink } from "./services/storageService";
import { assertJwtConfig } from "./utils/jwt";
import { findMissingColumns, prepareDatabases } from "./migrations";
import { renewSecrets } from "./automations/renewSecrets";
import { startEngine, stopEngine } from "./automations/engine";
import { startRecording } from "./automations/recorder";
import { settleCompanies } from "./services/companyRecords";
import { logSetupLink } from "./services/team/firstAdministrator";
import { startFollowingInterviews } from "./services/calendar/interviews";

// Routes
import { API } from "./routes";
import { uploadsRoot } from "./config/uploads";

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5001;
const API_VERSION = process.env.API_VERSION || "v1";

// Trust the App Runner load balancer's X-Forwarded-For header so req.ip is
// the real client IP. Without this, every request appears to come from the
// load balancer's address, so express-rate-limit pools ALL users into a
// single shared bucket - exhausting it quickly and causing spurious
// "Too many requests" errors (e.g. on login) for unrelated users.
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

// Middleware
// Document previews (Job/Candidate/etc. "View" action) embed the resolved
// file URL in an <iframe> on the frontend's origin. Helmet's default CSP
// ships "frame-ancestors 'self'", which blocks exactly that - the frontend
// (a different origin from this API) can never frame anything served here,
// breaking PDF/image preview for locally-stored documents (S3-hosted ones
// aren't affected since the iframe points at S3, not this API). Widen
// frame-ancestors to the same origins already trusted for CORS below.
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        "frame-ancestors": ["'self'", ...appOrigins()],
      },
    },
  }),
);
app.use(
  cors({
    // Requests without an origin come from other servers and from health checks.
    origin: (origin, callback) =>
      !origin || isAppOrigin(origin)
        ? callback(null, true)
        : callback(Object.assign(new Error("Not allowed from this address"), { statusCode: 403 })),
    credentials: true,
  }),
);
app.use(compression() as unknown as RequestHandler);
morgan.token("url", (req) => loggedUrl(req as express.Request));
app.use(
  morgan(':remote-addr ":method :url" :status :res[content-length] :response-time ms ":user-agent"', {
    // AWS asks this every few seconds.
    skip: ({ url }, { statusCode }) => url === "/health" && statusCode < 400,
    stream: { write: (message) => logger.info(message.trim()) },
  }),
);
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(cookieParser());
app.use(apiLimiter);

// Profile pictures are public. Every other upload (résumés, contracts, job
// documents) needs a link signed by /files/resolve, which checks access first.
app.use("/uploads/avatars", express.static(path.join(uploadsRoot, "avatars")));
app.use(
  "/uploads/documents",
  (req, res, next) => {
    const filePath = `/uploads/documents${decodeURIComponent(req.path)}`;
    if (isValidLocalLink(filePath, req.query.expires, req.query.signature)) return next();
    res.status(403).json({ success: false, message: "This link has expired or is not valid." });
  },
  express.static(path.join(uploadsRoot, "documents")),
);

// Health check endpoint
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV,
  });
});

// API Routes
app.use(`/api/${API_VERSION}`, shapeResponse);
Object.entries(API).forEach(([path, { routes }]) => app.use(`/api/${API_VERSION}${path}`, routes));

// Error handling middleware
app.use(notFoundHandler);
app.use(errorHandler);

/**
 * While this version starts, the one before still takes requests, and it may
 * not know yet that every record has a company. By now it has stopped.
 */
const settleLater = () =>
  setTimeout(
    () =>
      DATABASES.forEach((database) =>
        inDatabase(database, settleCompanies).catch((error) =>
          logger.error(`Could not give the records in the ${database} database a company`, error),
        ),
      ),
    10 * 60_000,
  ).unref();

// Databases and server start
const startServer = async () => {
  try {
    assertJwtConfig();

    // Stops the start if a change fails: a deployment then keeps the previous
    // version running instead of serving errors from a half-updated database.
    await prepareDatabases(async () => {
      if (process.env.NODE_ENV !== "production") {
        const missing = await findMissingColumns();
        if (missing.length) {
          logger.error(`Columns without a migration (see src/migrations/index.ts): ${missing.join(", ")}`);
        }
      }
      await renewSecrets();
    });

    await inDatabase("live", logSetupLink);
    startRecording();
    startFollowingInterviews();
    startEngine();
    settleLater();

    // Start server
    app.listen(PORT, () => {
      logger.info(`Server is running on port ${PORT}`);
      logger.info(`Environment: ${process.env.NODE_ENV}`);
      logger.info(`API Version: ${API_VERSION}`);
    });
  } catch (error) {
    logger.error("Unable to start server:", error);
    process.exit(1);
  }
};

// Handle unhandled promise rejections
process.on("unhandledRejection", (err: Error) => {
  logger.error("Unhandled Promise Rejection:", err);
  process.exit(1);
});

// Handle uncaught exceptions
process.on("uncaughtException", (err: Error) => {
  logger.error("Uncaught Exception:", err);
  process.exit(1);
});

// Graceful shutdown
process.on("SIGTERM", async () => {
  logger.info("SIGTERM received. Shutting down gracefully...");
  // Whatever is still busy by then is picked up after the restart.
  setTimeout(() => process.exit(0), 10_000).unref();
  stopEngine();
  await closeDatabases();
  process.exit(0);
});

startServer();

export default app;

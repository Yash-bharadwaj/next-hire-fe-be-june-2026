import { Sequelize, Transaction } from "sequelize";
import dotenv from "dotenv";
import { logger } from "../utils/logger";

dotenv.config();

// Use PostgreSQL (e.g. the AWS RDS instance) whenever DB_HOST is configured,
// SQLite otherwise. This lets local dev point at the same Postgres database
// as production without flipping NODE_ENV (which also gates CORS/logging).
const usePostgres = !!process.env.DB_HOST;

/**
 * SQLite lets one connection write at a time. While others wait inside SQLite
 * they take up the few threads that the one writing needs too, so here they
 * give up soon and ask again (see `retry` below).
 */
const impatientSqlite = () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- only there without Postgres
  const sqlite = require("sqlite3") as typeof import("sqlite3");
  class Database extends sqlite.Database {
    constructor(file: string, mode: number, callback: (error: Error | null) => void) {
      super(file, mode, callback);
      this.configure("busyTimeout", 10);
    }

    /**
     * Sequelize asks for the types of the columns first, and doesn't notice when
     * that gives up: dates would then stay texts. So this one asks again itself.
     */
    all(sql: string, ...rest: unknown[]) {
      const callback = rest.at(-1);
      const ask = (left: number) =>
        super.all(sql, (error: (Error & { code?: string }) | null, rows: unknown[]) => {
          if (error?.code === "SQLITE_BUSY" && left > 0) setTimeout(ask, 10, left - 1);
          else (callback as (error: Error | null, rows: unknown[]) => void)(error, rows);
        });
      return sql.startsWith("PRAGMA table_info") ? ask(500) : super.all(sql, ...rest);
    }
  }
  return { ...sqlite, Database };
};

const sequelize = new Sequelize(
  usePostgres
    ? {
        // PostgreSQL configuration (RDS)
        database: process.env.DB_NAME!,
        username: process.env.DB_USERNAME!,
        password: process.env.DB_PASSWORD!,
        host: process.env.DB_HOST!,
        port: parseInt(process.env.DB_PORT || "5432"),
        dialect: "postgres",
        logging: false,
        dialectOptions: {
          ssl: {
            require: true,
            rejectUnauthorized: false,
          },
        },
        pool: {
          max: 10,
          min: 0,
          acquire: 30000,
          idle: 10000,
        },
        define: {
          timestamps: true,
          underscored: true,
          createdAt: "created_at",
          updatedAt: "updated_at",
        },
      }
    : {
        // SQLite configuration for local development
        dialect: "sqlite",
        dialectModule: impatientSqlite(),
        storage: process.env.SQLITE_FILE || "./database.sqlite",
        logging: (msg) => logger.debug(msg),
        // Waits for its turn to write from the start. A transaction that reads
        // first and then writes is refused at once when another is writing.
        transactionType: Transaction.TYPES.IMMEDIATE,
        retry: { match: [/SQLITE_BUSY/], max: 60, backoffBase: 10, backoffExponent: 1.08 },
        define: {
          timestamps: true,
          underscored: true,
          createdAt: "created_at",
          updatedAt: "updated_at",
        },
      },
);

export { sequelize };

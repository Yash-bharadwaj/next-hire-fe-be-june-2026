import { AsyncLocalStorage } from "node:async_hooks";
import { QueryTypes, Sequelize, Transaction, type Options } from "sequelize";
import dotenv from "dotenv";
import type { ConnectionManager, GetConnectionOptions } from "sequelize/types/dialects/abstract/connection-manager";
import { logger } from "../utils/logger";
import { acrossCompanies } from "./company";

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

/**
 * The app keeps two databases with the same tables: "live" for everybody's
 * work, and "demo" for the demo accounts and the records they show. Which of
 * them is used follows from who is asking, see access/databases.ts.
 *
 * With ONE_DATABASE=true everything is in one, such as in most of the tests.
 */
export type DatabaseName = "live" | "demo";
const isTogether = process.env.ONE_DATABASE === "true";
export const DATABASES: readonly DatabaseName[] = isTogether ? ["live"] : ["live", "demo"];
export const hasDemo = !isTogether;

/** The demo data has the database that was there first. */
const liveName = (name: string) => (isTogether ? name : `${name}_live`);
const liveFile = (file: string) => (isTogether || file === ":memory:" ? file : file.replace(/(\.\w+)?$/, "-live$1"));

const nameOf = (database: DatabaseName) =>
  database === "live" ? liveName(process.env.DB_NAME!) : process.env.DB_NAME!;
const fileOf = (database: DatabaseName) => {
  const file = process.env.SQLITE_FILE || "./database.sqlite";
  return database === "live" ? liveFile(file) : file;
};

const define = { timestamps: true, underscored: true, createdAt: "created_at", updatedAt: "updated_at" };

/**
 * What is done inside a transaction can also look something up outside of it.
 * If transactions could take all connections, each would then wait for the
 * others. So they have a few of their own, and the rest is always free again.
 */
const MOST_QUERIES = 8;
const MOST_TRANSACTIONS = 5;

const optionsFor = (database: DatabaseName, max = MOST_QUERIES): Options =>
  usePostgres
    ? {
        // PostgreSQL configuration (RDS)
        database: nameOf(database),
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
          max,
          min: 0,
          acquire: 30000,
          idle: 10000,
        },
        define,
      }
    : {
        // SQLite configuration for local development
        dialect: "sqlite",
        dialectModule: impatientSqlite(),
        storage: fileOf(database),
        logging: (msg) => logger.debug(msg),
        // Waits for its turn to write from the start. A transaction that reads
        // first and then writes is refused at once when another is writing.
        transactionType: Transaction.TYPES.IMMEDIATE,
        retry: { match: [/SQLITE_BUSY/], max: 60, backoffBase: 10, backoffExponent: 1.08 },
        define,
      };

/** Holds all models. They are the same for both databases: the connection decides which one a query goes to. */
const sequelize = new Sequelize(optionsFor(hasDemo ? "demo" : "live"));

const chosen = new AsyncLocalStorage<DatabaseName>();

/** Runs this, and all that follows from it, on one of the databases. Each has its own companies, so none is chosen yet. */
export const inDatabase = <Result>(database: DatabaseName, work: () => Result): Result =>
  chosen.run(isTogether ? "live" : database, () => acrossCompanies(work));

/** Refuses instead of guessing, so that a forgotten choice can never mix the two. */
export const currentDatabase = (): DatabaseName => {
  const database = chosen.getStore();
  if (!database) throw new Error("No database is chosen here. Run this inside inDatabase");
  return database;
};

/** Something that is kept in memory, separately for each database. */
export const perDatabase = <Value>(make: () => Value): (() => Value) => {
  const kept = Object.fromEntries(DATABASES.map((database) => [database, make()])) as Record<DatabaseName, Value>;
  return () => kept[currentDatabase()];
};

type Connections = Pick<ConnectionManager, "getConnection" | "releaseConnection" | "destroyConnection">;

/** Further connections, which use nothing else of the instance that holds them. */
const others: Sequelize[] = [];
const connectTo = (options: Options): Connections => {
  const other = new Sequelize(options);
  others.push(other);
  return other.connectionManager;
};

/** Lets every query and transaction take its connection from the chosen database, and give it back there. */
const connectToChosen = () => {
  const manager = sequelize.connectionManager;
  const own: Connections = {
    getConnection: manager.getConnection.bind(manager),
    releaseConnection: manager.releaseConnection.bind(manager),
    destroyConnection: manager.destroyConnection.bind(manager),
  };
  const openFor = (database: DatabaseName, queries: Connections) => ({
    queries,
    // SQLite gives every transaction a connection of its own anyway.
    transactions: usePostgres ? connectTo(optionsFor(database, MOST_TRANSACTIONS)) : queries,
  });
  const live = openFor("live", hasDemo ? connectTo(optionsFor("live")) : own);
  const connections = { live, demo: hasDemo ? openFor("demo", own) : live };

  const origin = new WeakMap<object, Connections>();
  manager.getConnection = async (options: GetConnectionOptions & { uuid?: string }) => {
    const { queries, transactions } = connections[currentDatabase()];
    // Only a transaction says for whom the connection is.
    const from = options.uuid ? transactions : queries;
    const connection = await from.getConnection(options);
    origin.set(connection, from);
    return connection;
  };
  manager.releaseConnection = (connection) => origin.get(connection)!.releaseConnection(connection);
  manager.destroyConnection = (connection) => origin.get(connection)!.destroyConnection(connection);
};
connectToChosen();

/** Makes the live database when this server doesn't have it yet. SQLite makes its files itself. */
export const createMissingDatabase = async () => {
  if (!usePostgres || !hasDemo) return;
  const name = nameOf("live");
  const isThere = async () =>
    (
      await sequelize.query("SELECT 1 FROM pg_database WHERE datname = :name", {
        replacements: { name },
        type: QueryTypes.SELECT,
      })
    ).length > 0;
  await inDatabase("demo", async () => {
    if (await isThere()) return;
    try {
      await sequelize.query(`CREATE DATABASE "${name}"`);
      logger.info(`Created the database ${name}`);
    } catch (error) {
      // Another server that started at the same moment was first.
      if (!(await isThere())) throw error;
    }
  });
};

export const closeDatabases = async () => {
  await Promise.all([sequelize, ...others].map((one) => one.close()));
};

export { sequelize };

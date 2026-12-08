import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { realpathSync, renameSync, statSync, unlinkSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import nextEnv from "@next/env";
import { createPrisma } from "../lib/prisma.ts";

nextEnv.loadEnvConfig(process.cwd());

class BackupError extends Error {}

function connect(value, local) {
  let url;
  try { url = new URL(value); } catch { throw new BackupError("PostgreSQL connection settings are missing"); }
  if (!["postgresql:", "postgres:"].includes(url.protocol) || !url.username || !url.pathname.slice(1)) throw new BackupError("Invalid PostgreSQL settings");
  const loopback = ["127.0.0.1", "[::1]"].includes(url.hostname);
  const neon = url.hostname.endsWith(".neon.tech") && !url.hostname.split(".")[0].endsWith("-pooler");
  if (local ? !loopback : !neon) throw new BackupError(local ? "Restore requires a numeric loopback PostgreSQL host" : "Dump requires a direct Neon endpoint");
  const name = decodeURIComponent(url.pathname.slice(1));
  if (!/^[a-zA-Z0-9_.-]+$/.test(name) || (local && ["postgres", "template0", "template1"].includes(name))) throw new BackupError("Choose a dedicated PostgreSQL database");
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith("PG")));
  const settings = { ...env, PGHOST: url.hostname.replace(/^\[|\]$/g, ""), PGPORT: url.port || "5432",
    PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: name,
    PGCONNECT_TIMEOUT: "15", PGSSLMODE: local ? "disable" : "verify-full",
    ...(local ? {} : { PGSSLROOTCERT: "system" }),
  };
  url.search = new URLSearchParams({ sslmode: settings.PGSSLMODE }).toString();
  url.hash = "";
  return { settings, db: createPrisma(url.toString()) };
}

function outsideRepository(path) {
  const repo = realpathSync(process.cwd());
  const target = realpathSync(resolve(path));
  const difference = relative(repo, target);
  if (!difference || (!isAbsolute(difference) && !/^\.\.(?:[\\/]|$)/.test(difference))) throw new BackupError("Use a backup location outside the repository");
  return target;
}

function pg(tool, args, env, capture = false) {
  const result = spawnSync(tool, args, { env, encoding: "utf8", windowsHide: true,
    stdio: ["ignore", capture ? "pipe" : "ignore", "ignore"], timeout: 15 * 60 * 1000 });
  if (result.status !== 0) throw new BackupError(`${tool} failed. Check PostgreSQL tools and access.`);
  return (result.stdout ?? "").trim();
}

try {
  if (process.argv[2] === "dump") {
    const output = outsideRepository(process.env.QARJY_BACKUP_DIR || ".");
    const { db, settings } = connect(process.env.DATABASE_URL_UNPOOLED || process.env.DIRECT_URL, false);
    try {
      const clientVersion = Number(pg("pg_dump", ["--version"], settings, true).match(/PostgreSQL\) (\d+)/)?.[1]);
      const [row] = await db.$queryRaw`SELECT current_setting('server_version_num')::int AS version`;
      const serverVersion = Math.floor(Number(row?.version) / 10000);
      if (!Number.isFinite(clientVersion) || !serverVersion || clientVersion < serverVersion) throw new BackupError("pg_dump major version must be at least the server major version");
    } finally { await db.$disconnect(); }
    const filename = `qarjy-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}.dump`;
    const partial = join(output, filename + ".partial");
    try {
      pg("pg_dump", ["--no-password", "--format=custom", "--no-owner", "--no-privileges", "--file", partial], settings);
      pg("pg_restore", ["--list", partial], settings);
      renameSync(partial, join(output, filename));
    } finally { try { unlinkSync(partial); } catch { /* The completed archive has a separate name. */ } }
    console.log(`Verified archive created: ${filename}`);
  } else if (process.argv[2] === "restore") {
    const { db, settings } = connect(process.env.LOCAL_RESTORE_DATABASE_URL, true);
    const archive = outsideRepository(process.argv[3] || ".");
    if (!statSync(archive).isFile()) throw new BackupError("Pass a PostgreSQL archive file");
    pg("pg_restore", ["--list", archive], settings);
    try {
      const [row] = await db.$queryRaw`
        SELECT COUNT(*) AS count FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_%'
          AND c.relkind IN ('r','p','v','m','f','S')
      `;
      if (row?.count !== 0n) throw new BackupError("Restore requires an empty local database");
    } finally { await db.$disconnect(); }
    pg("pg_restore", ["--no-password", "--no-owner", "--no-privileges", "--exit-on-error", "--single-transaction", "--dbname", settings.PGDATABASE, archive], settings);
    console.log("Archive restored to local PostgreSQL");
  } else throw new BackupError("Choose dump or restore");
} catch (error) {
  const safe = error instanceof BackupError ? error.message : "Backup operation failed. Check paths, database access and installed PostgreSQL tools.";
  console.error(safe);
  process.exitCode = 1;
}

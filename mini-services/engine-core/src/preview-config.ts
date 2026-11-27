import { lstatSync, realpathSync } from "node:fs";
import { isAbsolute, join } from "node:path";

export function requirePreviewFixture(): string {
  const env = process.env;
  const required = {
    TH_PREVIEW_MODE: "1", TH_ENV: "public", NODE_ENV: "production",
    ENGINE_DEMO_TOKENS: "0", TH_ENGINE_HOST: "127.0.0.1",
    TH_PARTNER_WEBHOOK_PROVIDER: "disabled", TH_SEARCH_PROVIDER: "disabled",
    TH_MAIL_TRANSPORT: "disabled", TH_AI_PROVIDER: "disabled", TH_MAP_PROVIDER: "disabled",
    TH_SUBMISSION_MAIL_MODE: "local-dev",
  };
  for (const [name, value] of Object.entries(required)) {
    if (env[name] !== value) throw new Error("Protected preview requires " + name + "=" + value);
  }

  const dir = env.TH_PREVIEW_DATA_DIR;
  if (!dir || !isAbsolute(dir) || realpathSync(dir) !== dir) {
    throw new Error("Protected preview requires a canonical absolute fixture directory");
  }
  const directory = lstatSync(dir);
  const marker = lstatSync(join(dir, ".tickethive-synthetic-preview"));
  if (!directory.isDirectory() || (directory.mode & 0o077) || !marker.isFile() || marker.nlink !== 1) {
    throw new Error("Protected preview requires an owner-only, explicitly marked synthetic fixture directory");
  }

  const database = join(dir, "engine.sqlite");
  const mailbox = join(dir, "mail-outbox");
  if (env.TH_DB_PATH !== database || env.ENGINE_DB_PATH || env.TH_MAIL_OUTBOX_DIR !== mailbox) {
    throw new Error("Protected preview DB and outbox must be in the designated fixture directory");
  }
  for (const path of [database, database + "-wal", database + "-shm", mailbox]) {
    const entry = lstatSync(path, { throwIfNoEntry: false });
    if (entry && (entry.isSymbolicLink() || (path === mailbox ? !entry.isDirectory() : !entry.isFile() || entry.nlink !== 1))) {
      throw new Error("Protected preview has an invalid fixture DB or outbox path");
    }
  }
  return database;
}

import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { requirePreviewFixture } from "./preview-config";

/** Operator-only bootstrap of an expiring session in the synthetic fixture. */
export async function managePreviewSession(role: "staff" | "admin", action: "issue" | "revoke") {
  const fixture = requirePreviewFixture();
  if (!existsSync(fixture)) throw new Error("Start the protected preview engine to initialize its fixture first");
  const { db, now } = await import("./db");
  const { sessionTokenHash } = await import("./auth");
  const user = {
    id: "u_private_preview_" + role,
    email: role + "@tickethive-preview.example.invalid",
    name: role === "admin" ? "Preview Administrator" : "Preview Reviewer",
    role,
  };
  return db.transaction(() => {
    if (action === "issue") {
      db.run("INSERT INTO users (id,email,name,role,token) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
        [user.id, user.email, user.name, user.role, "disabled_" + randomBytes(24).toString("hex")]);
    }
    const existing = db.query("SELECT email, role FROM users WHERE id=?").get(user.id) as { email: string; role: string } | null;
    if (existing && (existing.email !== user.email || existing.role !== user.role)) {
      throw new Error("Synthetic preview identity conflicts with an existing fixture account");
    }
    const issuedAt = now();
    db.run("UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL", [issuedAt, user.id]);
    if (action === "revoke") return null;

    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    db.run("INSERT INTO sessions (id, token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?,?)",
      ["sess_" + randomBytes(9).toString("hex"), sessionTokenHash(token), user.id, issuedAt, expiresAt]);
    return { email: user.email, token, expiresAt };
  })();
}

if (import.meta.main) {
  const [action, role, ...extra] = process.argv.slice(2);
  if (extra.length || (action !== "issue" && action !== "revoke") || (role !== "staff" && role !== "admin")) {
    throw new Error("Usage: bun src/preview-session.ts <issue|revoke> <staff|admin>");
  }
  if (action === "issue" && !process.stdout.isTTY) throw new Error("Use an interactive secure terminal to issue a preview token");
  const session = await managePreviewSession(role, action);
  if (session) console.log("Synthetic account:", session.email, "\nAccess token:", session.token, "\nExpires:", session.expiresAt);
}

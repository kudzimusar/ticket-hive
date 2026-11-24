/**
 * build-twa.ts — the TicketHive TWA store build (the build half of V6/P2-S6,
 * founder GO 2026-11-24). Bubblewrap-class packaging, assembled by a
 * deterministic, committed, non-interactive script:
 *
 *   the live PWA origin -> a SIGNED APK wrapping it via
 *   com.google.androidbrowserhelper.trusted.LauncherActivity + the
 *   asset_statements meta-data + the deep-link intent filter, with the
 *   website-side /.well-known/assetlinks.json generated to carry the
 *   app certificate's SHA-256 fingerprint (the Digital Asset Links pair).
 *
 * Toolchain: Android build-tools 34 (aapt2/d8/zipalign/apksigner) + platform
 * android-34, downloaded once into mini-services/engine-core/data/android-tools
 * (persistent disk, untracked — re-fetched on recycle); deps
 * (androidbrowserhelper + androidx) resolved by walking the maven.google.com
 * POMs — the same dependency graph Bubblewrap's generated Gradle project
 * resolves. No Gradle, no interactive prompts: every step is a spawn we
 * assert. Re-runnable end to end from a fresh sandbox (the drill P2T1 calls
 * this same script to self-heal).
 *
 * REHEARSAL boundaries (the every-rail pattern):
 *   - origin: http://localhost:3000 (the sandbox app) — production swaps the
 *     domain when it lands owner-side (TICKETHIVE_PUBLIC_ORIGIN posture);
 *   - signing: the rehearsal keystore (PKCS12, generated once, kept under
 *     data/twa-build/) — production signs with the Play App Signing key
 *     (owner-side Play Console landing); assetlinks.json regenerates with the
 *     current rehearsal fingerprint so the pair always matches;
 *   - artifact: the APK (sideload/verify depth). The AAB for the Play upload
 *     assembles from the same config via Bubblewrap/Gradle on the owner-side
 *     machine (the runbook names the exact command) — nothing here ships to
 *     a store (the memo's standing rule).
 *
 * Run: bun platform/ops/twa/build-twa.ts [--force]
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

/* ---------------- the TWA config (the twa-manifest equivalent) ---------------- */

export const TWA_CONFIG = {
  packageId: "com.tickethive.app",
  appName: "TicketHive", // application label
  launcherName: "TicketHive", // activity label
  appVersion: "1.0.0",
  versionCode: 1,
  minSdk: 19,
  targetSdk: 34,
  /** REHEARSAL origin — production swaps to https://<the domain> owner-side. */
  origin: "http://localhost:3000",
  host: "localhost:3000",
  rootDep: { group: "com.google.androidbrowserhelper", artifact: "androidbrowserhelper", version: "2.5.0" },
  buildTools: "34",
  platform: "android-34",
} as const;

/* ---------------- paths (cwd-independent) ---------------- */

const HERE = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(HERE, "..", "..", "..");
const ENGINE_DATA = path.join(ROOT, "mini-services", "engine-core", "data");
const TOOLS = path.join(ENGINE_DATA, "android-tools");
const MAVEN_CACHE = path.join(TOOLS, "maven");
const BUILD = path.join(ENGINE_DATA, "twa-build");
const GEN = path.join(BUILD, "gen");
const KEYSTORE = path.join(BUILD, "rehearsal.keystore");
const APK_OUT = path.join(BUILD, "app-release.apk");
const ASSETLINKS_OUT = path.join(ROOT, "public", ".well-known", "assetlinks.json");
const ICON_SRC = path.join(ROOT, "public", "brand", "app-icon.png"); // true 512 PNG (make-pwa-icons.py)
const KEYPASS = "twa-rehearsal"; // rehearsal-only; production keys never in-tree

/** The app-side asset statement (what the APK declares about the website). */
const SITE_STATEMENT = JSON.stringify([
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "web", site: TWA_CONFIG.origin },
  },
]);

const FORCE = process.argv.includes("--force");

/* ---------------- plumbing ---------------- */

function log(msg: string) {
  console.log(`[twa] ${msg}`);
}

function sh(cmd: string, args: string[], opts: { cwd?: string } = {}): string {
  const res = spawnSync(cmd, args, { cwd: opts.cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) {
    throw new Error(
      `${cmd} ${args.join(" ")} failed (${res.status}):\n${(res.stderr ?? "").slice(0, 4000)}\n${(res.stdout ?? "").slice(0, 2000)}`,
    );
  }
  return res.stdout ?? "";
}

async function download(url: string, dest: string): Promise<void> {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return;
  log(`download ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${url} -> ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
  log(`  ${(buf.length / 1e6).toFixed(1)} MB`);
}

function sha256File(p: string): string {
  return createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

function findTool(dir: string, name: string): string {
  const candidates = [path.join(dir, name), path.join(dir, "bin", name)];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error(`tool ${name} not found under ${dir}`);
}

/* ---------------- toolchain (downloaded once, cached under data/) ---------------- */

async function ensureToolchain() {
  fs.mkdirSync(TOOLS, { recursive: true });
  const btMarker = path.join(TOOLS, ".ready-buildtools");
  const platMarker = path.join(TOOLS, ".ready-platform");
  if (!fs.existsSync(btMarker)) {
    const zip = path.join(TOOLS, "build-tools.zip");
    await download(`https://dl.google.com/android/repository/build-tools_r34-linux.zip`, zip);
    const out = path.join(TOOLS, "build-tools");
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    sh("unzip", ["-q", "-o", zip, "-d", out]);
    fs.unlinkSync(zip);
    fs.writeFileSync(btMarker, "ok");
  }
  if (!fs.existsSync(platMarker)) {
    const zip = path.join(TOOLS, "platform-34.zip");
    await download(`https://dl.google.com/android/repository/platform-34-ext7_r03.zip`, zip);
    const out = path.join(TOOLS, "platforms");
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    sh("unzip", ["-q", "-o", zip, "-d", out]);
    fs.unlinkSync(zip);
    fs.writeFileSync(platMarker, "ok");
  }
  // the zips extract to codename dirs — locate by content
  const btDir = fs
    .readdirSync(path.join(TOOLS, "build-tools"))
    .map((d) => path.join(TOOLS, "build-tools", d))
    .find((d) => fs.existsSync(path.join(d, "aapt2")));
  if (!btDir) throw new Error("build-tools layout not recognized");
  const platDir = fs
    .readdirSync(path.join(TOOLS, "platforms"))
    .map((d) => path.join(TOOLS, "platforms", d))
    .find((d) => fs.existsSync(path.join(d, "android.jar")));
  if (!platDir) throw new Error("platform layout not recognized");
  const tools = {
    aapt2: findTool(btDir, "aapt2"),
    aapt: findTool(btDir, "aapt"),
    d8: findTool(btDir, "d8"),
    zipalign: findTool(btDir, "zipalign"),
    apksigner: findTool(btDir, "apksigner"),
    androidJar: path.join(platDir, "android.jar"),
    btDir,
  };
  for (const bin of [tools.aapt2, tools.aapt, tools.d8, tools.zipalign, tools.apksigner]) {
    fs.chmodSync(bin, 0o755);
  }
  return tools;
}

/* ---------------- maven dependency walk (the Bubblewrap dependency graph) ---------------- */

interface Coord {
  group: string;
  artifact: string;
  version: string;
}

const MAVEN_BASE = "https://dl.google.com/dl/android/maven2";
const MAVEN_CENTRAL = "https://repo1.maven.org/maven2"; // guava-family artifacts live only here

function coordPath(c: Coord, ext: string): string {
  return `${c.group.replace(/\./g, "/")}/${c.artifact}/${c.version}/${c.artifact}-${c.version}.${ext}`;
}

function parseDeps(pom: string): Coord[] {
  const out: Coord[] = [];
  const blocks = pom.match(/<dependency>[\s\S]*?<\/dependency>/g) ?? [];
  for (const b of blocks) {
    const g = b.match(/<groupId>([^<]+)<\/groupId>/)?.[1];
    const a = b.match(/<artifactId>([^<]+)<\/artifactId>/)?.[1];
    let v = b.match(/<version>([^<]+)<\/version>/)?.[1];
    const scope = b.match(/<scope>([^<]+)<\/scope>/)?.[1] ?? "compile";
    const optional = b.includes("<optional>true</optional>");
    if (!g || !a || !v || optional) continue;
    if (scope !== "compile" && scope !== "runtime") continue;
    if (v.includes("${")) continue; // property ref — resolve manually if it ever appears
    out.push({ group: g, artifact: a, version: v });
  }
  return out;
}

/** Try google maven first, fall back to Maven Central (deterministic order). */
async function fetchAny(rel: string): Promise<{ ok: boolean; buf?: Buffer }> {
  const a = await fetch(`${MAVEN_BASE}/${rel}`);
  if (a.ok) return { ok: true, buf: Buffer.from(await a.arrayBuffer()) };
  const b = await fetch(`${MAVEN_CENTRAL}/${rel}`);
  if (b.ok) return { ok: true, buf: Buffer.from(await b.arrayBuffer()) };
  return { ok: false };
}

/** Numeric-aware version compare: "1.10.0" > "1.9.2", "1.0.0-rc1" < "1.0.0". */
function cmpVersions(a: string, b: string): number {
  const seg = (v: string) => v.split(/[.-]/).map((s) => (/^\d+$/.test(s) ? Number(s) : s));
  const A = seg(a);
  const B = seg(b);
  for (let i = 0; i < Math.max(A.length, B.length); i++) {
    const x = A[i] ?? 0;
    const y = B[i] ?? 0;
    if (typeof x === "number" && typeof y === "number") {
      if (x !== y) return x - y;
    } else {
      const c = String(x).localeCompare(String(y));
      if (c !== 0) return c;
    }
  }
  return 0;
}

interface Dep {
  coord: Coord;
  dir: string; // extracted dir
  hasClasses: boolean;
}

async function resolveDeps(): Promise<{ deps: Dep[]; skipped: string[] }> {
  fs.mkdirSync(MAVEN_CACHE, { recursive: true });
  const skipped: string[] = [];
  // 1. walk the POM graph (BFS)
  const walked: Coord[] = [];
  const walkedKeys = new Set<string>();
  const queue: Coord[] = [TWA_CONFIG.rootDep];
  while (queue.length) {
    const c = queue.shift()!;
    const key = `${c.group}:${c.artifact}:${c.version}`;
    if (walkedKeys.has(key)) continue;
    walkedKeys.add(key);
    const pomRes = await fetchAny(coordPath(c, "pom"));
    if (!pomRes.ok || !pomRes.buf) {
      // no pom anywhere reachable: a LEAF/placeholder artifact (the classic
      // guava listenablefuture shape — central-only, empty, referenced by
      // lifecycle 2.0.0 POMs). No transitive deps; the artifact itself is
      // attempted below and named in build-facts if unresolvable.
      walked.push(c);
      continue;
    }
    const pom = pomRes.buf.toString("utf8");
    for (const d of parseDeps(pom)) queue.push(d);
    walked.push(c);
  }
  // 2. resolve ONE version per group:artifact — highest wins (Maven semantics;
  //    the raw walk can surface e.g. core 1.0.2 and 1.1.0 from different POMs)
  const best = new Map<string, Coord>();
  for (const c of walked) {
    const ga = `${c.group}:${c.artifact}`;
    const cur = best.get(ga);
    if (!cur || cmpVersions(c.version, cur.version) > 0) best.set(ga, c);
  }
  // 3. download + extract each resolved artifact
  const deps: Dep[] = [];
  for (const c of best.values()) {
    const key = `${c.group}:${c.artifact}:${c.version}`;
    let ext = "aar";
    let res = await fetchAny(coordPath(c, ext));
    if (!res.ok) {
      ext = "jar";
      res = await fetchAny(coordPath(c, ext));
    }
    if (!res.ok || !res.buf) {
      const isRoot = c.group === TWA_CONFIG.rootDep.group && c.artifact === TWA_CONFIG.rootDep.artifact;
      if (isRoot) throw new Error(`root artifact fetch failed ${key} (aar+jar, google maven + central)`);
      // POM-declared but unresolvable from this sandbox (google maven does
      // not carry it; central rate-limits this egress IP): the known shape is
      // the guava placeholder family — empty artifacts whose absence is
      // runtime-neutral. SKIPPED, never silent: named in build-facts.json.
      skipped.push(key);
      log(`dep ${key}: UNRESOLVABLE (google maven miss, central unavailable) — SKIPPED, named in build facts`);
      continue;
    }
    const file = path.join(MAVEN_CACHE, `${c.artifact}-${c.version}.${ext}`);
    if (!fs.existsSync(file)) fs.writeFileSync(file, res.buf);
    const dir = path.join(BUILD, "deps", c.artifact);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    if (ext === "aar") {
      sh("unzip", ["-q", "-o", file, "-d", dir]);
    } else {
      fs.copyFileSync(file, path.join(dir, "classes.jar"));
    }
    const hasClasses = fs.existsSync(path.join(dir, "classes.jar"));
    deps.push({ coord: c, dir, hasClasses });
    log(`dep ${key} (${ext}${hasClasses ? "" : ", no classes"})`);
  }
  return { deps, skipped };
}

/* ---------------- rehearsal keystore (Play App Signing swaps in owner-side) ---------------- */

function ensureKeystore(): void {
  if (fs.existsSync(KEYSTORE) && !FORCE) return;
  fs.rmSync(KEYSTORE, { force: true });
  sh("keytool", [
    "-genkeypair", "-keystore", KEYSTORE, "-storetype", "PKCS12", "-alias", "rehearsal",
    "-keyalg", "RSA", "-keysize", "2048", "-validity", "9125",
    "-storepass", KEYPASS, "-keypass", KEYPASS,
    "-dname", "CN=TicketHive TWA Rehearsal, OU=Build, O=TicketHive, L=Harare, ST=Harare, C=ZW",
  ]);
  log(`rehearsal keystore generated (${KEYSTORE})`);
}

/* ---------------- generated Android project (the Bubblewrap output shape) ---------------- */

function writeGen(): void {
  fs.rmSync(GEN, { recursive: true, force: true });
  const res = path.join(GEN, "res");
  fs.mkdirSync(path.join(res, "values"), { recursive: true });
  fs.mkdirSync(path.join(res, "mipmap-xxxhdpi"), { recursive: true });

  // the launcher icon: the TRUE 512 PNG from make-pwa-icons.py
  if (!fs.existsSync(ICON_SRC)) throw new Error(`launcher icon source missing: ${ICON_SRC} (run make-pwa-icons.py first)`);
  fs.copyFileSync(ICON_SRC, path.join(res, "mipmap-xxxhdpi", "ic_launcher.png"));

  const esc = (s: string) => s.replace(/"/g, '\\"');
  fs.writeFileSync(
    path.join(res, "values", "strings.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="app_name">${TWA_CONFIG.appName}</string>
  <string name="launcher_name">${TWA_CONFIG.launcherName}</string>
  <string name="asset_statements">${esc(SITE_STATEMENT)}</string>
</resources>
`,
  );

  fs.writeFileSync(
    path.join(GEN, "AndroidManifest.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${TWA_CONFIG.packageId}">
  <uses-permission android:name="android.permission.INTERNET" />
  <!-- merged from the androidbrowserhelper AAR manifest (what the Gradle
       manifest merger would contribute): package visibility for Custom Tabs
       binding on Android 11+ -->
  <queries>
    <intent>
      <action android:name="android.intent.action.VIEW" />
      <category android:name="android.intent.category.BROWSABLE" />
      <data android:scheme="https" />
    </intent>
  </queries>
  <application
      android:label="@string/app_name"
      android:icon="@mipmap/ic_launcher"
      android:allowBackup="true"
      android:theme="@android:style/Theme.Material.NoActionBar">
    <meta-data android:name="asset_statements" android:resource="@string/asset_statements" />
    <activity
        android:name="com.google.androidbrowserhelper.trusted.LauncherActivity"
        android:label="@string/launcher_name"
        android:exported="true">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>
      <intent-filter android:autoVerify="true">
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <!-- REHEARSAL host — production swaps the domain owner-side -->
        <data android:scheme="https" android:host="localhost" />
      </intent-filter>
    </activity>
  </application>
</manifest>
`,
  );
}

/* ---------------- assemble: aapt2 link -> d8 -> zip -> zipalign -> apksigner ---------------- */

/** Resource names the APP defines — a dep defining the same name loses
 * (the app-overrides-library semantics of the Gradle resource merger). */
const APP_RES_NAMES = ["app_name", "launcher_name", "asset_statements"];

/** Reproduce the Gradle merger's app-wins rule: strip colliding <string>
 * definitions from a dep's res/values/*.xml in the extracted dir. */
function pruneDepRes(resDir: string): string[] {
  const pruned: string[] = [];
  const valuesDir = path.join(resDir, "values");
  if (!fs.existsSync(valuesDir)) return pruned;
  for (const f of fs.readdirSync(valuesDir)) {
    const p = path.join(valuesDir, f);
    if (!f.endsWith(".xml")) continue;
    let xml = fs.readFileSync(p, "utf8");
    for (const name of APP_RES_NAMES) {
      const re = new RegExp(`<string name="${name}">[\\s\\S]*?</string>\\s*`, "g");
      const next = xml.replace(re, "");
      if (next !== xml) {
        pruned.push(`${f}:string/${name}`);
        xml = next;
      }
    }
    fs.writeFileSync(p, xml);
  }
  return pruned;
}

async function main() {
  const started = Date.now();
  fs.mkdirSync(BUILD, { recursive: true });
  log(`build start — package ${TWA_CONFIG.packageId} v${TWA_CONFIG.appVersion} (${TWA_CONFIG.versionCode}), origin ${TWA_CONFIG.origin}`);

  const tools = await ensureToolchain();
  const { deps, skipped } = await resolveDeps();
  ensureKeystore();
  writeGen();

  // 1. compile resource sets (app res + each AAR res)
  const resZips: string[] = [];
  const genResZip = path.join(BUILD, "gen-res.zip");
  sh(tools.aapt2, ["compile", "--dir", path.join(GEN, "res"), "-o", genResZip]);
  resZips.push(genResZip);
  for (const d of deps) {
    const resDir = path.join(d.dir, "res");
    if (!fs.existsSync(resDir)) continue;
    const pruned = pruneDepRes(resDir);
    if (pruned.length) log(`res pruned (app overrides library): ${d.coord.artifact} ${pruned.join(", ")}`);
    const entries = fs.readdirSync(resDir);
    if (entries.length === 0) continue;
    const zip = path.join(BUILD, `dep-res-${d.coord.artifact}.zip`);
    sh(tools.aapt2, ["compile", "--dir", resDir, "-o", zip]);
    resZips.push(zip);
    log(`res compiled: ${d.coord.artifact} (${entries.length} entries)`);
  }

  // 2. link the package
  const unsigned = path.join(BUILD, "unsigned.apk");
  sh(tools.aapt2, [
    "link", "-o", unsigned,
    "--manifest", path.join(GEN, "AndroidManifest.xml"),
    "-I", tools.androidJar,
    "--min-sdk-version", String(TWA_CONFIG.minSdk),
    "--target-sdk-version", String(TWA_CONFIG.targetSdk),
    "--version-code", String(TWA_CONFIG.versionCode),
    "--version-name", TWA_CONFIG.appVersion,
    "--auto-add-overlay",
    ...resZips,
  ]);
  log("aapt2 link ok");

  // 3. dex every classes.jar (single dex — the TWA dependency set fits)
  const jars: string[] = [];
  for (const d of deps) {
    const cj = path.join(d.dir, "classes.jar");
    if (fs.existsSync(cj)) jars.push(cj);
    const libs = path.join(d.dir, "libs");
    if (fs.existsSync(libs)) for (const j of fs.readdirSync(libs)) if (j.endsWith(".jar")) jars.push(path.join(libs, j));
  }
  const dexOut = path.join(BUILD, "dex");
  fs.rmSync(dexOut, { recursive: true, force: true });
  fs.mkdirSync(dexOut, { recursive: true });
  sh(tools.d8, ["--min-api", String(TWA_CONFIG.minSdk), "--lib", tools.androidJar, "--output", dexOut, ...jars]);
  log(`d8 ok (${jars.length} jars -> classes.dex, ${(fs.statSync(path.join(dexOut, "classes.dex")).size / 1024).toFixed(0)} KB)`);

  // 4. pack + align + sign
  sh("zip", ["-j", unsigned, path.join(dexOut, "classes.dex")]);
  const aligned = path.join(BUILD, "aligned.apk");
  sh(tools.zipalign, ["-f", "4", unsigned, aligned]);
  sh(tools.apksigner, [
    "sign", "--ks", KEYSTORE, "--ks-pass", `pass:${KEYPASS}`,
    "--ks-key-alias", "rehearsal", "--key-pass", `pass:${KEYPASS}`,
    "--out", APK_OUT, aligned,
  ]);
  log(`signed: ${APK_OUT}`);

  // 5. verify + fingerprint (the number Chrome compares against assetlinks.json)
  const certs = sh(tools.apksigner, ["verify", "--print-certs", APK_OUT]);
  const m = certs.match(/SHA-256 digest:\s*([0-9a-fA-F:]+)/);
  if (!m) throw new Error(`no SHA-256 in apksigner output:\n${certs}`);
  const hex = m[1].replace(/:/g, "").toLowerCase();
  const colon = (hex.match(/../g) ?? []).join(":").toUpperCase();
  const verifyExit = spawnSync(tools.apksigner, ["verify", APK_OUT], { encoding: "utf8" });
  if (verifyExit.status !== 0) throw new Error("apksigner verify failed");

  // 6. the website-side asset links (regenerated per rehearsal key — the pair always matches)
  fs.mkdirSync(path.dirname(ASSETLINKS_OUT), { recursive: true });
  const assetlinks = [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: TWA_CONFIG.packageId, sha256_cert_fingerprints: [colon] },
    },
  ];
  fs.writeFileSync(ASSETLINKS_OUT, JSON.stringify(assetlinks, null, 2) + "\n");
  log(`assetlinks.json written (${colon.slice(0, 23)}...)`);

  // 7. build facts — what the drill verifies against (and re-derives independently)
  const facts = {
    built_at: new Date().toISOString(),
    package: TWA_CONFIG.packageId,
    version_name: TWA_CONFIG.appVersion,
    version_code: TWA_CONFIG.versionCode,
    min_sdk: TWA_CONFIG.minSdk,
    target_sdk: TWA_CONFIG.targetSdk,
    origin: TWA_CONFIG.origin,
    fingerprint_hex: hex,
    fingerprint_colon: colon,
    apk_path: APK_OUT,
    apk_bytes: fs.statSync(APK_OUT).size,
    apk_sha256: sha256File(APK_OUT),
    row80_budget_bytes: 30_000_000,
    launcher_icon: "mipmap-xxxhdpi/ic_launcher.png (the true 512 PNG)",
    deps: deps.map((d) => `${d.coord.group}:${d.coord.artifact}:${d.coord.version}`),
    deps_skipped_unresolved: skipped,
    toolchain: { buildTools: TWA_CONFIG.buildTools, platform: TWA_CONFIG.platform, btDir: tools.btDir },
    rehearsal: {
      keystore: "data/twa-build/rehearsal.keystore (PKCS12; production = Play App Signing, owner-side)",
      site_statement: SITE_STATEMENT,
      aab_boundary: "the AAB for the Play upload assembles from this config via Bubblewrap/Gradle on the owner-side machine (runbook names the command)",
    },
  };
  fs.writeFileSync(path.join(BUILD, "build-facts.json"), JSON.stringify(facts, null, 2) + "\n");

  const secs = ((Date.now() - started) / 1000).toFixed(1);
  const sizeMb = (facts.apk_bytes / 1e6).toFixed(2);
  log(`DONE in ${secs}s — app-release.apk ${sizeMb} MB (row 80 budget 30 MB: met by ${(30e6 / facts.apk_bytes).toFixed(0)}x) · fingerprint ${colon.slice(0, 23)}...`);
  console.log(`\nAPK:  ${APK_OUT}\nSHA256: ${facts.apk_sha256}\nCERT:  ${colon}`);
}

main().catch((e) => {
  console.error(`[twa] BUILD FAILED: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});

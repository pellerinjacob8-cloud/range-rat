// Runs first in `npm run build`, so a failure shows up on the PR.
// 1. No em dashes in app code, server code, SQL, CLAUDE.md or docs.
// 2. Every table made in a migration has grants and row security, and is
//    either cleared in api/delete-account.ts or listed in NOT_CLEARED.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Tables account deletion leaves alone on purpose, with the reason.
const NOT_CLEARED = {
  admins: "row is removed with the auth user (on delete cascade)",
  app_events: "kept without the user (user_id is set null)",
  library_sessions: "library entries stay (saved_by is set null)",
};

const root = join(import.meta.dirname, "..");
const read = (file) => readFileSync(join(root, file), "utf8");
const walk = (dir) =>
  readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(tsx?|mjs|css|md)$/.test(e.name))
    .map((e) => join(e.parentPath, e.name).slice(root.length + 1));

const problems = [];
const migrations = readdirSync(root).filter((f) => f.endsWith(".sql"));

const EM_DASH = /\u2014|&mdash;/;
for (const file of ["CLAUDE.md", "index.html", ...migrations, ...["src", "api", "docs", "scripts"].flatMap(walk)]) {
  if (file === join("scripts", "check.mjs")) continue;
  read(file).split("\n").forEach((line, i) => {
    if (EM_DASH.test(line)) problems.push(`${file}:${i + 1} has an em dash`);
  });
}

const cleared = read("api/delete-account.ts").match(/USER_TABLES = \[([^\]]*)\]/)?.[1];
if (!cleared) problems.push("api/delete-account.ts: could not find the USER_TABLES list");

const statements = migrations.map((file) => ({
  file,
  // Comments out, then one entry per statement
  list: read(file).replace(/--.*$/gm, "").split(";").map((s) => s.replace(/["\s]+/g, " ").trim().toLowerCase()),
}));
const all = statements.flatMap((s) => s.list);
const createTable = /^create table (?:if not exists )?(?:public\.)?([a-z0-9_]+)/;

for (const { file, list } of statements) {
  for (const statement of list) {
    const table = statement.match(createTable)?.[1];
    if (!table) continue;
    const name = `(?:public\\.)?${table}\\b`;
    const granted = (role) => all.some((s) => new RegExp(`^grant .* on (?:table )?(?:[a-z0-9_., ]*[ ,])?${name}.* to .*\\b${role}\\b`).test(s));
    const isCleared = cleared?.includes(`"${table}"`);
    if (!granted("authenticated")) problems.push(`${file}: ${table} has no grant to authenticated, so the app can't use it`);
    if (isCleared && !granted("service_role")) problems.push(`${file}: ${table} has no grant to service_role, so account deletion fails`);
    if (!all.some((s) => new RegExp(`^alter table (?:only )?${name} enable row level security`).test(s))) problems.push(`${file}: ${table} has no row level security`);
    if (!isCleared && !(table in NOT_CLEARED)) problems.push(`${file}: ${table} is not in USER_TABLES in api/delete-account.ts (or NOT_CLEARED in scripts/check.mjs)`);
  }
}

if (problems.length) {
  console.error(`Range Rat check failed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log("Range Rat check passed");

// Integration tests may delete fixtures. Never run them against a shared database.
const value = process.env.TEST_DATABASE_URL;
let target;
try { target = new URL(value); } catch { /* report without printing the URL */ }
const name = target?.pathname.slice(1) ?? "";
if (!target || !["postgres:", "postgresql:"].includes(target.protocol) ||
    target.hostname !== "127.0.0.1" || !/(^|[_-])(test|ci)($|[_-])/i.test(name)) {
  console.error("TEST_DATABASE_URL must identify a dedicated localhost database whose name contains test or ci.");
  process.exitCode = 1;
}

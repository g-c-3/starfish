// dbcheck.js — does Kotlin read the database as the page does (Decision 993)? window.ArklyCore.dbReport, read-only.
const POLL_MS = 100;

async function pageReport(db) {
  const one = async (sql) => (await db.query(sql)).values?.[0]?.n ?? 0;
  const names = ((await db.query(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'entries_fts%'`)).values || []).map((r) => r.name);
  const tables = {};
  for (const name of names) tables[name] = await one(`SELECT COUNT(*) AS n FROM "${name}"`);
  return {
    tables,
    fts: await one(`SELECT COUNT(*) AS n FROM entries_fts`),
    text: await one(`SELECT COALESCE(SUM(LENGTH(COALESCE(label,'')) + LENGTH(COALESCE(body_text,''))), 0) AS n FROM entries`)
  };
}

// -> { total, differ: [names] }. The search index and the text length count as their own lines.
function compareReports(page, kotlin) {
  const names = [...new Set([...Object.keys(page.tables), ...Object.keys(kotlin.tables)])];
  const differ = names.filter((n) => page.tables[n] !== kotlin.tables[n]);
  if (page.fts !== kotlin.fts) differ.push('search index');
  if (page.text !== kotlin.text) differ.push('text');
  return { total: names.length, differ };
}

async function kotlinReport(core) {
  const id = core.dbReport();
  for (;;) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    const s = JSON.parse(core.state(id));
    if (!s.done) continue;
    if (s.error) throw new Error(s.error);
    return JSON.parse(s.r);
  }
}

// null where there is no Kotlin part. A write between the two readings shows as a difference: read again once.
async function checkKotlinDb(db, scope = globalThis) {
  const core = scope.ArklyCore;
  if (!core || typeof core.dbReport !== 'function') return null;
  let result;
  for (let i = 0; i < 2; i++) {
    result = compareReports(await pageReport(db), await kotlinReport(core));
    if (!result.differ.length) break;
  }
  return result;
}

export { checkKotlinDb, compareReports, pageReport };

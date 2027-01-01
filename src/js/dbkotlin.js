// dbkotlin.js — the page's side of ArklyDbPlugin.kt (Decision 994): the calls db.js's connection had (query, run, execute).

// SQL text to single statements, as the database plugin split it: comments dropped, cut at ";" ending a line.
function splitStatements(sql) {
  return String(sql).split('\n').map((line) => line.replace(/--.*$/, '')).join('\n')
    .split(/;[ \t\r]*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
}

function kotlinDb(plugin) {
  const bound = (values) => (values || []).map((v) => (v === undefined ? null : v));
  return {
    open: (options) => plugin.open(options),
    query: (statement, values) => plugin.query({ statement, values: bound(values) }),
    run: (statement, values) => plugin.run({ statement, values: bound(values) }),
    execute: (sql) => plugin.execute({ statements: splitStatements(sql) }),
    close: () => plugin.close()
  };
}

export { kotlinDb, splitStatements };

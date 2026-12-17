const byId = id => document.getElementById(id);
let db;
let busy = false;

function status(message, tone) {
  byId("status").textContent = message;
  byId("status").dataset.tone = tone;
}

function renderTable(id, rows, drift, naive) {
  const body = byId(id);
  body.replaceChildren();
  for (const { sku, on_hand } of rows) {
    const row = body.insertRow();
    if (drift.has(sku)) row.className = "error";
    else if (naive.has(sku)) row.className = "lag";
    row.insertCell().textContent = sku;
    row.insertCell().textContent = on_hand;
  }
  if (!rows.length) body.insertRow().insertCell().textContent = "No rows";
}

async function refresh(message) {
  // The only writer is this tab. Read every panel in the same transaction.
  const [progress, source, mirror, differences, pending] = await db.exec(`
    BEGIN READ ONLY;
    SELECT head,checkpoint FROM driftguard.tables;
    SELECT * FROM inventory ORDER BY sku;
    SELECT (payload->>'sku') AS sku,(payload->>'on_hand')::int AS on_hand
      FROM driftguard.mirror WHERE payload IS NOT NULL ORDER BY sku;
    SELECT * FROM driftguard.diff('inventory') ORDER BY key;
    SELECT key->>'sku' AS sku FROM driftguard.pending ORDER BY rev LIMIT 1;
    COMMIT;
  `).then(results => results.slice(1).map(result => result.rows));
  const { head, checkpoint } = progress[0];
  const lag = head - checkpoint;
  const drift = new Set(differences.map(row => row.key.sku));
  const naive = new Map(source.map(row => [row.sku, row.on_hand]));
  for (const row of mirror) {
    if (naive.get(row.sku) === row.on_hand) naive.delete(row.sku);
    else naive.set(row.sku, row.on_hand);
  }
  renderTable("source", source, drift, naive);
  renderTable("mirror", mirror, drift, naive);
  byId("head").textContent = head;
  byId("checkpoint").textContent = checkpoint;
  byId("naive").textContent = naive.size;
  byId("drift").textContent = drift.size;
  byId("queue").textContent = lag ? lag + " queued · Next SKU " + pending[0].sku : "Queue empty";
  byId("apply").disabled = byId("drop").disabled = !lag;
  byId("issues").replaceChildren();
  for (const {key, expected, actual} of differences) {
    const issue = document.createElement("div");
    issue.className = "issue";
    issue.textContent = key.sku + " · Expected " + (expected?.on_hand ?? "absent") +
      " at checkpoint " + checkpoint + " · Mirror " + (actual?.on_hand ?? "absent");
    const heal = document.createElement("button");
    heal.textContent = "Heal " + key.sku;
    heal.onclick = () => run(async () => {
      await db.query("SELECT driftguard.heal('inventory', $1::jsonb)", [JSON.stringify(key)]);
      return "Rechecked " + key.sku + " after repair.";
    });
    issue.append(heal);
    byId("issues").append(issue);
  }
  if (drift.size) status(message + " Drift detected at checkpoint " + checkpoint + ".", "error");
  else if (lag) status(message + " Delivery is behind. The mirror matches its checkpoint.", "lag");
  else status(message + " Source and mirror match.", "ok");
}

async function run(action) {
  if (busy) return;
  busy = true;
  byId("workspace").disabled = byId("reset").disabled = true;
  try {
    await refresh(await action());
    byId("workspace").disabled = false;
  } catch (error) {
    console.error(error);
    status("Sandbox unavailable. Reload to retry or open the pipeline demo.", "error");
    byId("reset").textContent = "Reload";
    byId("reset").onclick = () => location.reload();
  } finally {
    busy = false;
    byId("reset").disabled = false;
  }
}

async function seed() {
  await db.exec(`
    BEGIN;
    CREATE TABLE inventory (sku text PRIMARY KEY, on_hand integer NOT NULL);
    INSERT INTO inventory VALUES ('A-17',12),('B-04',21),('C-28',6);
    SELECT driftguard.register('inventory');
    COMMIT;
  `);
  byId("editor").reset();
  return "Ready.";
}

byId("editor").onsubmit = event => {
  event.preventDefault();
  const sku = byId("sku").value;
  const qty = byId("qty").valueAsNumber;
  run(async () => {
    const result = await db.query(`
      INSERT INTO inventory VALUES ($1,$2) ON CONFLICT (sku)
      DO UPDATE SET on_hand=excluded.on_hand WHERE inventory.on_hand<>excluded.on_hand
      RETURNING sku`, [sku,qty]);
    return result.rows.length ? "Saved " + sku + "." : "Quantity unchanged.";
  });
};
byId("remove").onclick = () => {
  const sku = byId("sku").value;
  run(async () => {
    const result = await db.query("DELETE FROM inventory WHERE sku=$1 RETURNING sku", [sku]);
    return result.rows.length ? "Deleted " + sku + "." : "SKU not found.";
  });
};
byId("apply").onclick = () => run(async () => {
  await db.query("SELECT driftguard.apply('inventory',1)");
  return "Applied one revision.";
});
byId("drop").onclick = () => run(async () => {
  await db.exec(`
    BEGIN;
    DELETE FROM driftguard.pending WHERE rev=(SELECT checkpoint+1 FROM driftguard.tables);
    SELECT driftguard.apply('inventory',1);
    COMMIT;
  `);
  return "Dropped one delivery.";
});
byId("reset").onclick = () => run(async () => {
  await db.exec("SELECT driftguard.unregister('inventory'); DROP TABLE inventory;");
  return seed();
});

run(async () => {
  const { PGlite } = await import("./engine/index.js");
  const installer = await fetch("./engine/install.sql");
  if (!installer.ok) throw new Error("Could not load the adapter");
  db = new PGlite();
  await db.exec(await installer.text());
  return seed();
});

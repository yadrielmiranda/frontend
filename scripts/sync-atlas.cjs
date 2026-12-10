/* eslint-disable @typescript-eslint/no-require-imports -- Standalone local Node command. */
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { parseArgs } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");
const { dataDirectory, digest, readAtlasSnapshot } = require("../atlas-runtime/store.cjs");
const { source, buildSnapshot, validateCoverage } = require("./import-atlas-catalog.cjs");

class CatalogInputError extends Error {}
const maxBytes = 24 * 1024 * 1024;

async function readSource(sourceFile) {
  if (sourceFile) {
    if (fs.statSync(sourceFile).size > maxBytes) throw new Error("Atlas feed exceeds 24 MiB");
    return fs.readFileSync(sourceFile, "utf8");
  }
  const response = await fetch(source, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(90000) });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Atlas download returned HTTP " + response.status);
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw new Error("Atlas feed exceeds 24 MiB");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function atomicWrite(filename, content) {
  const temporary = filename + "." + randomUUID() + ".tmp";
  const fd = fs.openSync(temporary, "wx", 0o600);
  try {
    try { fs.writeFileSync(fd, content); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    fs.renameSync(temporary, filename);
  } finally { fs.rmSync(temporary, { force: true }); }
}

// The OS releases the local named pipe on exit, including an interrupted download.
// No HTTP port or permanent service is needed. Workers share one writer per store.
async function withWriter(directory, work) {
  fs.mkdirSync(directory, { recursive: true });
  const realPath = fs.realpathSync.native(directory);
  const id = digest(process.platform === "win32" ? realPath.toLowerCase() : realPath).slice(0, 32);
  const name = "authentic-atlas-" + id;
  const address = process.platform === "win32" ? "\\\\.\\pipe\\" + name
    : process.platform === "linux" ? "\0" + name : path.join(os.tmpdir(), name + ".sock");
  const deadline = Date.now() + 120000;
  let lock;
  for (;;) {
    lock = net.createServer(socket => socket.destroy());
    try {
      await new Promise((resolve, reject) => {
        lock.once("error", reject);
        // Cluster workers must contend for the address, never share a listening handle.
        lock.listen({ path: address, exclusive: true }, resolve);
      });
      break;
    } catch (error) {
      if (error.code !== "EADDRINUSE" || Date.now() >= deadline) throw error;
      await delay(250);
    }
  }
  try { return await work(); }
  finally { await new Promise(resolve => lock.close(resolve)); }
}

async function updateUnderLock(directory, { sourceFile, beforeActivation } = {}) {
  const previous = readAtlasSnapshot(directory, true);
  let catalog;
  try {
    const raw = JSON.parse(await readSource(sourceFile));
    catalog = validateCoverage(previous.catalog, buildSnapshot(raw));
  } catch (error) {
    throw new CatalogInputError(error.message, { cause: error });
  }
  beforeActivation?.();
  const content = JSON.stringify(catalog);
  const revision = digest(content);
  const syncedAt = new Date().toISOString();
  const revisions = path.join(directory, "revisions");
  fs.mkdirSync(revisions, { recursive: true });
  const filename = path.join(revisions, revision + ".json");
  // Re-check the on-disk blob even if this process already has it in memory.
  let intact = false;
  try { intact = digest(fs.readFileSync(filename)) === revision; }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  if (!intact) atomicWrite(filename, content);
  if (previous.syncedAt && revision !== previous.revision) {
    atomicWrite(path.join(directory, "previous.json"), JSON.stringify({ revision: previous.revision, syncedAt: previous.syncedAt }));
  }
  atomicWrite(path.join(directory, "active.json"), JSON.stringify({ revision, syncedAt }));
  return { revision, syncedAt, asOf: catalog.asOf, summary: catalog.summary };
}

async function syncAtlas({ sourceFile } = {}) {
  const directory = dataDirectory(path.join(__dirname, ".."));
  return withWriter(directory, () => updateUnderLock(directory, { sourceFile }));
}

module.exports = { atomicWrite, withWriter, CatalogInputError, updateUnderLock, syncAtlas };
if (require.main === module) {
  const { values } = parseArgs({ options: { "source-file": { type: "string" } } });
  syncAtlas({ sourceFile: values["source-file"] }).then(result => console.log(JSON.stringify(result)))
    .catch(error => { console.error("Atlas sync failed:", error.message); process.exitCode = 1; });
}

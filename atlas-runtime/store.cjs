/* eslint-disable @typescript-eslint/no-require-imports -- Shared by Next's Node runtime and the local CLI. */
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const digest = content => createHash("sha256").update(content).digest("hex");
let seedSnapshot;
let cachedRevision;

function dataDirectory(frontend = process.cwd()) {
  return path.resolve(frontend, process.env.ATLAS_DATA_DIR || ".atlas-local");
}

function readPointer(directory, filename, verifyDisk) {
  const pointer = JSON.parse(fs.readFileSync(path.join(directory, filename), "utf8"));
  if (!/^[0-9a-f]{64}$/.test(pointer.revision) || typeof pointer.syncedAt !== "string" ||
      new Date(pointer.syncedAt).toISOString() !== pointer.syncedAt) throw new Error("Invalid Atlas pointer");
  const { revision, syncedAt } = pointer;
  if (verifyDisk || cachedRevision?.revision !== revision || cachedRevision.directory !== directory) {
    const content = fs.readFileSync(path.join(directory, "revisions", revision + ".json"));
    if (digest(content) !== revision) throw new Error("Atlas revision failed its integrity check");
    cachedRevision = { directory, revision, catalog: JSON.parse(content) };
  }
  return { revision, syncedAt, catalog: cachedRevision.catalog };
}

function readAtlasSnapshot(directory = dataDirectory(), verifyDisk = false) {
  for (const name of ["active.json", "previous.json"]) {
    try { return readPointer(directory, name, verifyDisk); }
    catch (error) {
      if (error.code !== "ENOENT") console.error("Atlas could not read", name, "-", error.message);
    }
  }
  if (!seedSnapshot) {
    const seed = require("../src/components/company/atlas/data/catalog.json");
    seedSnapshot = { revision: digest(JSON.stringify(seed)), syncedAt: null, catalog: seed };
  }
  return seedSnapshot;
}

module.exports = { dataDirectory, digest, readAtlasSnapshot };

/* eslint-disable @typescript-eslint/no-require-imports -- Loaded by Next's Node server. */
const fs = require("node:fs");
const path = require("node:path");
const { dataDirectory } = require("../atlas-runtime/store.cjs");
const { atomicWrite, withWriter, updateUnderLock, CatalogInputError } = require("./sync-atlas.cjs");

const miamiClock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function slotAt(now) {
  const p = Object.fromEntries(miamiClock.formatToParts(now).map(({ type, value }) => [type, value]));
  if (p.weekday !== "Mon" || p.hour !== "05" || !["00", "30"].includes(p.minute)) return null;
  return { day: [p.year, p.month, p.day].join("-"), attempt: p.minute === "00" ? "primary" : "retry" };
}

async function runDue(now = new Date(), { directory = dataDirectory(), update = updateUnderLock } = {}) {
  const slot = slotAt(now);
  if (!slot) return;
  return withWriter(directory, async () => {
    const filename = path.join(directory, "schedule.json");
    let state = {};
    try { state = JSON.parse(fs.readFileSync(filename, "utf8")); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    if (state.day !== slot.day) state = { day: slot.day };
    if (state[slot.attempt]) return;
    if (slot.attempt === "retry" && !["input-failed", "reading"].includes(state.primary)) return;

    function mark(outcome) {
      state[slot.attempt] = outcome;
      atomicWrite(filename, JSON.stringify(state));
    }
    // A worker that exits while reading has an incomplete download. Once validated,
    // an activation/storage failure has its own outcome and cannot trigger a retry.
    mark("reading");
    try {
      const result = await update(directory, { beforeActivation: () => mark("validated") });
      mark("ok");
      return { ...slot, outcome: "ok", revision: result.revision, syncedAt: result.syncedAt };
    } catch (error) {
      const outcome = error instanceof CatalogInputError ? "input-failed" : "local-error";
      mark(outcome);
      return { ...slot, outcome, message: error.message };
    }
  });
}

async function watch() {
  try {
    const result = await runDue();
    if (result) console.log("Atlas scheduler:", JSON.stringify(result));
  } catch (error) {
    console.error("Atlas scheduler:", error.message);
  } finally {
    setTimeout(watch, 60000 - Date.now() % 60000).unref();
  }
}

function startAtlasScheduler() {
  const started = Symbol.for("authentic-evolution.atlas.scheduler.started");
  if (process[started]) return;
  process[started] = true;
  console.info("Atlas scheduler started: Monday 05:00 America/New_York; conditional retry at 05:30.");
  void watch();
}

module.exports = { startAtlasScheduler, slotAt, runDue };

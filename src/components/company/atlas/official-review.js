// Independently checked in BCIS and Miami-Dade on 2026-12-09. Statuses in
// the dated source snapshot remain available separately from these decisions.
const reviewedIds = new Set([
  "FL32389.5-R7", "FL32389.6-R7", "22-0105.04", "22-0105.05",
  "FL47215.1-R0", "FL41887.1-R2", "FL41889.1-R2", "FL41890.1-R2",
  "FL26942.1-R6", "FL26942.1-R7", "FL15983.1-R4", "FL15983.1-R5", "23-0714.08",
  "FL41887.1-R3", "FL41889.1-R3", "FL41890.1-R3",
]);
const checkedOn = "2026-12-09";
const approvedOn = "2026-12-09";
const decisions = new Map([
  ["FL41887.1-R3", "wGEVXQwtDqu9fCsJXhMFy5FoGcWaH8z80gaaakUFWdhYERqhGu1h7A=="],
  ["FL41889.1-R3", "wGEVXQwtDqu9fCsJXhMFyxJ1YClx9XO8ok+jbgNuSk26km1IRKY80A=="],
  ["FL41890.1-R3", "wGEVXQwtDqu9fCsJXhMFy1uXsW4lMgpsaYefYMlKj9n5FkP/hiq6dw=="],
]);

function reviewedDecision(group, record) {
  if (group.brand !== "Mr. Glass" || group.series !== "MG-350" || record.kind !== "FL" ||
      !decisions.has(record.id) || [...new Set((record.code ?? "").match(/\b20\d{2}\b/g))].join() !== "2026" ||
      !record.registryUrl) return false;
  const url = new URL(record.registryUrl);
  return url.protocol === "https:" && ["floridabuilding.org", "www.floridabuilding.org"].includes(url.hostname) &&
    url.pathname === "/pr/pr_app_dtl.aspx" && url.searchParams.get("param") === decisions.get(record.id);
}

function pendingAfterOfficialApproval(group, record) {
  return record.state === "pending" && reviewedDecision(group, record);
}

function wasReviewed(id) {
  return reviewedIds.has(id) || reviewedIds.has(id + "-R0");
}

module.exports = { wasReviewed, checkedOn, approvedOn, reviewedDecision, pendingAfterOfficialApproval };

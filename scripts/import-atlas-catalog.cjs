// Manual import is an alias for the runtime synchronizer. The bundled snapshot is read-only.
/* eslint-disable @typescript-eslint/no-require-imports -- Node's standalone CommonJS entry point. */
const { createHash } = require("node:crypto");
const { parseArgs } = require("node:util");
const { wasReviewed, checkedOn, reviewedDecision, approvedOn } = require("../src/components/company/atlas/official-review");
/* eslint-enable @typescript-eslint/no-require-imports */

const source = "https://authentic-aprobaciones-eco-novo.anthony08540.chatgpt.site/company/florida-product-approvals/downloads/catalogo.json";
const brands = new Map(Object.entries({
  "ECO Window Systems": "eco-window-systems", "ECO NOVO": "eco-novo",
  "Mr. Glass": "mr-glass", ESWindows: "eswindows",
}));
const sections = ["approvals", "pending", "excluded"];
const flNumber = /^(FL\d+)\.(\d+)(?:-(R\d+))?$/;
const noaNumber = /^\d{2}-\d{4}\.\d{2}$/;
const pdfFolders = {
  installation: "PR_Instl_Docs", evaluation: "PR_Tech_Docs", certificate: "PR_Certificate",
  independence: "PR_Independence", "standard-equivalence": "PR_Stds_Equiv",
};
const annexTypes = new Map(Object.entries({
  "Certificado de independencia": "independence", "Equivalencia de normas": "standard-equivalence", installation: "installation",
}));
const stateNames = ["current", "pending", "historical", "other-edition", "unverified"];
const acceptedStatuses = new Set(["Approved", "File Approved"]);

function insist(test, reason) {
  if (!test) throw new Error(reason);
}

function label(value) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 400 &&
    !/[<>@\u0000-\u001f\u007f]|:\/\//u.test(value) ? value.trim() : null;
}

function date(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? value : null;
}

const hash = value => createHash("sha256").update(value).digest("hex").slice(0, 12);
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
function editions(code) {
  return [...new Set(typeof code === "string" ? code.match(/\b20\d{2}\b/g) : [])].sort();
}

function identity(record) {
  // Code editions are distinct even when an authority reuses the product number.
  // References have no regulatory number, so their product and variant distinguish them within a series.
  return JSON.stringify(record.id ? [record.kind, record.id.replace(/-R0$/, ""), editions(record.code)] :
    [record.kind, record.product, record.variant]);
}
function seriesSlug(value) {
  // Only the canonical uppercase ASCII spelling gets the bare slug. For example,
  // ES-P251 and ES P251 keep distinct URLs even if one disappears in a later import.
  const base = value.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(value) ? base : (base || "series") + "~" + hash(value);
}

function officialUrl(raw) {
  if (typeof raw !== "string" || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return null;
  return url;
}
const isFlorida = url => ["floridabuilding.org", "www.floridabuilding.org"].includes(url.hostname);
const isCounty = url => url.hostname === "www.miamidade.gov";
function registry(raw, kind, id) {
  const url = officialUrl(raw);
  if (!url) return null;
  if (kind === "FL" && isFlorida(url) && url.pathname === "/pr/pr_app_dtl.aspx" &&
    [...url.searchParams.keys()].join() === "param" && url.searchParams.get("param")) return url.href;
  if (kind === "NOA" && isCounty(url) && url.pathname === "/building/pc-result_app.asp" &&
    url.searchParams.getAll("fldNOA").join() === id &&
    [...url.searchParams.keys()].every(key => /^(BasicSearch|Classification|applicantlist|categorylist|fldMDPN|fldMDPP|fldNOA|impactlist|materiallist|subcategorylist)$/.test(key))) return url.href;
  if (kind === "reference" && !url.search && (
    (url.hostname === "ecowindowsystems.com" && /^\/product\/[a-z0-9-]+\/$/.test(url.pathname)) ||
    (isCounty(url) && /^\/building\/library\/productcontrol\/noa\/\d{8}\.pdf$/i.test(url.pathname))
  )) return url.href;
  return null;
}

function documentUrl(raw, type, applicationId, verification) {
  const url = officialUrl(raw);
  const check = verification[raw];
  if (!url || url.search || check?.url !== raw || check.is_pdf !== true || check.status !== 200 ||
      !date(check.verifiedAt) || !/^[a-f0-9]{64}$/i.test(check.sha256)) return null;
  if (type === "noa_complete") {
    const expected = "/building/library/productcontrol/noa/" + applicationId.replace(/[-.]/g, "") + ".pdf";
    return isCounty(url) && url.pathname === expected ? url.href : null;
  }
  if (!Object.hasOwn(pdfFolders, type) || !isFlorida(url)) return null;
  const prefix = applicationId.includes("-R") ? applicationId.replace("-R", "_R") : applicationId + "_R0";
  const folder = "/upload/" + pdfFolders[type] + "/" + prefix + "_";
  return url.pathname.startsWith(folder) && url.pathname.toLowerCase().endsWith(".pdf") ? url.href : null;
}

function classify(row, section, kind, raw) {
  const { asOf } = raw;
  if (kind === "reference") return "unverified";
  if (["File Expired", "File Closed", "Superseded"].includes(row.status) || row.archived === true ||
      (date(row.expiresDate) && row.expiresDate < asOf)) return "historical";
  if (section === "pending" && ["Pending FBC Approval", "Applied For", "Validated"].includes(row.status)) return "pending";
  if (row.status === (kind === "FL" ? "Approved" : "File Approved")) {
    if (!date(row.approvedDate) || row.approvedDate > asOf) return "unverified";
    const applicableEditions = editions(row.code);
    if (applicableEditions.length && !applicableEditions.includes(raw.scope.floridaCode)) return "other-edition";
    if (section === "approvals" && row.eligibleForCurrentDocumentList === true) return "current";
  }
  return "unverified";
}

function parseRecord(row, section, raw, issue) {
  const brand = label(row?.brand), series = label(row?.series), product = label(row?.product);
  const variant = label(row?.variant), sourceStatus = label(row?.status);
  insist(brand && series && product && variant && sourceStatus, "missing-identity");
  const kind = { "Florida Approval": "FL", NOA: "NOA", "Correspondencia pendiente": "reference" }[row.approvalType];
  insist(["FL", "NOA", "reference"].includes(kind), "unknown-record-type");
  const id = row.approvalId ?? null;
  let applicationId = null;
  if (kind === "FL") {
    const match = typeof id === "string" && flNumber.exec(id);
    insist(match && /^R\d+$/.test(row.revision) && (match[3] || "R0") === row.revision, "invalid-fl-identity");
    const root = match[1], revisedRoot = root + "-" + row.revision;
    applicationId = row.applicationId ?? (match[3] ? revisedRoot : root);
    insist(applicationId === revisedRoot || (row.revision === "R0" && applicationId === root), "application-mismatch");
  } else if (kind === "NOA") {
    insist(typeof id === "string" && noaNumber.test(id) && (!row.applicationId || row.applicationId === id), "invalid-noa-identity");
    applicationId = id;
  } else {
    insist(!id && section === "excluded", "unconfirmed-identity");
  }
  const registryUrl = registry(row.officialUrl, kind, id);
  insist(registryUrl, "missing-or-unsafe-registry");
  let state = classify(row, section, kind, raw);
  if (state === "unverified") issue(kind === "reference" ? "no-confirmed-approval" : "unconfirmed-status");
  for (const value of [row.approvedDate, row.expiresDate]) {
    if (value != null && !date(value)) { issue("invalid-date"); state = "unverified"; }
  }
  const entries = [...(row.documents ?? [])];
  if (row.installationUrl) entries.push({ type: kind === "NOA" ? "noa_complete" : "installation", url: row.installationUrl });
  if (row.evaluationUrl) entries.push({ type: "evaluation", url: row.evaluationUrl });
  const docs = new Map(), files = new Set();
  const uniqueEntries = new Map(entries.map(entry => [JSON.stringify([entry?.type, entry?.url]), entry]));
  for (const entry of uniqueEntries.values()) {
    const supported = kind === "NOA" ? entry?.type === "noa_complete" :
      kind === "FL" && ["installation", "evaluation", "certificate"].includes(entry?.type);
    const url = supported && documentUrl(entry.url, entry.type, applicationId, raw.linkVerification);
    if (!url) { issue("unconfirmed-document"); continue; }
    const file = entry.type + ":" + raw.linkVerification[entry.url].sha256.toLowerCase();
    if (files.has(file)) { issue("duplicate-document-content"); continue; }
    files.add(file);
    docs.set(url, { type: entry.type, url });
  }
  if (!docs.size && kind !== "reference" && state !== "historical") issue("no-variant-document");
  const code = label(row.code);
  const key = [kind, id || "reference", hash(JSON.stringify([brand, series, code, product, variant]))].join("-");
  return { brand, series, record: {
    key, kind, id, applicationId, manufacturer: label(row.manufacturer), model: label(row.modelRaw),
    product, variant, state, sourceStatus, code, approvedOn: date(row.approvedDate), expiresOn: date(row.expiresDate),
    registryUrl, documents: [...docs.values()].sort((a, b) => compare(a.url, b.url)),
  } };
}

// Manufacturer publications are general references, never mapped to an approval or project.
function manufacturerReferences(warranties, exceptions) {
  const refs = [];
  for (const [index, doc] of (warranties?.documents ?? []).entries()) {
    const url = officialUrl(doc?.documentUrl);
    const title = label(doc?.title), publisher = label(doc?.publisher), check = doc?.verification;
    if (title && publisher && url && ["ecowindowsystems.com", "www.ecowindowsystems.com"].includes(url.hostname)
        && !url.search && /^\/wp-content\/uploads\/[^?#]+\.pdf$/i.test(url.pathname)
        && check?.httpStatus === 200 && check.pdfSignatureVerified === true && date(check.checkedAt)
        && /^[a-f0-9]{64}$/i.test(check.sha256)) {
      refs.push({ title, publisher, url: url.href });
    } else {
      exceptions.push({ section: "warranties.documents", row: index + 1, reason: "unconfirmed-publication" });
    }
  }
  return refs;
}

function buildSnapshot(raw) {
  insist(raw?.schema === "ae.product-approvals.v1" && date(raw.asOf), "Unsupported catalog schema or date");
  insist(typeof raw.scope?.floridaCode === "string" && /^20\d{2}$/.test(raw.scope.floridaCode), "Missing Florida code edition");
  for (const field of [...sections, "annexes"]) insist(Array.isArray(raw[field]), "Missing catalog section " + field);
  insist(raw.linkVerification && typeof raw.linkVerification === "object" && !Array.isArray(raw.linkVerification),
    "Missing document verification inventory");
  const totals = raw.summary;
  insist(totals?.currentDocumentRecords === raw.approvals.length && totals.pendingSubproducts === raw.pending.length &&
    totals.approvedFloridaSubproducts + totals.currentNoas === totals.currentDocumentRecords,
    "Source counts disagree with the record lists");
  const flRows = raw.approvals.filter(row => row?.approvalType === "Florida Approval").length;
  const noaRows = raw.approvals.filter(row => row?.approvalType === "NOA").length;
  // Unknown types are reported per row. The identified members must still fit both declared totals.
  // When all rows identify a type, these bounds and the total above require exact equality.
  insist(Number.isSafeInteger(totals.approvedFloridaSubproducts) && Number.isSafeInteger(totals.currentNoas) &&
    flRows <= totals.approvedFloridaSubproducts && noaRows <= totals.currentNoas,
    "Florida/NOA breakdown disagrees with the current-record list");
  insist(Number.isSafeInteger(totals.verifiedUniquePdfLinks) && totals.verifiedUniquePdfLinks >= 0 &&
    Number.isSafeInteger(totals.failedPdfLinks) && totals.failedPdfLinks >= 0 &&
    Object.keys(raw.linkVerification).length === totals.verifiedUniquePdfLinks + totals.failedPdfLinks,
    "Document verification inventory disagrees with the declared PDF count");
  const byIdentity = new Map(), exceptions = [];
  const counts = {};
  for (const section of sections) {
    counts[section] = raw[section].length;
    raw[section].forEach((row, index) => {
      const issue = reason => exceptions.push({ section, row: index + 1, reason });
      try {
        const entry = parseRecord(row, section, raw, issue);
        const key = entry.record.id ? identity(entry.record) : entry.record.key;
        if (!byIdentity.has(key)) byIdentity.set(key, []);
        byIdentity.get(key).push({ entry, section, row: index + 1 });
      } catch (error) {
        issue(error.message === "missing-identity" || /^[a-z]+(?:-[a-z]+)+$/.test(error.message) ? error.message : "malformed-record");
      }
    });
  }
  const entries = [];
  for (const occurrences of byIdentity.values()) {
    const [first, ...rest] = occurrences;
    const conflict = rest.some(other => JSON.stringify(first.entry) !== JSON.stringify(other.entry));
    if (!conflict) entries.push(first);
    for (const { section, row } of conflict ? occurrences : rest) {
      exceptions.push({ section, row, reason: conflict ? "conflicting-record" : "duplicate-record" });
    }
  }
  for (const section of sections) insist(!counts[section] || entries.some(entry => entry.section === section), "No valid records in " + section);
  const groups = new Map(), applications = new Set();
  const states = Object.fromEntries(stateNames.map(name => [name, 0]));
  for (const { entry: { brand, series, record } } of entries) {
    const groupId = JSON.stringify([brand, series]);
    if (!groups.has(groupId)) groups.set(groupId, {
      brand, brandSlug: brands.get(brand) || "brand-" + hash(brand), series, seriesSlug: seriesSlug(series), records: [],
    });
    groups.get(groupId).records.push(record);
    states[record.state]++;
    if (record.kind === "FL") applications.add(JSON.stringify([record.applicationId, record.registryUrl]));
  }
  insist(states.current > 0, "No validated current records");
  const series = [...groups.values()].sort((a, b) => compare(a.brandSlug, b.brandSlug) || compare(a.seriesSlug, b.seriesSlug));
  insist(new Set(series.map(group => group.brandSlug + "/" + group.seriesSlug)).size === series.length, "Duplicate series route");
  for (const group of series) group.records.sort((a, b) => compare(a.key, b.key));

  const annexMap = new Map(), annexFiles = new Set();
  raw.annexes.forEach((entry, index) => {
    const issue = reason => exceptions.push({ section: "annexes", row: index + 1, reason });
    const type = annexTypes.get(entry?.type), registryUrl = registry(entry?.officialUrl, "FL");
    const applicationId = entry?.applicationId;
    if (!applications.has(JSON.stringify([applicationId, registryUrl]))) return issue("unmatched-annex");
    const url = type && documentUrl(entry.url, type, applicationId, raw.linkVerification);
    if (!url) return issue("unconfirmed-annex");
    const key = JSON.stringify([applicationId, registryUrl, url]);
    if (annexMap.has(key)) return issue("duplicate-annex");
    const file = JSON.stringify([applicationId, registryUrl, type, raw.linkVerification[entry.url].sha256.toLowerCase()]);
    if (annexFiles.has(file)) return issue("duplicate-annex-content");
    annexFiles.add(file);
    annexMap.set(key, { applicationId, registryUrl, type, url });
  });
  insist(annexMap.size > 0, "No validated application annexes");
  const annexes = [...annexMap.entries()].sort(([a], [b]) => compare(a, b)).map(([, entry]) => entry);
  const publications = manufacturerReferences(raw.warranties, exceptions);
  return { asOf: raw.asOf, summary: {
    ...(raw.scope.floridaCode === "2023" ? {} : { floridaCode: raw.scope.floridaCode }),
    sourceRows: counts, records: entries.length, series: series.length, states,
    sourceAnnexes: raw.annexes.length, annexes: annexes.length, exceptions: exceptions.length,
  }, exceptions, series, annexes, publications };
}

function registryIdentity(url) {
  const parsed = new URL(url);
  if (isFlorida(parsed)) return parsed.searchParams.get("param");
  if (isCounty(parsed) && parsed.searchParams.has("fldNOA")) return parsed.searchParams.get("fldNOA");
  return parsed.href;
}

function assetIdentity(raw) {
  const url = new URL(raw);
  const host = isFlorida(url) ? "floridabuilding.org" : url.hostname;
  return host + url.pathname.replace(/%[a-f0-9]{2}/gi, escape => escape.toUpperCase());
}

// The count is of distinct files per document type. A new verified PDF can replace
// an older one, but repeating one URL cannot conceal a missing second document.
function documentCoverage(before, after, scope, keyFor = item => item.type) {
  function byType(items) {
    const types = new Map();
    for (const item of items) {
      const key = keyFor(item);
      if (!types.has(key)) types.set(key, new Set());
      types.get(key).add(assetIdentity(item.url));
    }
    return types;
  }
  const candidate = byType(after);
  for (const [key, urls] of byType(before)) {
    insist((candidate.get(key)?.size ?? 0) >= urls.size, "Lost document coverage: " + scope + " / " + key);
  }
}

function checkReviewedRecord(group, before, after, asOf) {
  if (!wasReviewed(before.id)) return;
  const scope = before.id;
  insist(registryIdentity(before.registryUrl) === registryIdentity(after.registryUrl), "Reviewed registry changed: " + scope);
  const laterDecision = acceptedStatuses.has(after.sourceStatus) && date(after.approvedOn) &&
    after.approvedOn > checkedOn && (!before.approvedOn || after.approvedOn > before.approvedOn) && after.approvedOn <= asOf;
  if (!laterDecision) {
    insist(before.variant === after.variant && (!before.manufacturer || !after.manufacturer ||
      before.manufacturer === after.manufacturer), "Reviewed product identity changed without a later decision: " + scope);
  }
  if (before.sourceStatus === "File Closed" && after.state !== "historical") {
    // A later feed date does not establish that Miami-Dade issued a new decision.
    insist(laterDecision, "No later decision for reviewed closed record: " + scope);
  }
  if (acceptedStatuses.has(before.sourceStatus)) {
    insist(after.state !== "pending" && after.state !== "unverified", "Reviewed approval lost: " + scope);
    if (before.approvedOn && (acceptedStatuses.has(after.sourceStatus) || before.approvedOn > checkedOn)) {
      insist(date(after.approvedOn) && after.approvedOn >= before.approvedOn && after.approvedOn <= asOf,
        "Earlier or undated decision conflicts with active approval: " + scope);
    }
  }
  if (reviewedDecision(group, before)) {
    insist(reviewedDecision(group, after), "Missing BCIS decision: " + scope);
    if (after.state === "current" || after.state === "other-edition") {
      insist(after.sourceStatus === "Approved" && date(after.approvedOn) && after.approvedOn >= approvedOn &&
        after.approvedOn <= asOf, "Conflicting BCIS decision: " + scope);
    }
  }
}

function validateCoverage(active, candidate) {
  insist(date(active?.asOf) && date(candidate?.asOf) && candidate.asOf >= active.asOf, "Older or undated snapshot refused");
  // A reference without a regulatory number is a usable source entry. Dropped,
  // conflicting or unverifiable rows and files require review before publication.
  const issue = candidate.exceptions.find(entry => entry.reason !== "no-confirmed-approval");
  insist(!issue, issue && "Unresolved source exception: " + issue.section + " row " + issue.row + " (" + issue.reason + ")");
  const listed = Object.values(candidate.summary.sourceRows).reduce((sum, count) => sum + count, 0);
  const records = candidate.series.reduce((sum, group) => sum + group.records.length, 0);
  insist(listed === records && records === candidate.summary.records &&
    candidate.summary.sourceAnnexes === candidate.annexes.length, "Incomplete source coverage");
  const applications = new Map(), earlierFiles = new Set();
  for (const catalog of [active, candidate]) {
    for (const group of catalog.series) {
      for (const row of group.records) {
        if (row.kind !== "FL") continue;
        const root = row.applicationId.replace(/-R0$/, "");
        const url = registryIdentity(row.registryUrl);
        insist(!applications.has(url) || applications.get(url) === root, "Florida record belongs to another application: " + row.id);
        applications.set(url, root);
        if (catalog === active) for (const doc of row.documents) earlierFiles.add(assetIdentity(doc.url));
      }
    }
  }
  const series = new Map(candidate.series.map(group => [group.brandSlug + "/" + group.seriesSlug, group]));
  for (const group of active.series) {
    const route = group.brandSlug + "/" + group.seriesSlug;
    const nextGroup = series.get(route);
    insist(nextGroup && nextGroup.brand === group.brand && nextGroup.series === group.series, "Missing series: " + route);
    const nextRecords = new Map(nextGroup.records.map(record => [identity(record), record]));
    for (const before of group.records) {
      let next = nextRecords.get(identity(before));
      if (before.kind === "NOA" && !editions(before.code).length) {
        // County history often omits a code. A later official decision can supply
        // one. Never guess which edition replaces an undated, ambiguous entry.
        const matches = nextGroup.records.filter(record => record.kind === "NOA" && record.id === before.id);
        if (!next && matches.length === 1) next = matches[0];
        for (const match of matches) checkReviewedRecord(group, before, match, candidate.asOf);
      }
      const scope = route + " / " + (before.id || before.product);
      insist(next, "Lost record or code edition: " + scope);
      documentCoverage(before.documents, next.documents, scope);
      checkReviewedRecord(group, before, next, candidate.asOf);
      if (wasReviewed(before.id) && before.kind === "FL") {
        const previousFiles = new Set(before.documents.map(doc => assetIdentity(doc.url)));
        const replacementFiles = new Set(next.documents.map(doc => assetIdentity(doc.url)));
        if ([...previousFiles].some(file => !replacementFiles.has(file))) {
          insist(![...replacementFiles].some(file => !previousFiles.has(file) && earlierFiles.has(file)),
            "Reviewed variant received a file from another product: " + scope);
        }
      }
    }
  }
  documentCoverage(active.annexes, candidate.annexes, "annexes",
    annex => JSON.stringify([annex.applicationId.replace(/-R0$/, ""), registryIdentity(annex.registryUrl), annex.type]));
  documentCoverage(active.publications, candidate.publications, "manufacturer publications",
    entry => JSON.stringify([entry.publisher, entry.title]));
  return candidate;
}

module.exports = { source, buildSnapshot, validateCoverage };

if (require.main === module) {
  const { values } = parseArgs({ options: { input: { type: "string" }, "source-file": { type: "string" } } });
  insist(!(values.input && values["source-file"]), "Specify one source file");
  const { syncAtlas } = require("./sync-atlas.cjs"); // eslint-disable-line @typescript-eslint/no-require-imports
  syncAtlas({ sourceFile: values.input ?? values["source-file"] })
    .then(result => console.log(JSON.stringify(result, null, 2)))
    .catch(error => { console.error("Atlas import failed:", error.message); process.exitCode = 1; });
}

import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { createSeedProject } from "../data/seedProject";
import type { KnowledgeWork } from "../types/studio";
import {
  computeKnowledgeStats,
  getApprovalBlockers,
  isEligibleForRag,
  isLegacyNasaWork,
  isValidRealSha256,
  retrieveApprovedContext,
  retrieveApprovedVisualContext,
  sanitizeAndUpgradeKnowledgeLibrary,
} from "./knowledgeRag";
import { buildManhwaCraftRagPack } from "./manhwaCraftRag";
import { buildMegaLegalCorpus } from "./megaLegalCorpus";
import { resolvePanelBackgroundExtras, compilePanelPrompt } from "./promptCompiler";
import { buildHybridFusionBlueprint } from "./ragFusionEngine";

function makeCompliantFixture(overrides: Partial<KnowledgeWork> = {}): KnowledgeWork {
  const realBytes = Buffer.from("Project Gutenberg verified sample text payload for test.", "utf-8");
  const realSha = crypto.createHash("sha256").update(realBytes).digest("hex");
  return {
    id: "kw-test-compliant-1",
    title: "Test Compliant Public Domain Treatise on Composition",
    creator: "Verified Author (1850-1910)",
    authorDeathYear: "1910",
    yearAndOrigin: "1899",
    editionYear: "1899",
    language: "en",
    sourceUrl: "https://www.gutenberg.org/ebooks/99999",
    licenseName: "Project Gutenberg (verified PD fixture)",
    licenseUrl: "https://www.gutenberg.org/policy/license.html",
    assetType: "reference",
    domain: "style_guide",
    sourceKind: "archive",
    tags: ["composition", "style", "notan"],
    autoDiscovered: false,
    rightsStatus: "approved",
    permissions: {
      storeFull: true,
      analyze: true,
      retrieveInGeneration: true,
      derivatives: false,
      republish: false,
    },
    attributionNotice: "Verified test fixture.",
    sha256: realSha,
    hasFullText: true,
    filePath: "data/rag-corpus/test-fixture.txt",
    byteSize: realBytes.byteLength,
    usPublicDomainStatus: "likely_pd",
    jordanPublicDomainStatus: "likely_pd",
    verificationStatus: "verified",
    verificationIssues: [],
    verifiedAt: "2026-12-22",
    excerptOrNotes: "Notan composition balance and high contrast ink framing rules for testing retrieval.",
    reviewedAt: "2026-12-22",
    reviewerName: "Audit Test",
    revokedAt: null,
    ...overrides,
  };
}

test("built-in packs contain zero NASA entries, zero fake SHA-256 hashes, zero duplicate IDs or URLs, and reject #25113 and #5200", () => {
  const craftPack = buildManhwaCraftRagPack();
  const megaCorpus = buildMegaLegalCorpus();
  const combined = [...craftPack, ...megaCorpus];

  assert.equal(combined.filter((w) => isLegacyNasaWork(w)).length, 0, "No NASA entries allowed");

  const ids = combined.map((w) => w.id);
  assert.equal(new Set(ids).size, ids.length, "All IDs must be strictly unique");
  assert.equal(ids.includes("kw-book-odyssey-variations"), false, "Duplicate Odyssey entry must be removed");

  // No placeholder or fake SHA-256 anywhere
  for (const w of combined) {
    assert.equal(w.sha256, "", `Built-in entry ${w.id} has no local file so sha256 must be empty`);
    assert.equal(w.hasFullText, false, `Built-in entry ${w.id} must declare hasFullText: false`);
    assert.equal(w.permissions.retrieveInGeneration, false, `Built-in entry ${w.id} must be blocked from RAG until verified & hashed`);
    assert.equal(isEligibleForRag(w), false, `Built-in entry ${w.id} must NOT be eligible for RAG`);
  }

  // Known broken/copyrighted Gutenberg IDs must be strictly rejected
  const crane = combined.find((w) => w.id === "kw-art-crane-lineform");
  assert.ok(crane);
  assert.equal(crane.rightsStatus, "rejected");
  assert.equal(crane.verificationStatus, "mismatch");

  const metamorphosis = combined.find((w) => w.id === "kw-book-metamorphosis");
  assert.ok(metamorphosis);
  assert.equal(metamorphosis.rightsStatus, "rejected");
  assert.equal(metamorphosis.verificationStatus, "copyrighted");

  // Seed project retrieval must return 0 items because none are verified + downloaded + hashed yet
  const seed = createSeedProject();
  assert.equal(retrieveApprovedContext(seed.knowledgeLibrary, "style notan odyssey dracula", 10, "all").length, 0);
  assert.equal(retrieveApprovedVisualContext(seed.knowledgeLibrary, "notan lighting composition", 10).length, 0);

  const seedStats = computeKnowledgeStats(seed.knowledgeLibrary);
  assert.equal(seedStats.approvedEligible, 0);
  assert.equal(seedStats.withRealHash, 0);
  assert.ok(seedStats.rejected >= 3, "At least kw-4, #25113, and #5200 must be rejected");
});

test("pending, restricted, rejected, revoked, and removed entries are NEVER retrieved even with valid hashes", () => {
  const compliant = makeCompliantFixture();
  const pending = makeCompliantFixture({ id: "kw-pending", title: "Notan Pending", rightsStatus: "pending" });
  const restricted = makeCompliantFixture({ id: "kw-restricted", title: "Notan Restricted", rightsStatus: "restricted" });
  const rejected = makeCompliantFixture({ id: "kw-rejected", title: "Notan Rejected", rightsStatus: "rejected" });
  const revoked = makeCompliantFixture({
    id: "kw-revoked",
    title: "Notan Revoked",
    rightsStatus: "revoked",
    revokedAt: "2026-12-22",
  });
  const approvedButRevokedDate = makeCompliantFixture({
    id: "kw-approved-revoked-ts",
    title: "Notan Revoked TS",
    rightsStatus: "approved",
    revokedAt: "2026-12-22",
  });
  const approvedButFlagFalse = makeCompliantFixture({
    id: "kw-approved-flag-false",
    title: "Notan Flag False",
    permissions: { ...compliant.permissions, retrieveInGeneration: false },
  });

  const library = [compliant, pending, restricted, rejected, revoked, approvedButRevokedDate, approvedButFlagFalse];

  const textHits = retrieveApprovedContext(library, "Notan composition", 10, "all");
  assert.deepEqual(
    textHits.map((h) => h.workId),
    ["kw-test-compliant-1"],
    "ONLY the compliant approved entry may be returned",
  );

  const visualHits = retrieveApprovedVisualContext(library, "Notan composition", 10);
  assert.deepEqual(visualHits.map((h) => h.workId), ["kw-test-compliant-1"]);

  // Deleting/removing the compliant item must guarantee 0 hits (never fallback to quarantined entries)
  const afterDelete = library.filter((w) => w.id !== "kw-test-compliant-1");
  assert.equal(retrieveApprovedContext(afterDelete, "Notan composition", 10, "all").length, 0);
  assert.equal(retrieveApprovedVisualContext(afterDelete, "Notan composition", 10).length, 0);
});

test("retrieval blocks fake SHA-256 hashes, missing files, search URLs, license URLs, missing CC BY attribution, and unverified/copyrighted entries", () => {
  const badEntries: KnowledgeWork[] = [
    makeCompliantFixture({ id: "bad-no-hash", sha256: "" }),
    makeCompliantFixture({ id: "bad-fake-a1", sha256: "a1c0de1100000000000000000000000000000000000000000000000000000091" }),
    makeCompliantFixture({ id: "bad-fake-b2", sha256: "b2d0fe2200000000000000000000000000000000000000000000000000000201" }),
    makeCompliantFixture({ id: "bad-fake-c3", sha256: "c3e1aa3300000000000000000000000000000000000000000000000000000301" }),
    makeCompliantFixture({ id: "bad-fake-zeros", sha256: "0".repeat(64) }),
    makeCompliantFixture({ id: "bad-no-file", hasFullText: false, imageDataUrl: null }),
    makeCompliantFixture({ id: "bad-search-url", sourceUrl: "https://archive.org/search?query=test" }),
    makeCompliantFixture({ id: "bad-license-as-source", sourceUrl: "https://creativecommons.org/licenses/by/4.0/" }),
    makeCompliantFixture({ id: "bad-no-license-url", licenseUrl: "" }),
    makeCompliantFixture({ id: "bad-ccby-no-attr", licenseName: "CC BY 4.0", requiredAttribution: "" }),
    makeCompliantFixture({ id: "bad-unverified", verificationStatus: "unverified" }),
    makeCompliantFixture({ id: "bad-mismatch", verificationStatus: "mismatch" }),
    makeCompliantFixture({ id: "bad-copyrighted", verificationStatus: "copyrighted" }),
    makeCompliantFixture({ id: "bad-jo-uncertain", jordanPublicDomainStatus: "uncertain" }),
    makeCompliantFixture({ id: "bad-us-copyrighted", usPublicDomainStatus: "copyrighted" }),
  ];

  for (const item of badEntries) {
    assert.ok(getApprovalBlockers(item).length > 0, `Expected blockers for ${item.id}`);
    assert.equal(isEligibleForRag(item), false, `Expected ${item.id} to be blocked from RAG`);
  }

  assert.equal(retrieveApprovedContext(badEntries, "Notan composition", 20, "all").length, 0);
  assert.equal(isValidRealSha256("a1c0de1100000000000000000000000000000000000000000000000000000091"), false);
  assert.equal(isValidRealSha256(makeCompliantFixture().sha256), true);
});

test("sanitizeAndUpgradeKnowledgeLibrary strips fake hashes, removes duplicates, downgrades unverified approved entries, and preserves revoked state", () => {
  const legacyFakeApproved: KnowledgeWork = {
    ...makeCompliantFixture({
      id: "kw-legacy-fake",
      title: "Fake Approved Legacy",
      sourceUrl: "https://www.gutenberg.org/ebooks/12345",
      sha256: "b2d0fe2200000000000000000000000000000000000000000000000000000999",
      hasFullText: true,
    }),
  };
  const duplicateOdyssey: KnowledgeWork = {
    ...makeCompliantFixture({
      id: "kw-book-odyssey-variations",
      title: "Duplicate Odyssey",
      sourceUrl: "https://www.gutenberg.org/ebooks/1727",
    }),
  };
  const revokedStyleGuide: KnowledgeWork = {
    ...buildManhwaCraftRagPack().find((w) => w.id === "kw-style-genre-matrix")!,
    rightsStatus: "revoked",
    revokedAt: "2026-05-01T00:00:00.000Z",
  };

  const upgraded = sanitizeAndUpgradeKnowledgeLibrary([
    legacyFakeApproved,
    duplicateOdyssey,
    revokedStyleGuide,
  ]);

  assert.equal(upgraded.some((w) => w.id === "kw-book-odyssey-variations"), false);
  const keptLegacy = upgraded.find((w) => w.id === "kw-legacy-fake");
  assert.ok(keptLegacy);
  assert.equal(keptLegacy.sha256, "", "Fake hash must be stripped");
  assert.equal(keptLegacy.rightsStatus, "pending", "Unbacked approved item must be downgraded to pending");
  assert.equal(keptLegacy.permissions.retrieveInGeneration, false);

  const keptRevoked = upgraded.find((w) => w.id === "kw-style-genre-matrix");
  assert.ok(keptRevoked);
  assert.equal(keptRevoked.rightsStatus, "revoked");
  assert.equal(keptRevoked.excerptOrNotes, "", "Revoked item must have retrievable notes purged");

  const stats = computeKnowledgeStats(upgraded);
  assert.equal(stats.approvedEligible, 0);
});

test("sanitizeAndUpgradeKnowledgeLibrary preserves approved status on verified canonical entries with real SHA-256 and blocks rejected canonical entries", () => {
  const realBytes = Buffer.from("Canonical public domain treatise real full text payload.", "utf-8");
  const realSha = crypto.createHash("sha256").update(realBytes).digest("hex");
  const canonicalBook = buildMegaLegalCorpus().find((w) => w.id === "kw-book-monte-cristo")!;
  const approvedCanonical: KnowledgeWork = {
    ...canonicalBook,
    sha256: realSha,
    hasFullText: true,
    filePath: "data/rag-corpus/files/literature/kw-book-monte-cristo.txt",
    byteSize: realBytes.byteLength,
    chunksCount: 12,
    indexedModel: "bm25-lexical",
    indexedAt: "2026-12-23T00:00:00.000Z",
    verificationStatus: "verified",
    verificationIssues: [],
    usPublicDomainStatus: "likely_pd",
    jordanPublicDomainStatus: "likely_pd",
    rightsStatus: "approved",
    reviewedAt: "2026-12-23",
    reviewerName: "مراجعة المالك",
    permissions: {
      storeFull: true,
      analyze: true,
      retrieveInGeneration: true,
      derivatives: false,
      republish: false,
    },
  };

  // Rejected/copyrighted canonical item must stay rejected even if tampered to approved
  const copyrightedCanonical = buildMegaLegalCorpus().find((w) => w.id === "kw-book-metamorphosis")!;
  const tamperedCopyrighted: KnowledgeWork = {
    ...copyrightedCanonical,
    sha256: realSha,
    hasFullText: true,
    filePath: "data/rag-corpus/files/literature/meta.txt",
    usPublicDomainStatus: "likely_pd",
    jordanPublicDomainStatus: "likely_pd",
    rightsStatus: "approved",
    permissions: approvedCanonical.permissions,
  };

  const upgraded = sanitizeAndUpgradeKnowledgeLibrary([approvedCanonical, tamperedCopyrighted]);

  const keptApproved = upgraded.find((w) => w.id === "kw-book-monte-cristo");
  assert.ok(keptApproved);
  assert.equal(keptApproved.rightsStatus, "approved");
  assert.equal(keptApproved.permissions.retrieveInGeneration, true);
  assert.equal(keptApproved.chunksCount, 12);
  assert.equal(keptApproved.reviewerName, "مراجعة المالك");
  assert.equal(isEligibleForRag(keptApproved), true);

  const keptBlocked = upgraded.find((w) => w.id === "kw-book-metamorphosis");
  assert.ok(keptBlocked);
  assert.equal(keptBlocked.rightsStatus, "rejected");
  assert.equal(keptBlocked.permissions.retrieveInGeneration, false);
});

test("buildHybridFusionBlueprint creates quarantined draft without fake SHA-256", () => {
  const f1 = makeCompliantFixture({ id: "kw-f1", domain: "success", title: "Success Test" });
  const f2 = makeCompliantFixture({ id: "kw-f2", domain: "deception", title: "Deception Test" });
  const fusion = buildHybridFusionBlueprint({ textSources: [f1, f2], visualSources: [] });
  assert.equal(fusion.work.sha256, "");
  assert.equal(fusion.work.rightsStatus, "pending");
  assert.equal(fusion.work.permissions.retrieveInGeneration, false);
  assert.equal(isEligibleForRag(fusion.work), false);
});

test("resolvePanelBackgroundExtras inherits Environment defaultExtras when panel override is undefined and respects explicit none", () => {
  const project = createSeedProject();
  const ch1 = project.chapters[0];
  const basePanel = ch1.panels[0];
  const env = project.environments.find((e) => e.id === basePanel.environmentId)!;

  const envWithMarket = { ...env, defaultExtras: "busy-street-market" as const };
  const inheritedPanel = { ...basePanel, backgroundExtras: undefined };
  assert.equal(resolvePanelBackgroundExtras(inheritedPanel, envWithMarket), "busy-street-market");

  const explicitNonePanel = { ...basePanel, backgroundExtras: "none" as const };
  assert.equal(resolvePanelBackgroundExtras(explicitNonePanel, envWithMarket), "none");

  const projectWithMarketEnv = {
    ...project,
    environments: project.environments.map((e) => (e.id === envWithMarket.id ? envWithMarket : e)),
  };
  const compiledInherited = compilePanelPrompt(projectWithMarketEnv, inheritedPanel, ch1);
  assert.match(compiledInherited.compactImagePrompt, /Background: Bustling distant market crowd/i);
  assert.match(compiledInherited.structuredText, /BACKGROUND EXTRAS \(BUSY MARKET CROWD\)/i);

  const compiledNone = compilePanelPrompt(projectWithMarketEnv, explicitNonePanel, ch1);
  assert.match(compiledNone.structuredText, /BACKGROUND EXTRAS: None/i);
  assert.doesNotMatch(compiledNone.compactImagePrompt, /Bustling distant market crowd/i);
});

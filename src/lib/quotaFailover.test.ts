import assert from "node:assert/strict";
import test from "node:test";
import { createSeedProject } from "../data/seedProject";
import {
  buildFailoverQueue,
  buildIdentityLockSummary,
  buildQuotaEntries,
  createEmptyQuotaLedger,
  isQuotaOrRateLimitError,
  summarizeQuotaTotals,
} from "./quotaFailover";
import { analyzeProjectLinks, autoRepairProjectLinks } from "./projectLinker";

test("isQuotaOrRateLimitError recognizes 429, RESOURCE_EXHAUSTED, and quota messages", () => {
  assert.equal(isQuotaOrRateLimitError(new Error("HTTP 429 Too Many Requests")), true);
  assert.equal(isQuotaOrRateLimitError(new Error("RESOURCE_EXHAUSTED: quota exceeded")), true);
  assert.equal(isQuotaOrRateLimitError(new Error("UPSTREAM_429")), true);
  assert.equal(isQuotaOrRateLimitError(new Error("Invalid JSON syntax")), false);
});

test("buildFailoverQueue skips only real 429 cooldown, live zero-remaining, or explicit custom cap providers, and computes real usage totals", () => {
  const ledger = createEmptyQuotaLedger("2026-12-22");
  // Estimated provider with NO custom limit must NOT be skipped even if usedToday >= defaultDailyLimit
  ledger.providers["gemini-server"].usedToday = 260;

  // Live provider with real 0 remaining must be skipped
  ledger.providers["groq-free"].source = "live";
  ledger.providers["groq-free"].liveLimitRequests = 100;
  ledger.providers["groq-free"].liveRemainingRequests = 0;

  // Provider in real 429 cooldown must be skipped
  ledger.providers["gemini-image"].usedToday = 5;
  ledger.providers["gemini-image"].cooldownUntil = new Date(Date.now() + 120_000).toISOString();

  ledger.providers["cloudflare-ai"].usedToday = 10;

  const configured = {
    "gemini-server": true,
    "groq-free": true,
    "gemini-image": true,
    "cloudflare-ai": true,
    "pollinations-free": true,
    comfyui: false,
  };

  const textRes = buildFailoverQueue("groq-free", "text", configured, ledger);
  assert.deepEqual(textRes.skippedExhausted, ["groq-free"]);
  assert.deepEqual(textRes.queue, ["gemini-server"]);

  const imgRes = buildFailoverQueue("gemini-image", "image", configured, ledger);
  assert.deepEqual(imgRes.skippedExhausted, ["gemini-image"]);
  assert.deepEqual(imgRes.queue, ["cloudflare-ai", "pollinations-free"]);

  const entries = buildQuotaEntries(ledger, configured);
  assert.equal(entries.find((e) => e.providerId === "gemini-server")?.customLimitSet, false);
  const totals = summarizeQuotaTotals(entries);
  assert.equal(totals.textUsedToday, 260);
  assert.equal(totals.imageUsedToday, 15);
  assert.equal(totals.liveTextLimit, 100);
  assert.equal(totals.liveTextRemaining, 0);
  assert.equal(totals.exhaustedCount, 2);
  assert.equal(totals.readyImageProviders, 2);
});

test("buildIdentityLockSummary produces concise preserved character/style summary", () => {
  const summary = buildIdentityLockSummary({
    styleName: "مانهوا كورية",
    characterNames: ["طارق المنير", "ليلى الحداد"],
    environmentName: "مرصد الرماد",
    seed: 77421,
    hasCharacterRefs: true,
  });
  assert.ok(summary.includes("طارق المنير"));
  assert.ok(summary.includes("seed:77421"));
  assert.ok(summary.includes("مراجع بصرية"));
});

test("analyzeProjectLinks and autoRepairProjectLinks fix missing panel links and continuity", () => {
  const project = createSeedProject();
  const broken = {
    ...project,
    chapters: project.chapters.map((ch, idx) =>
      idx === 0
        ? {
            ...ch,
            panels: ch.panels.map((p, pIdx) =>
              pIdx === 1
                ? {
                    ...p,
                    characterIds: [],
                    outfitId: undefined,
                    environmentId: "",
                    priorState: "",
                    resultingState: "",
                  }
                : p,
            ),
          }
        : ch,
    ),
  };

  const before = analyzeProjectLinks(broken);
  assert.ok(before.unlinkedPanels >= 1);
  assert.ok(before.missingContinuityCount >= 1);

  const repaired = autoRepairProjectLinks(broken);
  assert.ok(repaired.totalFixes >= 3);

  const after = analyzeProjectLinks(repaired.updatedProject);
  assert.equal(after.unlinkedPanels, 0);
  assert.equal(after.missingContinuityCount, 0);
});

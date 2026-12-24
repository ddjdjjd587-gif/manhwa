import assert from "node:assert/strict";
import test from "node:test";
import { createSeedProject } from "../data/seedProject";
import {
  isLocalAheadOfServer,
  mergeProjectRecords,
  reconcileReloadProjects,
} from "./projectMerge";
import { buildKeepaliveEntityPatches, computeCriticalAssetsSignature } from "./storeSync";

test("computeCriticalAssetsSignature reacts immediately to character, environment, angle, cover, draft, and panel changes", () => {
  const base = createSeedProject();
  const s0 = computeCriticalAssetsSignature([base]);

  // Character portrait change
  const withChar = {
    ...base,
    characters: base.characters.map((c, idx) =>
      idx === 0 ? { ...c, portraitUrl: "/api/media/new-char.jpg" } : c,
    ),
  };
  assert.notEqual(computeCriticalAssetsSignature([withChar]), s0);

  // Environment sheet & split angles change
  const withEnv = {
    ...base,
    environments: base.environments.map((e, idx) =>
      idx === 0 ? { ...e, referenceUrl: "/api/media/new-env.jpg" } : e,
    ),
  };
  const sEnv = computeCriticalAssetsSignature([withEnv]);
  assert.notEqual(sEnv, s0);

  const withAngles = {
    ...withEnv,
    environments: withEnv.environments.map((e, idx) =>
      idx === 0
        ? {
            ...e,
            referenceAngles: {
              establishing: "/api/media/a.jpg",
              reverse: "/api/media/b.jpg",
              depth: "/api/media/c.jpg",
              splitAt: "2026-12-23T12:55:00.000Z",
            },
          }
        : e,
    ),
  };
  assert.notEqual(computeCriticalAssetsSignature([withAngles]), sEnv);

  // Chapter cover & series cover changes
  const withCover = {
    ...base,
    chapters: base.chapters.map((ch, idx) =>
      idx === 0 ? { ...ch, coverImageUrl: "/api/media/cover.jpg" } : ch,
    ),
  };
  assert.notEqual(computeCriticalAssetsSignature([withCover]), s0);

  const withSeriesCover = {
    ...base,
    seriesCoverUrl: "/api/media/series-cover.jpg",
  };
  assert.notEqual(computeCriticalAssetsSignature([withSeriesCover]), s0);

  // Chapter draft revision change
  const withDraft = {
    ...base,
    chapters: base.chapters.map((ch, idx) =>
      idx === 0
        ? {
            ...ch,
            activeRevisionId: "rev-new",
            revisions: [...ch.revisions, { ...ch.revisions[0], id: "rev-new", text: "نص مسودة جديدة" }],
          }
        : ch,
    ),
  };
  assert.notEqual(computeCriticalAssetsSignature([withDraft]), s0);

  // Panel image change
  const withPanelImg = {
    ...base,
    chapters: base.chapters.map((ch, idx) =>
      idx === 0
        ? {
            ...ch,
            panels: ch.panels.map((p, pi) =>
              pi === 0 ? { ...p, imageUrl: "/api/media/panel-1.jpg" } : p,
            ),
          }
        : ch,
    ),
  };
  assert.notEqual(computeCriticalAssetsSignature([withPanelImg]), s0);

  // RAG fusion approval & chunksCount change
  const withApprovedRag = {
    ...base,
    knowledgeLibrary: [
      {
        ...base.knowledgeLibrary[0],
        id: "kw-fusion-test-1",
        rightsStatus: "approved" as const,
        chunksCount: 3,
        sha256: "abc123",
      },
      ...base.knowledgeLibrary,
    ],
  };
  assert.notEqual(computeCriticalAssetsSignature([withApprovedRag]), s0);

  // Identical state keeps identical signature
  assert.equal(computeCriticalAssetsSignature([base]), s0);
});

test("mergeProjectRecords keeps newer regenerated portrait, series cover, populated chapter plan, and approved RAG work", () => {
  const base = createSeedProject();
  const staleIncoming = {
    ...base,
    seriesCoverUrl: "/api/media/old-series.jpg",
    seriesCoverUpdatedAt: "2026-12-23T10:00:00.000Z",
    characters: base.characters.map((c, idx) =>
      idx === 0
        ? {
            ...c,
            portraitUrl: "/api/media/old-char.jpg",
            portraitUpdatedAt: "2026-12-23T10:00:00.000Z",
          }
        : c,
    ),
    chapters: base.chapters.map((ch, idx) =>
      idx === 0
        ? {
            ...ch,
            plan: {
              ...ch.plan,
              version: 4,
              scenes: [],
              updatedAt: "2026-12-23T10:00:00.000Z",
            },
          }
        : ch,
    ),
  };

  const serverNewer = {
    ...base,
    seriesCoverUrl: "/api/media/new-series.jpg",
    seriesCoverUpdatedAt: "2026-12-23T11:00:00.000Z",
    characters: base.characters.map((c, idx) =>
      idx === 0
        ? {
            ...c,
            portraitUrl: "/api/media/regenerated-char.jpg",
            portraitUpdatedAt: "2026-12-23T11:00:00.000Z",
            sheetLayout: "turnaround-4" as const,
            referenceApproved: true,
          }
        : c,
    ),
    chapters: base.chapters.map((ch, idx) =>
      idx === 0
        ? {
            ...ch,
            plan: {
              ...ch.plan,
              version: 3,
              approvalStatus: "approved" as const,
              updatedAt: "2026-12-23T11:00:00.000Z",
              scenes: [
                {
                  id: "sc-1",
                  title: "مشهد الافتتاح",
                  locationName: "المحطة",
                  timeOfDay: "ليل",
                  charactersInScene: ["خالد"],
                  conflict: "اختفاء",
                  outcomeShift: "صدمة",
                },
              ],
            },
          }
        : ch,
    ),
    knowledgeLibrary: [
      {
        ...base.knowledgeLibrary[0],
        id: "kw-fusion-keep",
        rightsStatus: "approved" as const,
        hasFullText: true,
        sha256: "feedface",
      },
      ...base.knowledgeLibrary,
    ],
  };

  const merged = mergeProjectRecords(staleIncoming, serverNewer, {
    includeMissingEntitiesFromOther: true,
  }).project;

  assert.equal(merged.seriesCoverUrl, "/api/media/new-series.jpg");
  assert.equal(merged.characters[0].portraitUrl, "/api/media/regenerated-char.jpg");
  assert.equal(merged.characters[0].sheetLayout, "turnaround-4");
  assert.equal(merged.chapters[0].plan.scenes.length, 1);
  assert.equal(merged.chapters[0].plan.approvalStatus, "approved");
  assert.ok(merged.knowledgeLibrary.some((k) => k.id === "kw-fusion-keep" && k.rightsStatus === "approved"));
});

test("reconcileReloadProjects preserves local work when server rolled back or local has newer edits", () => {
  const serverOld = createSeedProject();
  const localNew = {
    ...serverOld,
    seriesCoverUrl: "/api/media/latest-cover.jpg",
    seriesCoverUpdatedAt: "2026-12-23T14:35:00.000Z",
    characters: serverOld.characters.map((c, idx) =>
      idx === 0
        ? {
            ...c,
            portraitUrl: "/api/media/latest-char.jpg",
            portraitUpdatedAt: "2026-12-23T14:35:00.000Z",
          }
        : c,
    ),
  };

  assert.equal(isLocalAheadOfServer([localNew], [serverOld]), true);

  // Case 1: Server container restarted to older revision
  const resRollback = reconcileReloadProjects({
    localProjects: [localNew],
    serverProjects: [serverOld],
    localDirty: false,
    knownServerRevision: 17,
    serverRevision: 13,
  });
  assert.equal(resRollback.preferLocal, true);
  assert.equal(resRollback.needsServerSync, true);
  assert.equal(resRollback.reason, "server-rollback");
  assert.equal(resRollback.projects[0].characters[0].portraitUrl, "/api/media/latest-char.jpg");
  assert.equal(resRollback.projects[0].seriesCoverUrl, "/api/media/latest-cover.jpg");

  // Case 2: Unsaved dirty edits before F5
  const resDirty = reconcileReloadProjects({
    localProjects: [localNew],
    serverProjects: [serverOld],
    localDirty: true,
    knownServerRevision: 17,
    serverRevision: 17,
  });
  assert.equal(resDirty.preferLocal, true);
  assert.equal(resDirty.reason, "local-dirty");
  assert.equal(resDirty.projects[0].characters[0].portraitUrl, "/api/media/latest-char.jpg");

  // Case 3: Server is strictly newer (e.g. automated run completed on server)
  const serverAhead = {
    ...serverOld,
    characters: serverOld.characters.map((c, idx) =>
      idx === 0
        ? {
            ...c,
            portraitUrl: "/api/media/server-brand-new.jpg",
            portraitUpdatedAt: "2026-12-23T15:00:00.000Z",
          }
        : c,
    ),
  };
  const resServerAuth = reconcileReloadProjects({
    localProjects: [serverOld],
    serverProjects: [serverAhead],
    localDirty: false,
    knownServerRevision: 17,
    serverRevision: 18,
  });
  assert.equal(resServerAuth.preferLocal, false);
  assert.equal(resServerAuth.reason, "server-authoritative");
  assert.equal(resServerAuth.projects[0].characters[0].portraitUrl, "/api/media/server-brand-new.jpg");
});

test("buildKeepaliveEntityPatches produces compact <55KB patches for covers, characters, plans, panels, and RAG", () => {
  const prev = createSeedProject();
  const curr = {
    ...prev,
    seriesCoverUrl: "/api/media/new-series-cover.jpg",
    seriesCoverUpdatedAt: "2026-12-23T14:40:00.000Z",
    characters: prev.characters.map((c, idx) =>
      idx === 0
        ? { ...c, portraitUrl: "/api/media/c0-new.jpg", portraitUpdatedAt: "2026-12-23T14:40:00.000Z" }
        : c,
    ),
    chapters: prev.chapters.map((ch, idx) =>
      idx === 0
        ? {
            ...ch,
            plan: {
              ...ch.plan,
              version: ch.plan.version + 1,
              approvalStatus: "approved" as const,
            },
          }
        : ch,
    ),
    knowledgeLibrary: [
      {
        ...prev.knowledgeLibrary[0],
        id: "kw-fusion-patch-test",
        rightsStatus: "approved" as const,
      },
      ...prev.knowledgeLibrary,
    ],
  };

  const patches = buildKeepaliveEntityPatches([prev], [curr]);
  assert.ok(patches.some((p) => p.kind === "project-meta" && p.patch.seriesCoverUrl === "/api/media/new-series-cover.jpg"));
  assert.ok(patches.some((p) => p.kind === "character" && p.entityId === curr.characters[0].id));
  assert.ok(patches.some((p) => p.kind === "chapter" && p.chapterId === curr.chapters[0].id));
  assert.ok(patches.some((p) => p.kind === "knowledge-work" && p.entityId === "kw-fusion-patch-test"));
  for (const p of patches) {
    assert.ok(JSON.stringify(p).length < 55_000, `Patch ${p.kind} exceeded 55KB`);
  }
});

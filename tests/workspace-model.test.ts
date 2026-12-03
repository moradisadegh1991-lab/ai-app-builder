import { describe, expect, it } from "vitest";
import {
  currentSection,
  nextAction,
  workspaceFacts,
  workspacePrimaryState,
  workspaceSections,
} from "../src/components/workspace/model";
import type { ProjectView } from "../src/lib/projects";

const base = {
  id: "p1",
  name: "Cafe",
  kind: "website",
  hosting: "vercel",
  vpsProvider: null,
  status: "draft",
  spec: null,
  specApprovedAt: null,
  generation: null,
  build: null,
  deployment: null,
  vps: null,
  repo: null,
  workflow: null,
  cost: { pricedCalls: 0, unpricedCalls: 0, heldCalls: 0, estimatedToman: 0 },
} as unknown as ProjectView;

const view = (patch: Record<string, unknown>) => ({ ...base, ...patch }) as unknown as ProjectView;
const code = { kind: "code", files: [{ path: "src/App.tsx", content: "" }] };
const build = (conclusion: string | null, status = "completed") => ({ id: "b", status, conclusion, createdAt: new Date().toISOString() });

describe("workspace model", () => {
  it("starts at the requirements and suggests analysing the idea", () => {
    expect(currentSection(base)).toBe("requirements");
    expect(nextAction(base, true).section).toBe("requirements");
    const sections = workspaceSections(base, false);
    expect(sections.find((s) => s.id === "code")!.state).toBe("locked");
    expect(sections.some((s) => s.id === "preview")).toBe(false);
  });

  it("moves to code after approval and to build once code exists", () => {
    expect(currentSection(view({ spec: {}, specApprovedAt: "x" }))).toBe("code");
    expect(currentSection(view({ spec: {}, specApprovedAt: "x", generation: code, status: "generated" }))).toBe("build");
  });

  it("asks to connect GitHub before anything is pushed", () => {
    expect(nextAction(view({ spec: {}, specApprovedAt: "x", generation: code, status: "generated" }), false).title).toBe("اتصال GitHub");
  });

  it("flags a failed build as an error and suggests repair", () => {
    const failed = view({ spec: {}, specApprovedAt: "x", generation: code, status: "pushed", build: build("failure") });
    expect(workspaceSections(failed, false).find((s) => s.id === "build")!.state).toBe("error");
    expect(nextAction(failed, true).title).toBe("اصلاح خطای Build");
  });

  it("shows a running build and the live preview only when the site is deployed", () => {
    const running = view({ spec: {}, specApprovedAt: "x", generation: code, status: "pushed", build: build(null, "in_progress") });
    expect(workspaceSections(running, false).find((s) => s.id === "build")!.state).toBe("running");

    const live = view({
      spec: {},
      specApprovedAt: "x",
      generation: code,
      status: "pushed",
      repo: { owner: "o", name: "r", url: "https://github.com/o/r" },
      build: build("success"),
      deployment: { status: "ready", url: "https://cafe.vercel.app" },
    });
    expect(workspaceFacts(live).previewUrl).toBe("https://cafe.vercel.app");
    expect(workspaceSections(live, false).some((s) => s.id === "preview")).toBe(true);
    expect(currentSection(live)).toBe("overview");
  });

  it("never offers a preview for unsafe URLs or for apps", () => {
    expect(workspaceFacts(view({ deployment: { status: "ready", url: "javascript:alert(1)" } })).previewUrl).toBeNull();
    expect(workspaceFacts(view({ kind: "app", deployment: { status: "ready", url: "https://x.app" } })).previewUrl).toBeNull();
  });

  it("uses the VPS agent status for VPS hosting", () => {
    const vps = view({ hosting: "vps", vpsProvider: "own", repo: { owner: "o", name: "r", url: "u" }, vps: { status: "error", registered: true } });
    expect(workspaceFacts(vps).deployFailed).toBe(true);
    expect(workspaceSections(vps, false).find((s) => s.id === "deploy")!.state).toBe("error");
  });

  it("exposes checkpoint resume and actionable error explanation when a workflow fails", () => {
    const failedWf = view({
      workflow: {
        id: "w1",
        kind: "code",
        status: "failed",
        error: "AI provider error 402: balance must be higher",
        tasks: [
          { id: "t1", role: "architect", status: "succeeded", error: null, model: "gpt-5" },
          { id: "t2", role: "frontend", status: "failed", error: "AI provider error 402", model: "gpt-5" },
        ],
        screenshots: [],
        evaluation: null,
      },
    });
    const state = workspacePrimaryState(failedWf, true);
    expect(state.actionKind).toBe("resume-workflow");
    expect(state.tone).toBe("danger");
    expect(state.checkpointCount).toBe(1);
    expect(state.actionLoading).toBe(false);
    expect(state.errorSummary).toContain("اعتبار سرویس هوش مصنوعی");
    expect(state.errorSolution).toContain("Checkpoint");
    expect(state.failedStageLabel).toBeTruthy();
  });

  it("keeps primary navigation button clickable while a team workflow is running", () => {
    const runningWf = view({
      workflow: {
        id: "w2",
        kind: "code",
        status: "running",
        error: null,
        tasks: [{ id: "t1", role: "designer", status: "running", error: null, model: "gpt-5" }],
        screenshots: [],
        evaluation: null,
      },
    });
    const state = workspacePrimaryState(runningWf, true);
    expect(state.running).toBe(true);
    expect(state.actionLoading).toBe(false);
    expect(state.actionKind).toBe("navigate");
    expect(state.tone).toBe("info");
    expect(state.description).toContain("طراح");

    const busyState = workspacePrimaryState(runningWf, true, "در حال ذخیره…");
    expect(busyState.actionLoading).toBe(true);
  });

  it("never displays success while usage settlement or verification is pending", () => {
    const liveBase = {
      spec: {},
      specApprovedAt: "x",
      generation: code,
      status: "pushed",
      repo: { owner: "o", name: "r", url: "https://github.com/o/r" },
      build: build("success"),
      deployment: { status: "ready", url: "https://cafe.vercel.app" },
    };

    const unsettled = view({
      ...liveBase,
      cost: { pricedCalls: 2, unpricedCalls: 0, heldCalls: 1, estimatedToman: 4500 },
    });
    const unsettledState = workspacePrimaryState(unsettled, true);
    expect(unsettledState.settlementPending).toBe(true);
    expect(unsettledState.tone).not.toBe("success");

    const unverified = view({
      ...liveBase,
      workflow: {
        id: "w3",
        kind: "code",
        status: "succeeded",
        error: null,
        tasks: [],
        screenshots: [],
        evaluation: { status: "needs_review", report: {} },
      },
    });
    const unverifiedState = workspacePrimaryState(unverified, true);
    expect(unverifiedState.verificationPending).toBe(true);
    expect(unverifiedState.tone).not.toBe("success");

    const ready = view({
      ...liveBase,
      workflow: {
        id: "w4",
        kind: "code",
        status: "succeeded",
        error: null,
        tasks: [],
        screenshots: [],
        evaluation: { status: "passed", report: {} },
      },
    });
    const readyState = workspacePrimaryState(ready, true);
    expect(readyState.tone).toBe("success");
  });
});

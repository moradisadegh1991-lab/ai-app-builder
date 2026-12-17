import { describe, expect, it } from "vitest";
import { ResponseGate, syncIntervalMs, syncKinds, vercelDeploymentActive } from "../src/components/workspace/sync";
import {
  deployInfo,
  initialWorkspaceError,
  nextAction,
  reconcileSyncedError,
  workspaceFacts,
  workspacePrimaryState,
  workspaceSections,
  type WorkspaceError,
} from "../src/components/workspace/model";
import type { ProjectView } from "../src/lib/projects";

const code = { kind: "code", files: [{ path: "src/App.tsx", content: "" }] };
const repo = { owner: "o", name: "r", url: "https://github.com/o/r" };
const okBuild = { id: "b", status: "completed", conclusion: "success", createdAt: new Date().toISOString() };

const project = (patch: Record<string, unknown> = {}) =>
  ({
    id: "p1",
    name: "Cafe",
    kind: "website",
    hosting: "vercel",
    vpsProvider: null,
    status: "pushed",
    spec: { needsBackend: true },
    specApprovedAt: "x",
    generation: code,
    build: okBuild,
    deployment: null,
    vps: null,
    repo,
    ...patch,
  }) as unknown as ProjectView;

const vercel = (status: string, extra: Record<string, unknown> = {}) => project({ deployment: { status, url: null, error: null, hasDatabase: false, ...extra } });
const vps = (status: string, extra: Record<string, unknown> = {}) => project({ hosting: "vps", vpsProvider: "own", vps: { status, registered: true, stale: false, url: null, ...extra } });

describe("what the page follows (one interval)", () => {
  it("polls Vercel while provisioning AND while deploying, not before or after", () => {
    expect(syncKinds(vercel("provisioning"))).toEqual(["cloud"]);
    expect(syncKinds(vercel("deploying"))).toEqual(["cloud"]);
    expect(syncKinds(vercel("ready"))).toEqual([]);
    expect(syncKinds(vercel("failed"))).toEqual([]);
    expect(syncKinds(project())).toEqual([]);
  });

  it("does not poll the cloud endpoint for non-Vercel projects", () => {
    expect(vercelDeploymentActive(project({ hosting: "vps", deployment: { status: "deploying" } }))).toBe(false);
    expect(syncKinds(project({ hosting: "none", deployment: { status: "deploying" } }))).toEqual([]);
  });

  it("follows a running build, and both build and deployment together", () => {
    const running = { ...okBuild, status: "in_progress", conclusion: null };
    expect(syncKinds(project({ build: running }))).toEqual(["build"]);
    expect(syncKinds(project({ build: running, deployment: { status: "deploying" } }))).toEqual(["build", "cloud"]);
    expect(syncKinds(project({ build: { ...okBuild, status: "queued", conclusion: null } }))).toEqual(["build"]);
  });

  it("follows a VPS install through its project view until it is online or failed", () => {
    expect(syncKinds(vps("pending"))).toEqual(["project"]);
    expect(syncKinds(vps("deploying"))).toEqual(["project"]);
    expect(syncKinds(vps("online"))).toEqual([]);
    expect(syncKinds(vps("error"))).toEqual([]);
  });

  it("uses the faster interval whenever a deployment is followed", () => {
    expect(syncIntervalMs(["cloud"])).toBe(8_000);
    expect(syncIntervalMs(["build", "cloud"])).toBe(8_000);
    expect(syncIntervalMs(["build"])).toBe(10_000);
  });
});

describe("ResponseGate: stale poll responses never overwrite newer state", () => {
  it("accepts a poll that started and finished with nothing else going on", () => {
    const gate = new ResponseGate();
    const token = gate.startPoll()!;
    expect(gate.accept(token)).toBe(true);
  });

  it("drops a poll response that arrives after an operation finished", () => {
    const gate = new ResponseGate();
    const token = gate.startPoll()!; // poll starts with the old state...
    gate.beginOperation(); // ...the user starts provisioning...
    gate.endOperation(); // ...whose response already carries the newer project
    expect(gate.accept(token)).toBe(false); // the older poll must not win
  });

  it("drops a poll response that arrives while an operation is still running", () => {
    const gate = new ResponseGate();
    const token = gate.startPoll()!;
    gate.beginOperation();
    expect(gate.accept(token)).toBe(false);
  });

  it("pauses polling while an operation runs and resumes afterwards", () => {
    const gate = new ResponseGate();
    gate.beginOperation();
    expect(gate.startPoll()).toBeNull();
    gate.beginOperation(); // two operations at once
    gate.endOperation();
    expect(gate.startPoll()).toBeNull();
    gate.endOperation();
    const token = gate.startPoll();
    expect(token).not.toBeNull();
    expect(gate.accept(token!)).toBe(true);
  });

  it("ignores an unmatched endOperation", () => {
    const gate = new ResponseGate();
    gate.endOperation();
    expect(gate.startPoll()).not.toBeNull();
  });
});

describe("deployment lifecycle (Managed Subdomain & ZIP Delivery)", () => {
  it("reports ready only when managed subdomain publishing is live", () => {
    const idle = project({ managedPublish: null });
    expect(deployInfo(idle).phase).toBe("idle");
    expect(workspaceFacts(idle).previewUrl).toBeNull();
    expect(nextAction(idle, true).title).toBe("دریافت ZIP یا استقرار روی زیردامنه");

    const live = project({ managedPublish: { status: "live", subdomain: "cafe", previewPath: "/sites/cafe" } });
    expect(deployInfo(live).phase).toBe("ready");
    expect(workspaceFacts(live).previewUrl).toBe("/sites/cafe");
    expect(nextAction(live, true).title).toBe("وب‌سایت منتشر شده است");
  });

  it("ignores legacy Vercel deployment rows now that managed subdomain + ZIP delivery is used", () => {
    const legacy = vercel("ready", { url: "https://cafe.vercel.app" });
    expect(deployInfo(legacy).phase).toBe("idle");
    expect(workspaceFacts(legacy).previewUrl).toBeNull();
  });
});

describe("deployment lifecycle (VPS) stays separate from Managed Hosting", () => {
  it("has its own phases", () => {
    expect(deployInfo(project({ hosting: "vps", vps: null })).phase).toBe("idle");
    expect(deployInfo(vps("pending", { registered: false })).phase).toBe("waiting");
    expect(deployInfo(vps("deploying")).phase).toBe("deploying");
    expect(deployInfo(vps("online", { url: "https://x.sslip.io" })).phase).toBe("ready");
    expect(deployInfo(vps("error")).phase).toBe("failed");
  });

  it("ignores a stray Vercel deployment row on a VPS project", () => {
    const p = project({ hosting: "vps", vps: null, deployment: { status: "provisioning" } });
    expect(deployInfo(p).phase).toBe("idle");
    expect(workspaceFacts(p).deployRunning).toBe(false);
  });

  it("waits for the installer and offers the auto-repair only for VPS failures", () => {
    expect(nextAction(vps("pending", { registered: false }), true).title).toBe("نصب سرویس روی سرور");
    expect(nextAction(vps("error"), true).description).toContain("اصلاح خودکار");
  });

  it("does not announce a healthy, published site when the agent stopped reporting", () => {
    const stale = vps("online", { url: "https://x.sslip.io", stale: true });
    const info = deployInfo(stale);
    expect(info).toMatchObject({ phase: "ready", attention: true, label: "فعال، بدون گزارش اخیر" });
    expect(nextAction(stale, true)).toMatchObject({ title: "بررسی وضعیت سرور", section: "deploy" });
    expect(nextAction(vps("online", { url: "https://x.sslip.io" }), true).title).toBe("سایت منتشر شده است");
  });

  it("offers a preview only when the agent is online with a safe URL", () => {
    expect(workspaceFacts(vps("deploying", { url: "https://x.sslip.io" })).previewUrl).toBeNull();
    expect(workspaceFacts(vps("online", { url: "https://x.sslip.io" })).previewUrl).toBe("https://x.sslip.io");
  });
});

describe("apps on the device", () => {
  it("are ready once the APK build succeeded", () => {
    expect(deployInfo(project({ kind: "app", hosting: "none" })).phase).toBe("ready");
    expect(deployInfo(project({ kind: "app", hosting: "none", build: null })).phase).toBe("idle");
  });
});

describe("workflow sync error reconciliation (failed -> running -> succeeded)", () => {
  const workflowProject = (
    wfStatus: "failed" | "running" | "succeeded",
    opts: { wfError?: string | null; lastError?: string | null; ready?: boolean } = {},
  ) =>
    project({
      status: wfStatus === "running" ? "generating" : opts.ready ? "pushed" : "failed",
      lastError: opts.lastError ?? null,
      cost: { pricedCalls: 2, unpricedCalls: 0, heldCalls: 0, estimatedToman: 5000 },
      managedPublish: opts.ready ? { status: "live", subdomain: "cafe", previewPath: "/sites/cafe" } : null,
      deployment: null,
      workflow: {
        id: "wf-1",
        kind: "code",
        status: wfStatus,
        error: opts.wfError ?? null,
        tasks:
          wfStatus === "failed"
            ? [
                { id: "t1", role: "architect", status: "succeeded", error: null, model: "gpt-5" },
                { id: "t2", role: "frontend", status: "failed", error: opts.wfError ?? null, model: "gpt-5" },
              ]
            : wfStatus === "running"
              ? [
                  { id: "t1", role: "architect", status: "succeeded", error: null, model: "gpt-5" },
                  { id: "t2", role: "frontend", status: "running", error: null, model: "gpt-5" },
                ]
              : [
                  { id: "t1", role: "architect", status: "succeeded", error: null, model: "gpt-5" },
                  { id: "t2", role: "frontend", status: "succeeded", error: null, model: "gpt-5" },
                ],
        screenshots: [],
        evaluation: wfStatus === "succeeded" ? { status: "passed", report: {} } : null,
      },
    });

  it("clears stale synced error when useProjectSync transitions workflow failed -> running -> succeeded", () => {
    const gate = new ResponseGate();

    // 1. Initial failed workflow with server error
    const failed = workflowProject("failed", {
      wfError: "AI provider error 402: balance must be higher",
      lastError: "AI provider error 402: balance must be higher",
    });
    let errorState: WorkspaceError = initialWorkspaceError(failed);
    expect(errorState).toEqual({ message: "AI provider error 402: balance must be higher", source: "sync" });
    expect(workspacePrimaryState(failed, true, null, errorState).errorSummary).toContain("اعتبار سرویس هوش مصنوعی");

    // 2. Workflow resumes to running (now polled by useProjectSync via syncKinds -> ["project"])
    const running = workflowProject("running", { wfError: null, lastError: null });
    expect(syncKinds(running)).toEqual(["project"]);
    const runningToken = gate.startPoll()!;
    expect(gate.accept(runningToken)).toBe(true);
    errorState = reconcileSyncedError(errorState, running);
    expect(errorState).toBeNull();

    const runningState = workspacePrimaryState(running, true, null, errorState);
    expect(runningState.running).toBe(true);
    expect(runningState.actionLoading).toBe(false);
    expect(runningState.errorSummary).toBeNull();

    // 3. Subsequent poll delivers succeeded workflow (polling stops: syncKinds -> [])
    const succeeded = workflowProject("succeeded", { wfError: null, lastError: null, ready: true });
    expect(syncKinds(succeeded)).toEqual([]);
    const doneToken = gate.startPoll()!;
    expect(gate.accept(doneToken)).toBe(true);
    errorState = reconcileSyncedError(errorState, succeeded);
    expect(errorState).toBeNull();

    const doneState = workspacePrimaryState(succeeded, true, null, errorState);
    expect(doneState.errorSummary).toBeNull();
    expect(doneState.tone).toBe("success");
  });

  it("preserves a fresh user-request error across successful useProjectSync polls", () => {
    const running = workflowProject("running", { wfError: null, lastError: null });
    const succeeded = workflowProject("succeeded", { wfError: null, lastError: null, ready: true });

    // User triggered a request that failed locally with a fresh error.
    let errorState: WorkspaceError = {
      message: "حساب GitHub متصل نیست",
      source: "request",
    };

    // Poll while running must NOT hide the fresh request error.
    errorState = reconcileSyncedError(errorState, running);
    expect(errorState).toEqual({ message: "حساب GitHub متصل نیست", source: "request" });
    expect(workspacePrimaryState(running, true, null, errorState).errorSummary).toContain("GitHub");

    // Poll delivering succeeded must ALSO keep the fresh request error visible until dismissed or retried.
    errorState = reconcileSyncedError(errorState, succeeded);
    expect(errorState).toEqual({ message: "حساب GitHub متصل نیست", source: "request" });
    const afterSuccess = workspacePrimaryState(succeeded, true, null, errorState);
    expect(afterSuccess.errorSummary).toContain("GitHub");
    expect(afterSuccess.tone).toBe("danger");
  });

  it("surfaces a new workflow failure delivered by useProjectSync", () => {
    const running = workflowProject("running", { wfError: null, lastError: null });
    const newlyFailed = workflowProject("failed", {
      wfError: "AI provider error 429",
      lastError: "AI provider error 429",
    });

    let errorState: WorkspaceError = initialWorkspaceError(running);
    expect(errorState).toBeNull();

    errorState = reconcileSyncedError(errorState, newlyFailed);
    expect(errorState).toEqual({ message: "AI provider error 429", source: "sync" });
    expect(workspacePrimaryState(newlyFailed, true, null, errorState).errorSummary).toContain("محدودیت نرخ درخواست");
  });
});

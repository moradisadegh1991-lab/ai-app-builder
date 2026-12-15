export type FastTrackAction =
  | "wait"
  | "generate-spec"
  | "approve-spec"
  | "generate-code"
  | "done"
  | "stop-error";

export const FAST_TRACK_QUERY_PARAM = "fastTrack";

export function fastTrackStorageKey(projectId: string): string {
  return `ideaapp:fast-track:${projectId}`;
}

export interface FastTrackProjectSnapshot {
  spec: unknown;
  specApprovedAt: string | null;
  generation: { files?: readonly unknown[] } | null;
  workflow: { status: string } | null;
}

/**
 * Pure state machine deciding the next automatic step in Fast-Track ("Prompt-to-Live") mode.
 * Guarantees we never fire overlapping requests and immediately stop on any workflow/API error.
 */
export function nextFastTrackAction(input: {
  enabled: boolean;
  busy: boolean;
  teamActive: boolean;
  hasError: boolean;
  project: FastTrackProjectSnapshot;
}): FastTrackAction {
  if (!input.enabled) return "wait";

  const hasCode = Boolean(input.project.generation?.files?.length);
  if (hasCode) return "done";

  if (input.hasError || input.project.workflow?.status === "failed") {
    return "stop-error";
  }

  if (input.busy || input.teamActive) {
    return "wait";
  }

  if (!input.project.spec) {
    return "generate-spec";
  }

  if (!input.project.specApprovedAt) {
    return "approve-spec";
  }

  return "generate-code";
}

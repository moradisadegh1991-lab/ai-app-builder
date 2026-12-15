import { describe, expect, it } from "vitest";
import { fastTrackStorageKey, nextFastTrackAction } from "@/lib/fast-track";
import { appendVoiceTranscript, speechRecognitionLocale } from "@/lib/voice-input";

describe("P4-2 Fast-Track state machine & voice input helpers", () => {
  const emptyProject = {
    spec: null,
    specApprovedAt: null,
    generation: null,
    workflow: null,
  };

  it("progresses cleanly through generate-spec -> approve-spec -> generate-code -> done", () => {
    expect(
      nextFastTrackAction({
        enabled: false,
        busy: false,
        teamActive: false,
        hasError: false,
        project: emptyProject,
      }),
    ).toBe("wait");

    expect(
      nextFastTrackAction({
        enabled: true,
        busy: false,
        teamActive: false,
        hasError: false,
        project: emptyProject,
      }),
    ).toBe("generate-spec");

    expect(
      nextFastTrackAction({
        enabled: true,
        busy: false,
        teamActive: false,
        hasError: false,
        project: {
          ...emptyProject,
          spec: { appName: "Demo", summary: "Demo", screens: [], features: [], dataModel: [], needsBackend: false, primaryColor: "#000", language: "fa" },
        },
      }),
    ).toBe("approve-spec");

    expect(
      nextFastTrackAction({
        enabled: true,
        busy: false,
        teamActive: false,
        hasError: false,
        project: {
          ...emptyProject,
          spec: { appName: "Demo", summary: "Demo", screens: [], features: [], dataModel: [], needsBackend: false, primaryColor: "#000", language: "fa" },
          specApprovedAt: "2026-12-15T13:00:00.000Z",
        },
      }),
    ).toBe("generate-code");

    expect(
      nextFastTrackAction({
        enabled: true,
        busy: false,
        teamActive: false,
        hasError: false,
        project: {
          ...emptyProject,
          generation: {
            files: [{ path: "src/App.tsx", content: "export default function App() { return null; }" }],
          },
        },
      }),
    ).toBe("done");
  });

  it("pauses while busy/active and stops immediately on workflow or request errors", () => {
    expect(
      nextFastTrackAction({
        enabled: true,
        busy: true,
        teamActive: false,
        hasError: false,
        project: emptyProject,
      }),
    ).toBe("wait");

    expect(
      nextFastTrackAction({
        enabled: true,
        busy: false,
        teamActive: true,
        hasError: false,
        project: emptyProject,
      }),
    ).toBe("wait");

    expect(
      nextFastTrackAction({
        enabled: true,
        busy: false,
        teamActive: false,
        hasError: true,
        project: emptyProject,
      }),
    ).toBe("stop-error");

    expect(
      nextFastTrackAction({
        enabled: true,
        busy: false,
        teamActive: false,
        hasError: false,
        project: {
          ...emptyProject,
          workflow: {
            status: "failed",
          },
        },
      }),
    ).toBe("stop-error");

    expect(fastTrackStorageKey("proj-42")).toBe("ideaapp:fast-track:proj-42");
  });

  it("maps UI languages to Web Speech locales and appends transcripts cleanly", () => {
    expect(speechRecognitionLocale("fa")).toBe("fa-IR");
    expect(speechRecognitionLocale("ar")).toBe("ar-SA");
    expect(speechRecognitionLocale("en")).toBe("en-US");

    expect(appendVoiceTranscript("", "  یک فروشگاه   آنلاین  ")).toBe("یک فروشگاه آنلاین");
    expect(appendVoiceTranscript("فروشگاه قهوه", "با سبد خرید")).toBe("فروشگاه قهوه با سبد خرید");
    expect(appendVoiceTranscript("سلام", "   ")).toBe("سلام");
    expect(appendVoiceTranscript("12345", "67890", 8)).toBe("12345 67");
  });
});

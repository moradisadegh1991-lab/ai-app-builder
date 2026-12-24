import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type tsTypes from "typescript";
import type { AppTemplate } from "../db/schema";
import type { GeneratedFile } from "../templates/types";

let cachedTs: typeof tsTypes | null | undefined;
let cachedTsLibDir: string | null | undefined;
const libFileCache = new Map<string, string | null>();

function loadTypeScript(): typeof tsTypes | null {
  if (cachedTs !== undefined) return cachedTs;
  try {
    const req = createRequire(import.meta.url);
    cachedTs = req("typescript") as typeof tsTypes;
    cachedTsLibDir = path.dirname(req.resolve("typescript"));
  } catch {
    cachedTs = null;
    cachedTsLibDir = null;
  }
  return cachedTs;
}

function readTsLibFile(fileName: string): string | null {
  if (!cachedTsLibDir) return null;
  if (libFileCache.has(fileName)) return libFileCache.get(fileName) ?? null;
  const fullPath = path.join(/*turbopackIgnore: true*/ cachedTsLibDir, fileName);
  try {
    if (existsSync(/*turbopackIgnore: true*/ fullPath)) {
      const content = readFileSync(/*turbopackIgnore: true*/ fullPath, "utf8");
      libFileCache.set(fileName, content);
      return content;
    }
  } catch {
    // ignore read failure in restricted environments
  }
  libFileCache.set(fileName, null);
  return null;
}

/**
 * Compact, zero-disk ambient declarations for React, JSX, Vite env, and allowed
 * template/optional libraries. External library symbols stay permissive (`any`) so
 * valid third-party usage never triggers false positives, while all local types,
 * interfaces, template helpers (`src/lib/fa.ts`, `src/lib/storage.ts`, `src/lib/api.ts`),
 * foundation components, and cross-file exports are checked strictly by TypeScript!
 */
const VIRTUAL_AMBIENT_DTS = `
declare module "*.css" { const content: Record<string, string>; export default content; }
declare module "*.svg" { const content: string; export default content; }
declare module "*.png" { const content: string; export default content; }
declare module "*.jpg" { const content: string; export default content; }
declare module "@fontsource-variable/vazirmatn" {}

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly MODE?: string;
  readonly DEV?: boolean;
  readonly PROD?: boolean;
  readonly [key: string]: any;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare var process: {
  env: Record<string, string | undefined>;
  [key: string]: any;
};

declare namespace JSX {
  type Element = any;
  interface ElementAttributesProperty { props: {}; }
  interface ElementChildrenAttribute { children: {}; }
  interface IntrinsicAttributes { key?: string | number | bigint | null; }
  interface IntrinsicElements {
    [elemName: string]: any;
  }
}

declare module "react" {
  export type ReactNode = any;
  export type ReactElement<P = any, T = any> = any;
  export type Key = string | number | bigint;
  export type FC<P = {}> = (props: P & { children?: ReactNode }) => ReactNode;
  export type FunctionComponent<P = {}> = FC<P>;
  export type ComponentType<P = {}> = FC<P> | (new (props: P) => any);
  export type PropsWithChildren<P = unknown> = P & { children?: ReactNode };
  export type CSSProperties = Record<string, any>;
  export type SetStateAction<S> = S | ((prevState: S) => S);
  export type Dispatch<A> = (value: A) => void;
  export type RefObject<T> = { current: T | null };
  export type MutableRefObject<T> = { current: T };
  export type Ref<T> = RefObject<T> | ((instance: T | null) => void) | null | undefined;
  export type SyntheticEvent<T = Element, E = Event> = {
    currentTarget: T & any;
    target: EventTarget & any;
    preventDefault(): void;
    stopPropagation(): void;
    nativeEvent: E;
    [key: string]: any;
  };
  export type ChangeEvent<T = Element> = SyntheticEvent<T>;
  export type FormEvent<T = Element> = SyntheticEvent<T>;
  export type MouseEvent<T = Element> = SyntheticEvent<T>;
  export type KeyboardEvent<T = Element> = SyntheticEvent<T> & { key: string; code: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean };
  export type FocusEvent<T = Element> = SyntheticEvent<T>;
  export type DragEvent<T = Element> = SyntheticEvent<T> & { dataTransfer: any };
  export type TouchEvent<T = Element> = SyntheticEvent<T> & { touches: any };
  export type PointerEvent<T = Element> = SyntheticEvent<T>;
  export type ClipboardEvent<T = Element> = SyntheticEvent<T>;
  export type HTMLAttributes<T = HTMLElement> = Record<string, any>;
  export type InputHTMLAttributes<T = HTMLInputElement> = Record<string, any>;
  export type ButtonHTMLAttributes<T = HTMLButtonElement> = Record<string, any>;
  export type TextareaHTMLAttributes<T = HTMLTextAreaElement> = Record<string, any>;
  export type SelectHTMLAttributes<T = HTMLSelectElement> = Record<string, any>;
  export type SVGProps<T = SVGSVGElement> = Record<string, any>;
  export type ComponentProps<T> = any;
  export type ComponentPropsWithoutRef<T> = any;
  export type Context<T> = { Provider: FC<{ value: T; children?: ReactNode }>; Consumer: any; displayName?: string };

  export function useState<S>(initialState: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  export function useState<S = undefined>(): [S | undefined, Dispatch<SetStateAction<S | undefined>>];
  export function useEffect(effect: () => void | (() => void), deps?: readonly any[]): void;
  export function useLayoutEffect(effect: () => void | (() => void), deps?: readonly any[]): void;
  export function useMemo<T>(factory: () => T, deps: readonly any[] | undefined): T;
  export function useCallback<T extends Function>(callback: T, deps: readonly any[]): T;
  export function useRef<T>(initialValue: T): MutableRefObject<T>;
  export function useRef<T>(initialValue: T | null): RefObject<T>;
  export function useRef<T = undefined>(): MutableRefObject<T | undefined>;
  export function useReducer<R extends (state: any, action: any) => any>(reducer: R, initialState: any, init?: any): [any, Dispatch<any>];
  export function useContext<T>(context: Context<T>): T;
  export function createContext<T>(defaultValue: T): Context<T>;
  export function useId(): string;
  export function useTransition(): [boolean, (callback: () => void) => void];
  export function useDeferredValue<T>(value: T): T;
  export function useSyncExternalStore<Snapshot>(subscribe: (onStoreChange: () => void) => () => void, getSnapshot: () => Snapshot, getServerSnapshot?: () => Snapshot): Snapshot;
  export function createElement(type: any, props?: any, ...children: any[]): any;
  export function cloneElement(element: any, props?: any, ...children: any[]): any;
  export function isValidElement(object: any): boolean;
  export function forwardRef<T, P = {}>(render: (props: P, ref: Ref<T>) => ReactNode): FC<P & { ref?: Ref<T> }>;
  export function memo<T>(component: T, propsAreEqual?: any): T;
  export function lazy<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>): T;
  export const Fragment: FC<{ children?: ReactNode; key?: Key }>;
  export const StrictMode: FC<{ children?: ReactNode }>;
  export const Suspense: FC<{ fallback?: ReactNode; children?: ReactNode }>;
  export const Children: any;
  export class Component<P = {}, S = {}> {
    props: P & { children?: ReactNode };
    state: S;
    constructor(props: P);
    setState(state: any, callback?: () => void): void;
    render(): ReactNode;
  }
  const React: any;
  export default React;
}

declare module "react/jsx-runtime" {
  export const jsx: any;
  export const jsxs: any;
  export const Fragment: any;
  export namespace JSX {
    type Element = any;
    interface ElementAttributesProperty { props: {}; }
    interface ElementChildrenAttribute { children: {}; }
    interface IntrinsicAttributes { key?: string | number | bigint | null; }
    interface IntrinsicElements {
      [elemName: string]: any;
    }
  }
}
declare module "react/jsx-dev-runtime" {
  export const jsxDEV: any;
  export const Fragment: any;
  export namespace JSX {
    type Element = any;
    interface ElementAttributesProperty { props: {}; }
    interface ElementChildrenAttribute { children: {}; }
    interface IntrinsicAttributes { key?: string | number | bigint | null; }
    interface IntrinsicElements {
      [elemName: string]: any;
    }
  }
}
declare module "react-dom" {
  export const createPortal: any;
  const ReactDOM: any;
  export default ReactDOM;
}
declare module "react-dom/client" {
  export function createRoot(container: Element | DocumentFragment): { render(children: any): void; unmount(): void };
}

declare module "lucide-react";
declare module "react-router-dom";
declare module "zustand";
declare module "recharts";
declare module "date-fns";
declare module "phaser" {
  namespace Phaser {
    const AUTO: number;
    const CANVAS: number;
    const WEBGL: number;
    const Math: any;
    const Input: any;
    const Display: any;
    const Geom: any;
    const Tweens: any;
    const Scenes: any;
    const Core: any;
    const Cameras: any;
    const Physics: any;
    const Events: any;
    const Sound: any;
    namespace Types {
      namespace Core {
        type GameConfig = Record<string, any>;
      }
      namespace GameObjects {
        namespace Text {
          type TextStyle = Record<string, any>;
        }
      }
      namespace Physics {
        namespace Arcade {
          type ArcadeWorldConfig = Record<string, any>;
        }
      }
    }
    namespace Scale {
      const FIT: number;
      const NONE: number;
      const CENTER_BOTH: number;
      const RESIZE: number;
      const ENVELOP: number;
      const WIDTH_CONTROLS_HEIGHT: number;
      const HEIGHT_CONTROLS_WIDTH: number;
    }
    namespace GameObjects {
      interface Rectangle {
        x: number;
        y: number;
        width: number;
        height: number;
        visible: boolean;
        setFillStyle(color?: number, alpha?: number): this;
        setPosition(x: number, y?: number): this;
        destroy(): void;
        [key: string]: any;
      }
      interface Arc {
        x: number;
        y: number;
        radius: number;
        visible: boolean;
        setFillStyle(color?: number, alpha?: number): this;
        setPosition(x: number, y?: number): this;
        destroy(): void;
        [key: string]: any;
      }
      interface Text {
        x: number;
        y: number;
        text: string;
        visible: boolean;
        setOrigin(x?: number, y?: number): this;
        setText(value: string): this;
        setColor(color: string): this;
        destroy(): void;
        [key: string]: any;
      }
      type Graphics = any;
      type Container = any;
      type Sprite = any;
      type Image = any;
      type Group = any;
      type Zone = any;
      type GameObject = any;
    }
    class Scene {
      constructor(config?: string | { key?: string; [key: string]: any });
      key?: string;
      scale: { width: number; height: number; [key: string]: any };
      add: {
        rectangle(x: number, y: number, w?: number, h?: number, fillColor?: number, alpha?: number): GameObjects.Rectangle;
        circle(x: number, y: number, radius?: number, fillColor?: number, alpha?: number): GameObjects.Arc;
        text(x: number, y: number, text: string | string[], style?: Record<string, unknown>): GameObjects.Text;
        [key: string]: any;
      };
      input: {
        on(event: string, fn: (...args: any[]) => void): void;
        keyboard?: { on(event: string, fn: (...args: any[]) => void): void; [key: string]: any };
        [key: string]: any;
      };
      time: {
        addEvent(config: { delay?: number; loop?: boolean; callback: () => void; [key: string]: any }): { remove(): void; [key: string]: any };
        [key: string]: any;
      };
      physics: any;
      tweens: any;
      cameras: any;
      scene: any;
      events: any;
      registry: any;
      sound: any;
      load: any;
      make: any;
      anims: any;
      sys: any;
      data: any;
      children: any;
      textures: any;
      game: Game;
      [key: string]: any;
    }
    class Game {
      constructor(config?: any);
      scene: any;
      events: any;
      registry: any;
      scale: any;
      canvas: HTMLCanvasElement;
      sound: any;
      input: any;
      loop: any;
      config: any;
      isRunning: boolean;
      destroy(removeCanvas?: boolean, noReturn?: boolean): void;
      [key: string]: any;
    }
  }
  export default Phaser;
  export const AUTO: number;
  export const CANVAS: number;
  export const WEBGL: number;
  export const Scale: typeof Phaser.Scale;
  export const Scene: typeof Phaser.Scene;
  export const Game: typeof Phaser.Game;
}
declare module "zod";
declare module "@hono/zod-validator";
declare module "@capacitor/core";
declare module "@capacitor/preferences";
declare module "@capacitor/haptics";
declare module "@capacitor/camera";
declare module "@capacitor/local-notifications";
declare module "@capacitor/share";
declare module "hono";
declare module "hono/cors";
declare module "hono/vercel";
declare module "@hono/node-server";
declare module "postgres";
declare module "react-native";
declare module "expo";
declare module "expo-status-bar";
declare module "@react-native-async-storage/async-storage";
declare module "react-native-safe-area-context";
`;

/**
 * High-confidence TypeScript semantic error codes that catch real `tsc --noEmit`
 * build breakers on generated code without false-positive noise from ambient shims.
 */
const BLOCKING_SEMANTIC_CODES = new Set<number>([
  2300, // Duplicate identifier
  2304, // Cannot find name 'X'
  2305, // Module '"..."' has no exported member 'X'
  2306, // File is not a module
  2339, // Property 'X' does not exist on type 'Y'
  2451, // Cannot redeclare block-scoped variable
  2552, // Cannot find name 'X'. Did you mean 'Y'?
  2554, // Expected N arguments, but got M
  2555, // Expected at least N arguments, but got M
  2604, // JSX element type does not have any construct or call signatures
  2613, // Module has no default export
  2614, // Module has no exported member (did you mean default import?)
  2739, // Type is missing the following properties from type
  2741, // Property 'X' is missing in type ... (missing required prop/field)
  2786, // Component cannot be used as a JSX component
]);

export interface SemanticTypeIssue {
  file: string;
  line: number;
  code: number;
  message: string;
  fix: string;
}

function normalizeVirtualPath(filePath: string): string {
  const clean = filePath.replace(/\\/g, "/").replace(/^\/+/, "");
  return `/${clean}`;
}

/**
 * Runs an in-memory, zero-disk TypeScript Program semantic check across all project
 * + template `.ts`/`.tsx` files. Reports real cross-file type, export, missing-identifier,
 * duplicate-identifier, property, and JSX prop errors that syntax-only parsing misses.
 */
export function runVirtualSemanticTypecheck(input: {
  allFiles: GeneratedFile[];
  aiFilePaths: Set<string>;
  template: AppTemplate;
}): SemanticTypeIssue[] {
  const ts = loadTypeScript();
  if (!ts) return [];

  const virtualFiles = new Map<string, string>();
  const rootNames: string[] = [];

  // Always load our self-contained ambient definitions first.
  const ambientPath = "/__idea2app_ambient__.d.ts";
  virtualFiles.set(ambientPath, VIRTUAL_AMBIENT_DTS);
  rootNames.push(ambientPath);

  for (const file of input.allFiles) {
    if (!/\.(tsx?|mts|cts)$/.test(file.path)) continue;
    // Skip host/tooling config scripts not compiled by the app tsconfig
    if (
      file.path === "vite.config.ts" ||
      file.path === "capacitor.config.ts" ||
      file.path === "api/index.ts" ||
      file.path === "server/node.ts" ||
      file.path === "index.ts"
    ) {
      continue;
    }
    const vPath = normalizeVirtualPath(file.path);
    virtualFiles.set(vPath, file.content);
    rootNames.push(vPath);
  }

  if (rootNames.length <= 1) return [];

  const compilerOptions: tsTypes.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    noEmit: true,
    strict: false,
    noImplicitAny: false,
    strictNullChecks: false,
    skipLibCheck: true,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
    resolveJsonModule: true,
    isolatedModules: true,
    lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
  };

  const resolveLibName = (fileName: string): string | null => {
    const base = path.posix.basename(fileName.replace(/\\/g, "/"));
    if (base.startsWith("lib.") && base.endsWith(".d.ts")) {
      return readTsLibFile(base);
    }
    return null;
  };

  const host: tsTypes.CompilerHost = {
    getSourceFile(fileName, languageVersion) {
      const normalized = fileName.replace(/\\/g, "/");
      const content =
        virtualFiles.get(normalized) ??
        virtualFiles.get(normalizeVirtualPath(normalized)) ??
        resolveLibName(normalized);
      if (content === null || content === undefined) return undefined;
      return ts.createSourceFile(normalized, content, languageVersion, true);
    },
    writeFile: () => undefined,
    getDefaultLibFileName: () => "lib.es2022.d.ts",
    useCaseSensitiveFileNames: () => true,
    getCanonicalFileName: (fileName) => fileName.replace(/\\/g, "/"),
    getCurrentDirectory: () => "/",
    getNewLine: () => "\n",
    fileExists(fileName) {
      const normalized = fileName.replace(/\\/g, "/");
      if (virtualFiles.has(normalized) || virtualFiles.has(normalizeVirtualPath(normalized))) return true;
      return resolveLibName(normalized) !== null;
    },
    readFile(fileName) {
      const normalized = fileName.replace(/\\/g, "/");
      return (
        virtualFiles.get(normalized) ??
        virtualFiles.get(normalizeVirtualPath(normalized)) ??
        resolveLibName(normalized) ??
        undefined
      );
    },
    directoryExists(dirName) {
      const prefix = dirName.replace(/\\/g, "/").replace(/\/+$/, "") + "/";
      if (prefix === "/") return true;
      for (const key of virtualFiles.keys()) {
        if (key.startsWith(prefix)) return true;
      }
      return false;
    },
    getDirectories: () => [],
  };

  let program: tsTypes.Program;
  try {
    program = ts.createProgram(rootNames, compilerOptions, host);
  } catch {
    return [];
  }

  const issues: SemanticTypeIssue[] = [];
  const seen = new Set<string>();

  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile) continue;
    const relPath = sf.fileName.replace(/^\/+/, "");
    if (!input.aiFilePaths.has(relPath)) continue;

    const diags = program.getSemanticDiagnostics(sf);
    for (const diag of diags) {
      const flat = ts.flattenDiagnosticMessageText(diag.messageText, " ");
      const isMissingPropAssign =
        diag.code === 2322 && (flat.includes("IntrinsicAttributes") || flat.includes("is missing in type"));
      if (!BLOCKING_SEMANTIC_CODES.has(diag.code) && !isMissingPropAssign) continue;

      // Never false-positive on unresolved Node builtins in server/ files (handled by verifier.ts)
      if (relPath.startsWith("server/") && /Cannot find module 'node:/.test(flat)) continue;
      // Ignore `Property '...' does not exist on type 'Window'` / DOM edge cases when lib.dom isn't loaded
      if (diag.code === 2339 && /on type '(Window|Document|HTMLElement|Element|EventTarget|Navigator)'/.test(flat)) {
        continue;
      }
      // If TypeScript lib files couldn't be read in a stripped environment, avoid noisy global errors
      if (
        (diag.code === 2304 || diag.code === 2552) &&
        readTsLibFile("lib.es2022.d.ts") === null &&
        /Cannot find name '(Array|Object|String|Number|Boolean|Promise|Map|Set|Date|Math|JSON|Error|RegExp|Record|Partial|Pick|Omit|Required|Readonly|Intl|URL|URLSearchParams|AbortController|FormData|Response|RequestInit|window|document|localStorage|sessionStorage|console|fetch|setTimeout|clearTimeout|setInterval|clearInterval|crypto|HTMLElement|HTMLInputElement|Event)'/.test(
          flat,
        )
      ) {
        continue;
      }

      const pos = diag.start !== undefined ? sf.getLineAndCharacterOfPosition(diag.start) : { line: 0, character: 0 };
      const line = pos.line + 1;
      const dedupeKey = `${relPath}:${line}:${diag.code}:${flat}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      issues.push({
        file: relPath,
        line,
        code: diag.code,
        message: `خطای تایپ/معنایی TS${diag.code} (خط ${line}): ${flat}`,
        fix: `Fix TypeScript error TS${diag.code} at ${relPath}:${line} — ${flat}`,
      });

      if (issues.length >= 20) return issues;
    }
  }

  return issues;
}

import type { StarterKitDefinition } from "../types";

const PUZZLE_SCENE_TS = `import Phaser from "phaser";

export interface PuzzleCallbacks {
  onScore: (score: number, movesLeft: number) => void;
  onFinish: (finalScore: number) => void;
}

const GEM_COLORS = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0xa855f7];

export class GemMatchScene extends Phaser.Scene {
  private cols = 6;
  private rows = 6;
  private cellSize = 48;
  private offsetX = 76;
  private offsetY = 24;
  private grid: number[][] = [];
  private visuals: Phaser.GameObjects.Arc[][] = [];
  private selected: { r: number; c: number } | null = null;
  private score = 0;
  private movesLeft = 20;
  private callbacks: PuzzleCallbacks;

  constructor(callbacks: PuzzleCallbacks) {
    super({ key: "GemMatchScene" });
    this.callbacks = callbacks;
  }

  create() {
    this.grid = Array.from({ length: this.rows }, () =>
      Array.from({ length: this.cols }, () => Math.floor(Math.random() * GEM_COLORS.length)),
    );
    this.visuals = Array.from({ length: this.rows }, () => []);

    // Board background
    this.add.rectangle(
      this.offsetX + (this.cols * this.cellSize) / 2 - this.cellSize / 2,
      this.offsetY + (this.rows * this.cellSize) / 2 - this.cellSize / 2,
      this.cols * this.cellSize + 16,
      this.rows * this.cellSize + 16,
      0x1e293b,
    );

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const x = this.offsetX + c * this.cellSize;
        const y = this.offsetY + r * this.cellSize;
        const gem = this.add.circle(x, y, 17, GEM_COLORS[this.grid[r]![c]!]!);
        this.visuals[r]![c] = gem;
      }
    }

    this.input.on("pointerdown", (pointer: { x: number; y: number }) => {
      if (this.movesLeft <= 0) return;
      const c = Math.round((pointer.x - this.offsetX) / this.cellSize);
      const r = Math.round((pointer.y - this.offsetY) / this.cellSize);
      if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) return;

      if (!this.selected) {
        this.selected = { r, c };
        return;
      }

      const dr = Math.abs(this.selected.r - r);
      const dc = Math.abs(this.selected.c - c);
      if (dr + dc === 1) {
        this.swapAndScore(this.selected.r, this.selected.c, r, c);
      }
      this.selected = null;
    });
  }

  private swapAndScore(r1: number, c1: number, r2: number, c2: number) {
    const tmp = this.grid[r1]![c1]!;
    this.grid[r1]![c1] = this.grid[r2]![c2]!;
    this.grid[r2]![c2] = tmp;

    this.movesLeft -= 1;
    const matched = this.clearMatches();
    if (matched > 0) {
      this.score += matched * 30;
    } else {
      this.score += 5;
    }

    this.refreshVisuals();
    this.callbacks.onScore(this.score, this.movesLeft);
    if (this.movesLeft <= 0) {
      this.callbacks.onFinish(this.score);
    }
  }

  private clearMatches(): number {
    const marked = new Set<string>();
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols - 2; c++) {
        const v = this.grid[r]![c]!;
        if (v === this.grid[r]![c + 1] && v === this.grid[r]![c + 2]) {
          marked.add(\`\${r},\${c}\`);
          marked.add(\`\${r},\${c + 1}\`);
          marked.add(\`\${r},\${c + 2}\`);
        }
      }
    }
    for (let c = 0; c < this.cols; c++) {
      for (let r = 0; r < this.rows - 2; r++) {
        const v = this.grid[r]![c]!;
        if (v === this.grid[r + 1]![c] && v === this.grid[r + 2]![c]) {
          marked.add(\`\${r},\${c}\`);
          marked.add(\`\${r + 1},\${c}\`);
          marked.add(\`\${r + 2},\${c}\`);
        }
      }
    }
    for (const key of marked) {
      const [rs, cs] = key.split(",");
      this.grid[Number(rs)]![Number(cs)] = Math.floor(Math.random() * GEM_COLORS.length);
    }
    return marked.size;
  }

  private refreshVisuals() {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        this.visuals[r]![c]?.setFillStyle(GEM_COLORS[this.grid[r]![c]!]!);
      }
    }
  }
}
`;

const APP_TSX = `import { useEffect, useRef, useState } from "react";
import Phaser from "phaser";
import { Gem, RotateCcw, Trophy } from "lucide-react";
import { toFaDigits } from "./lib/fa";
import { loadJSON, saveJSON } from "./lib/storage";
import { GemMatchScene } from "./game/GemMatchScene";

const BEST_PUZZLE_KEY = "gem-match-best-v1";

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [score, setScore] = useState(0);
  const [movesLeft, setMovesLeft] = useState(20);
  const [bestScore, setBestScore] = useState<number>(() => loadJSON<number>(BEST_PUZZLE_KEY, 0));
  const [finished, setFinished] = useState(false);
  const [seed, setSeed] = useState(1);

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    setScore(0);
    setMovesLeft(20);
    setFinished(false);

    const scene = new GemMatchScene({
      onScore: (nextScore, nextMoves) => {
        setScore(nextScore);
        setMovesLeft(nextMoves);
      },
      onFinish: (finalScore) => {
        setFinished(true);
        setBestScore((prev) => {
          const updated = Math.max(prev, finalScore);
          saveJSON(BEST_PUZZLE_KEY, updated);
          return updated;
        });
      },
    });

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      width: 400,
      height: 320,
      parent,
      backgroundColor: "#0f172a",
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: [scene],
    });

    return () => {
      game.destroy(true);
    };
  }, [seed]);

  return (
    <div dir="rtl" className="min-h-screen bg-slate-950 px-4 py-6 text-slate-100">
      <div className="mx-auto max-w-xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/15 px-2.5 py-0.5 text-[11px] font-bold text-purple-300">
              <Gem className="size-3.5" />
              پازل Phaser 3
            </span>
            <h1 className="mt-1 text-xl font-black text-white">برج جواهرات</h1>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <div className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-center">
              <div className="text-slate-400">حرکت</div>
              <div className="font-black text-emerald-400">{toFaDigits(movesLeft)}</div>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-center">
              <div className="text-slate-400">امتیاز</div>
              <div className="font-black text-sky-400">{toFaDigits(score)}</div>
            </div>
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-center">
              <div className="flex items-center justify-center gap-1 text-amber-300">
                <Trophy className="size-3" /> رکورد
              </div>
              <div className="font-black text-amber-200">{toFaDigits(bestScore)}</div>
            </div>
          </div>
        </header>

        <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 p-2 shadow-xl">
          <div ref={containerRef} className="w-full overflow-hidden rounded-xl" />
          {finished ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/85 p-6 text-center backdrop-blur-xs">
              <div className="text-2xl font-black text-emerald-400">مرحله تمام شد!</div>
              <p className="text-sm text-slate-200">
                امتیاز نهایی: <strong>{toFaDigits(score)}</strong> — بهترین رکورد: <strong>{toFaDigits(bestScore)}</strong>
              </p>
              <button
                type="button"
                onClick={() => setSeed((s) => s + 1)}
                className="inline-flex items-center gap-2 rounded-xl bg-purple-500 px-5 py-2.5 text-sm font-black text-white transition hover:bg-purple-400"
              >
                <RotateCcw className="size-4" />
                بازی جدید
              </button>
            </div>
          ) : null}
        </div>

        <footer className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-xs text-slate-300">
          <span>دو جواهر همسایه را لمس کنید تا جابه‌جا شوند و ردیف ۳تایی بسازند.</span>
          <button
            type="button"
            onClick={() => setSeed((s) => s + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 font-bold text-slate-200 hover:bg-slate-800"
          >
            <RotateCcw className="size-3.5" />
            شروع مجدد
          </button>
        </footer>
      </div>
    </div>
  );
}
`;

export const PHASER_PUZZLE_KIT: StarterKitDefinition = {
  id: "phaser-puzzle",
  title: "برج جواهرات (Phaser 3)",
  subtitle: "بازی پازل Match-3 دوبعدی با شبکه ۶×۶، امتیازدهی، شمارش حرکت و کنترل لمسی موبایل",
  category: "game",
  badge: "Phaser 3 بتا",
  icon: "sparkles",
  kind: "app",
  defaultTemplate: "capacitor",
  needsCloud: false,
  designStyle: "modern-vibrant",
  primaryColor: "#a855f7",
  highlights: [
    "موتور بازی‌سازی Phaser 3 با منطق Match-3",
    "شمارش حرکت، امتیازدهی و ذخیره رکورد",
    "قابل اجرا در وب و خروجی مستقیم اندروید APK",
  ],
  screenNames: ["صفحه پازل ۶×۶ Phaser 3", "نتیجه و ثبت رکورد"],
  idea: "یک بازی پازل Match-3 به نام «برج جواهرات» با موتور Phaser 3 شامل شبکه ۶×۶ جواهرات رنگی، جابه‌جایی لمسی، تشخیص ردیف‌های سه‌تایی افقی و عمودی، شمارش حرکات باقی‌مانده و ذخیره رکورد.",
  libraries: ["phaser", "lucide-react"],
  spec: {
    appName: "برج جواهرات",
    summary: "بازی پازل Match-3 دوبعدی مبتنی بر Phaser 3 برای موبایل و وب.",
    language: "fa",
    targetUsers: "کاربران علاقه‌مند به بازی‌های فکری و پازل موبایل",
    designStyle: "modern-vibrant",
    primaryColor: "#a855f7",
    needsBackend: false,
    backendReason: "بازی پازل به‌صورت کاملاً آفلاین اجرا می‌شود و رکوردها در حافظه محلی ذخیره می‌گردند.",
    devicePermissions: [],
    designNotes: "طراحی مدرن و خوانا با جواهرات رنگی متمایز و شمارنده‌های واضح حرکت و امتیاز.",
    valueProposition: "بازی پازل سریع و سرگرم‌کننده با موتور Phaser 3 برای وب و اندروید",
    userFlows: ["شروع مرحله ← جابه‌جایی جواهرات همسایه ← ثبت رکورد"],
    sampleContent: ["حرکت باقی‌مانده", "امتیاز فعلی", "بهترین رکورد"],
    starterKitId: "phaser-puzzle",
    businessModules: [],
    screens: [
      {
        name: "صفحه بازی پازل",
        purpose: "جابه‌جایی جواهرات و کسب امتیاز در ۲۰ حرکت",
        elements: ["شبکه ۶×۶ جواهرات", "شمارنده حرکت و امتیاز", "دکمه بازی جدید"],
      },
    ],
    features: ["منطق Match-3 افقی و عمودی", "ذخیره بهترین رکورد", "کنترل لمسی استاندارد"],
    dataModel: [{ entity: "PuzzleRecord", fields: [{ name: "bestScore", type: "number" }] }],
  },
  files: [
    { path: "src/game/GemMatchScene.ts", content: PUZZLE_SCENE_TS },
    { path: "src/App.tsx", content: APP_TSX },
  ],
};

import type { StarterKitDefinition } from "../types";

const GAME_SCENE_TS = `import Phaser from "phaser";

export interface RunnerCallbacks {
  onScore: (score: number) => void;
  onGameOver: (finalScore: number) => void;
}

export class DesertRunnerScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Rectangle;
  private groundY = 264;
  private velocityY = 0;
  private isJumping = false;
  private obstacles: Phaser.GameObjects.Rectangle[] = [];
  private coins: Phaser.GameObjects.Arc[] = [];
  private score = 0;
  private speed = 220;
  private running = true;
  private callbacks: RunnerCallbacks;

  constructor(callbacks: RunnerCallbacks) {
    super({ key: "DesertRunnerScene" });
    this.callbacks = callbacks;
  }

  create() {
    const w = this.scale.width;
    const h = this.scale.height;

    // Sky & desert horizon bands
    this.add.rectangle(w / 2, h - 28, w, 56, 0xd97706);
    this.add.rectangle(w / 2, h - 54, w, 6, 0xf59e0b);
    this.add.circle(w - 72, 62, 26, 0xfde047, 0.9);

    // Player character
    this.player = this.add.rectangle(88, this.groundY - 22, 34, 44, 0x38bdf8);

    const jump = () => {
      if (!this.running || this.isJumping) return;
      this.velocityY = -490;
      this.isJumping = true;
    };

    this.input.on("pointerdown", jump);
    this.input.keyboard?.on("keydown-SPACE", jump);
    this.input.keyboard?.on("keydown-ARROWUP", jump);

    // Spawn obstacles periodically
    this.time.addEvent({
      delay: 1450,
      loop: true,
      callback: () => {
        if (!this.running) return;
        const height = 28 + Math.floor(Math.random() * 22);
        const obs = this.add.rectangle(w + 24, this.groundY - height / 2, 24, height, 0xef4444);
        this.obstacles.push(obs);
      },
    });

    // Spawn golden coins
    this.time.addEvent({
      delay: 1950,
      loop: true,
      callback: () => {
        if (!this.running) return;
        const coinY = this.groundY - (Math.random() > 0.5 ? 88 : 42);
        const coin = this.add.circle(w + 24, coinY, 10, 0xfacc15);
        this.coins.push(coin);
      },
    });
  }

  update(_time: number, delta: number) {
    if (!this.running) return;
    const dt = delta / 1000;

    // Gravity & jump physics
    if (this.isJumping) {
      this.velocityY += 1350 * dt;
      this.player.y += this.velocityY * dt;
      if (this.player.y >= this.groundY - 22) {
        this.player.y = this.groundY - 22;
        this.velocityY = 0;
        this.isJumping = false;
      }
    }

    // Progressive speed & distance score
    this.speed = Math.min(430, this.speed + 4 * dt);
    this.score += Math.round(12 * dt);
    this.callbacks.onScore(this.score);

    // Move obstacles & check AABB collision
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i]!;
      obs.x -= this.speed * dt;
      if (obs.x < -40) {
        obs.destroy();
        this.obstacles.splice(i, 1);
        continue;
      }
      const dx = Math.abs(obs.x - this.player.x);
      const dy = Math.abs(obs.y - this.player.y);
      if (dx < 24 && dy < (obs.height / 2 + 18)) {
        this.running = false;
        this.callbacks.onGameOver(this.score);
        return;
      }
    }

    // Move coins & check pickup
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i]!;
      coin.x -= this.speed * dt;
      if (coin.x < -30) {
        coin.destroy();
        this.coins.splice(i, 1);
        continue;
      }
      const dx = Math.abs(coin.x - this.player.x);
      const dy = Math.abs(coin.y - this.player.y);
      if (dx < 26 && dy < 28) {
        coin.destroy();
        this.coins.splice(i, 1);
        this.score += 50;
        this.callbacks.onScore(this.score);
      }
    }
  }
}
`;

const APP_TSX = `import { useEffect, useRef, useState } from "react";
import Phaser from "phaser";
import { RotateCcw, Trophy, Zap } from "lucide-react";
import { toFaDigits } from "./lib/fa";
import { loadJSON, saveJSON } from "./lib/storage";
import { DesertRunnerScene } from "./game/DesertRunnerScene";

const BEST_SCORE_KEY = "desert-runner-best-v1";

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState<number>(() => loadJSON<number>(BEST_SCORE_KEY, 0));
  const [gameOver, setGameOver] = useState(false);
  const [runSeed, setRunSeed] = useState(1);

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    setScore(0);
    setGameOver(false);

    const scene = new DesertRunnerScene({
      onScore: (nextScore) => setScore(nextScore),
      onGameOver: (finalScore) => {
        setGameOver(true);
        setBestScore((prev) => {
          const updated = Math.max(prev, finalScore);
          saveJSON(BEST_SCORE_KEY, updated);
          return updated;
        });
      },
    });

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      width: 560,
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
  }, [runSeed]);

  return (
    <div dir="rtl" className="min-h-screen bg-slate-950 px-4 py-6 text-slate-100">
      <div className="mx-auto max-w-2xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
              <Zap className="size-3.5" />
              موتور بازی‌سازی Phaser 3
            </span>
            <h1 className="mt-1 text-xl font-black text-white">دونده کویر</h1>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <div className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-center">
              <div className="text-[11px] text-slate-400">امتیاز فعلی</div>
              <div className="font-black text-sky-400">{toFaDigits(score)}</div>
            </div>
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-center">
              <div className="flex items-center justify-center gap-1 text-[11px] text-amber-300">
                <Trophy className="size-3" /> رکورد
              </div>
              <div className="font-black text-amber-200">{toFaDigits(bestScore)}</div>
            </div>
          </div>
        </header>

        <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 p-2 shadow-xl">
          <div ref={containerRef} className="w-full overflow-hidden rounded-xl" />
          {gameOver ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/80 p-6 text-center backdrop-blur-xs">
              <div className="text-2xl font-black text-rose-400">بازی تمام شد!</div>
              <p className="text-sm text-slate-200">
                امتیاز نهایی شما: <strong>{toFaDigits(score)}</strong> — بهترین رکورد: <strong>{toFaDigits(bestScore)}</strong>
              </p>
              <button
                type="button"
                onClick={() => setRunSeed((s) => s + 1)}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-black text-slate-950 transition hover:bg-amber-400"
              >
                <RotateCcw className="size-4" />
                شروع مجدد بازی
              </button>
            </div>
          ) : null}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-xs text-slate-300">
          <span>برای پرش روی صفحه لمس کنید یا کلید Space / فلش بالا را بزنید.</span>
          <button
            type="button"
            onClick={() => setRunSeed((s) => s + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 font-bold text-slate-200 hover:bg-slate-800"
          >
            <RotateCcw className="size-3.5" />
            ریست مرحله
          </button>
        </footer>
      </div>
    </div>
  );
}
`;

export const PHASER_RUNNER_KIT: StarterKitDefinition = {
  id: "phaser-runner",
  title: "دونده کویر (Phaser 3)",
  subtitle: "بازی اکشن-رکوردی دوبعدی با فیزیک پرش، سکه، موانع پویا، کنترل لمسی و خروجی APK",
  category: "game",
  badge: "Phaser 3 بتا",
  icon: "sparkles",
  kind: "app",
  defaultTemplate: "capacitor",
  needsCloud: false,
  designStyle: "modern-vibrant",
  primaryColor: "#f59e0b",
  highlights: [
    "موتور اختصاصی Phaser 3 با حلقه ۶۰ فریم",
    "کنترل لمسی موبایل + صفحه‌کلید و ذخیره رکورد",
    "آماده پیش‌نمایش زنده وب و خروجی اندروید APK",
  ],
  screenNames: ["صحنه اصلی بازی Phaser 3", "تابلوی امتیاز و رکورد"],
  idea: "یک بازی دوبعدی اکشن و رکوردی به نام «دونده کویر» با موتور Phaser 3 شامل فیزیک پرش، جمع‌آوری سکه، موانع پویا، افزایش تدریجی سرعت، کنترل لمسی موبایل و صفحه‌کلید و ذخیره بهترین رکورد.",
  libraries: ["phaser", "lucide-react"],
  spec: {
    appName: "دونده کویر",
    summary: "بازی دوبعدی اکشن-رکوردی مبتنی بر موتور Phaser 3 با کنترل لمسی و خروجی وب و اندروید.",
    language: "fa",
    targetUsers: "علاقه‌مندان به بازی‌های موبایل و وب سبک رکوردی",
    designStyle: "modern-vibrant",
    primaryColor: "#f59e0b",
    needsBackend: false,
    backendReason: "بازی به‌صورت ۱۰۰٪ آفلاین روی مرورگر و گوشی اندروید اجرا شده و رکوردها در حافظه محلی ذخیره می‌شوند.",
    devicePermissions: [],
    designNotes: "رابط تاریک و کنتراست بالا با تمرکز بر بوم بازی Phaser 3 و دکمه‌های لمسی استاندارد.",
    valueProposition: "اجرای روان ۶۰ فریم بدون نیاز به اینترنت روی وب و اندروید",
    userFlows: ["شروع بازی ← پرش و جمع‌آوری سکه ← ثبت رکورد و شروع مجدد"],
    sampleContent: ["امتیاز فعلی", "بهترین رکورد", "شروع مجدد بازی"],
    starterKitId: "phaser-runner",
    businessModules: [],
    screens: [
      {
        name: "صحنه بازی",
        purpose: "اجرای حلقه بازی Phaser 3 با پرش، سکه و موانع",
        elements: ["بوم بازی Phaser 3", "نوار امتیاز و رکورد", "دکمه شروع مجدد"],
      },
    ],
    features: ["فیزیک پرش و جاذبه", "افزایش سرعت تدریجی", "ذخیره رکورد در حافظه دستگاه", "کنترل لمسی موبایل"],
    dataModel: [{ entity: "HighScore", fields: [{ name: "bestScore", type: "number" }] }],
  },
  files: [
    { path: "src/game/DesertRunnerScene.ts", content: GAME_SCENE_TS },
    { path: "src/App.tsx", content: APP_TSX },
  ],
};

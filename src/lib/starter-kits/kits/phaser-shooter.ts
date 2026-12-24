import type { StarterKitDefinition } from "../types";

const SHOOTER_SCENE_TS = `import Phaser from "phaser";

export interface ShooterCallbacks {
  onHud: (score: number, lives: number) => void;
  onGameOver: (finalScore: number) => void;
}

export class SpaceShooterScene extends Phaser.Scene {
  private ship!: Phaser.GameObjects.Rectangle;
  private bullets: Phaser.GameObjects.Rectangle[] = [];
  private enemies: Phaser.GameObjects.Arc[] = [];
  private score = 0;
  private lives = 3;
  private running = true;
  private targetX = 240;
  private callbacks: ShooterCallbacks;

  constructor(callbacks: ShooterCallbacks) {
    super({ key: "SpaceShooterScene" });
    this.callbacks = callbacks;
  }

  create() {
    const w = this.scale.width;
    const h = this.scale.height;
    this.targetX = w / 2;

    // Starfield backdrop dots
    for (let i = 0; i < 24; i++) {
      const sx = (i * 73) % w;
      const sy = (i * 47) % (h - 40);
      this.add.circle(sx, sy, i % 3 === 0 ? 2 : 1, 0x94a3b8, 0.55);
    }

    // Player starship
    this.ship = this.add.rectangle(w / 2, h - 34, 42, 18, 0x38bdf8);

    const fire = () => {
      if (!this.running) return;
      const laser = this.add.rectangle(this.ship.x, this.ship.y - 16, 6, 16, 0xfacc15);
      this.bullets.push(laser);
    };

    // Touch / click moves ship toward tap X and fires laser
    this.input.on("pointerdown", (pointer: { x: number; y: number }) => {
      if (!this.running) return;
      this.targetX = Math.max(28, Math.min(w - 28, pointer.x));
      fire();
    });

    this.input.keyboard?.on("keydown-ARROWLEFT", () => {
      this.targetX = Math.max(28, this.targetX - 42);
    });
    this.input.keyboard?.on("keydown-ARROWRIGHT", () => {
      this.targetX = Math.min(w - 28, this.targetX + 42);
    });
    this.input.keyboard?.on("keydown-SPACE", fire);

    // Auto-fire pulse so mobile play feels effortless
    this.time.addEvent({
      delay: 480,
      loop: true,
      callback: fire,
    });

    // Spawn enemy drones
    this.time.addEvent({
      delay: 1150,
      loop: true,
      callback: () => {
        if (!this.running) return;
        const ex = 32 + Math.random() * (w - 64);
        const enemy = this.add.circle(ex, -16, 14, 0xf43f5e);
        this.enemies.push(enemy);
      },
    });
  }

  update(_time: number, delta: number) {
    if (!this.running) return;
    const dt = delta / 1000;
    const h = this.scale.height;

    // Smoothly glide ship toward targetX
    this.ship.x += (this.targetX - this.ship.x) * Math.min(1, 10 * dt);

    // Move bullets up
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]!;
      b.y -= 390 * dt;
      if (b.y < -20) {
        b.destroy();
        this.bullets.splice(i, 1);
      }
    }

    // Move enemies down & resolve collisions
    const enemySpeed = Math.min(220, 95 + this.score * 0.25);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i]!;
      enemy.y += enemySpeed * dt;

      // Bullet hit check
      let destroyed = false;
      for (let j = this.bullets.length - 1; j >= 0; j--) {
        const b = this.bullets[j]!;
        if (Math.abs(b.x - enemy.x) < 18 && Math.abs(b.y - enemy.y) < 18) {
          b.destroy();
          this.bullets.splice(j, 1);
          enemy.destroy();
          this.enemies.splice(i, 1);
          this.score += 25;
          this.callbacks.onHud(this.score, this.lives);
          destroyed = true;
          break;
        }
      }
      if (destroyed) continue;

      // Enemy passed bottom or collided with ship
      const hitShip = Math.abs(enemy.x - this.ship.x) < 28 && Math.abs(enemy.y - this.ship.y) < 22;
      if (hitShip || enemy.y > h + 16) {
        enemy.destroy();
        this.enemies.splice(i, 1);
        this.lives -= 1;
        this.callbacks.onHud(this.score, Math.max(0, this.lives));
        if (this.lives <= 0) {
          this.running = false;
          this.callbacks.onGameOver(this.score);
          return;
        }
      }
    }
  }
}
`;

const APP_TSX = `import { useEffect, useRef, useState } from "react";
import Phaser from "phaser";
import { Heart, Rocket, RotateCcw, Trophy } from "lucide-react";
import { toFaDigits } from "./lib/fa";
import { loadJSON, saveJSON } from "./lib/storage";
import { SpaceShooterScene } from "./game/SpaceShooterScene";

const BEST_SHOOTER_KEY = "space-shooter-best-v1";

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [bestScore, setBestScore] = useState<number>(() => loadJSON<number>(BEST_SHOOTER_KEY, 0));
  const [gameOver, setGameOver] = useState(false);
  const [seed, setSeed] = useState(1);

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    setScore(0);
    setLives(3);
    setGameOver(false);

    const scene = new SpaceShooterScene({
      onHud: (nextScore, nextLives) => {
        setScore(nextScore);
        setLives(nextLives);
      },
      onGameOver: (finalScore) => {
        setGameOver(true);
        setBestScore((prev) => {
          const updated = Math.max(prev, finalScore);
          saveJSON(BEST_SHOOTER_KEY, updated);
          return updated;
        });
      },
    });

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      width: 480,
      height: 340,
      parent,
      backgroundColor: "#020617",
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
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-300">
              <Rocket className="size-3.5" />
              آرکید فضایی Phaser 3
            </span>
            <h1 className="mt-1 text-xl font-black text-white">شکارچی ستارگان</h1>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-center">
              <div className="flex items-center justify-center gap-1 text-rose-300">
                <Heart className="size-3" /> جان
              </div>
              <div className="font-black text-rose-200">{toFaDigits(lives)}</div>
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
          {gameOver ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/85 p-6 text-center backdrop-blur-xs">
              <div className="text-2xl font-black text-rose-400">مأموریت پایان یافت!</div>
              <p className="text-sm text-slate-200">
                امتیاز شما: <strong>{toFaDigits(score)}</strong> — بهترین رکورد: <strong>{toFaDigits(bestScore)}</strong>
              </p>
              <button
                type="button"
                onClick={() => setSeed((s) => s + 1)}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-black text-slate-950 transition hover:bg-sky-400"
              >
                <RotateCcw className="size-4" />
                شروع مأموریت جدید
              </button>
            </div>
          ) : null}
        </div>

        <footer className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-xs text-slate-300">
          <span>با لمس صفحه سفینه را حرکت دهید (شلیک خودکار فعال است) یا از کلیدهای چپ/راست و Space استفاده کنید.</span>
          <button
            type="button"
            onClick={() => setSeed((s) => s + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 font-bold text-slate-200 hover:bg-slate-800"
          >
            <RotateCcw className="size-3.5" />
            ریست
          </button>
        </footer>
      </div>
    </div>
  );
}
`;

export const PHASER_SHOOTER_KIT: StarterKitDefinition = {
  id: "phaser-shooter",
  title: "شکارچی ستارگان (Phaser 3)",
  subtitle: "بازی آرکید تیراندازی فضایی با شلیک لیزر، موج دشمنان، ۳ جان، کنترل لمسی و خروجی APK",
  category: "game",
  badge: "Phaser 3 بتا",
  icon: "sparkles",
  kind: "app",
  defaultTemplate: "capacitor",
  needsCloud: false,
  designStyle: "modern-vibrant",
  primaryColor: "#0ea5e9",
  highlights: [
    "موتور بازی‌سازی Phaser 3 با شلیک خودکار و لیزر",
    "امواج دشمنان با افزایش تدریجی سرعت و ۳ جان",
    "قابل اجرا در وب و خروجی مستقیم اندروید APK",
  ],
  screenNames: ["میدان نبرد فضایی Phaser 3", "تابلوی امتیاز و رکورد"],
  idea: "یک بازی آرکید تیراندازی فضایی به نام «شکارچی ستارگان» با موتور Phaser 3 شامل حرکت لمسی و صفحه‌کلید سفینه، شلیک لیزر، موج دشمنان با افزایش تدریجی سرعت، ۳ جان و ذخیره بهترین رکورد.",
  libraries: ["phaser", "lucide-react"],
  spec: {
    appName: "شکارچی ستارگان",
    summary: "بازی آرکید تیراندازی فضایی دوبعدی مبتنی بر Phaser 3 برای موبایل و وب.",
    language: "fa",
    targetUsers: "علاقه‌مندان به بازی‌های آرکید و اکشن فضایی موبایل",
    designStyle: "modern-vibrant",
    primaryColor: "#0ea5e9",
    needsBackend: false,
    backendReason: "بازی به‌صورت ۱۰۰٪ آفلاین روی مرورگر و گوشی اندروید اجرا شده و رکوردها محلی ذخیره می‌شوند.",
    devicePermissions: [],
    designNotes: "تم کهکشانی تیره با کنتراست بالا، لیزرهای طلایی و نمایش واضح جان و امتیاز.",
    valueProposition: "تجربه روان بازی آرکید ۶۰ فریم بدون اینترنت روی وب و اندروید",
    userFlows: ["شروع مأموریت ← شلیک به دشمنان ← ثبت رکورد و شروع مجدد"],
    sampleContent: ["جان باقی‌مانده", "امتیاز فعلی", "بهترین رکورد"],
    starterKitId: "phaser-shooter",
    businessModules: [],
    screens: [
      {
        name: "میدان نبرد فضایی",
        purpose: "هدایت سفینه و نابودی موج دشمنان با Phaser 3",
        elements: ["بوم بازی فضایی", "نوار جان و امتیاز", "دکمه شروع مجدد"],
      },
    ],
    features: ["شلیک لیزر خودکار و دستی", "امواج دشمنان با سرعت افزایشی", "سیستم ۳ جان و ذخیره رکورد"],
    dataModel: [{ entity: "ShooterRecord", fields: [{ name: "bestScore", type: "number" }] }],
  },
  files: [
    { path: "src/game/SpaceShooterScene.ts", content: SHOOTER_SCENE_TS },
    { path: "src/App.tsx", content: APP_TSX },
  ],
};

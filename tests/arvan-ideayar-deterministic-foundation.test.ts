import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { enqueueWorkflow, resumeWorkflow } from "../src/lib/workflows/queue";
import { workOne } from "../src/lib/workflows/worker";
import { PRIMARY_DEVELOPER_EMAIL } from "../src/lib/platform/config";
import { appSpecSchema } from "../src/lib/spec";
import { buildDeterministicFrontendFoundation } from "../src/lib/agents/frontend-foundation";
import { FRONTEND_SCREENS_MAX_OUTPUT_TOKENS } from "../src/lib/agents/orchestrator";

const h = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let devUser: schema.User;

/** Exact snapshot of the approved Ideayar ("ایده‌یار") specification (4 screens + 4 business modules). */
const ideayarSpec = appSpecSchema.parse({
  appName: "ایده‌یار",
  summary:
    "ایده‌یار یک اپلیکیشن ساده و کاربردی برای ثبت سریع ایده‌هاست؛ هر ایده را با عنوان، توضیح، دسته‌بندی و اولویت ذخیره می‌کنید و با تبدیل آن به چند قدم مشخص، پیشرفتش را قدم‌به‌قدم دنبال می‌کنید تا هیچ ایده‌ای فراموش نشود.",
  language: "fa",
  primaryColor: "#4f46e5",
  designStyle: "modern-vibrant",
  designNotes:
    "طراحی راست‌به‌چین با فونت فارسی خوانا (وزیرمتن)، فضای سفید کافی و کارت‌های گرد با سایه ملایم. دکمه ثبت ایده جدید همیشه در دسترس باشد.",
  targetUsers: "کاربران فارسی‌زبان، کارآفرینان، دانشجویان و افراد خلاق",
  valueProposition:
    "ایده‌یار کمک می‌کند هیچ ایده‌ای گم نشود؛ همه ایده‌ها در یک جای مرتب جمع می‌شوند و با قدم‌های مشخص تا رسیدن به نتیجه پیش می‌روند.",
  needsBackend: false,
  backendReason: "اپلیکیشن کاملاً آفلاین است و همه ایده‌ها و قدم‌ها روی خود گوشی ذخیره می‌شوند.",
  screens: [
    {
      name: "صفحه اصلی (داشبورد)",
      purpose: "نمایش خلاصه وضعیت ایده‌ها در یک نگاه و دسترسی سریع به ثبت ایده جدید",
      elements: [
        "سه کارت آماری: تعداد ایده‌های جدید، در حال انجام و انجام‌شده",
        "نوار جستجو برای پیدا کردن سریع ایده بر اساس عنوان",
        "لیست آخرین ایده‌های ثبت‌شده با برچسب وضعیت و تاریخ شمسی",
        "دکمه شناور «ثبت ایده جدید» به‌عنوان اقدام اصلی",
      ],
    },
    {
      name: "لیست ایده‌ها",
      purpose: "مشاهده، جستجو و فیلتر کردن همه ایده‌ها بر اساس وضعیت یا دسته‌بندی",
      elements: [
        "نوار جستجو در بالای صفحه",
        "چیپ‌های فیلتر وضعیت: همه، جدید، در حال انجام، انجام‌شده",
        "فیلتر دسته‌بندی (کار، شخصی، کسب‌وکار، خلاقانه)",
        "کارت هر ایده شامل عنوان، دسته‌بندی، درصد پیشرفت و تاریخ شمسی",
        "پیام مناسب وقتی لیست خالی است با دعوت به ثبت اولین ایده",
      ],
    },
    {
      name: "جزئیات ایده",
      purpose: "نمایش کامل یک ایده و مدیریت قدم‌های انجام آن",
      elements: [
        "عنوان، توضیح کامل، دسته‌بندی و اولویت ایده",
        "نوار پیشرفت درصدی بر اساس قدم‌های انجام‌شده",
        "لیست قدم‌ها (چک‌لیست) با امکان تیک زدن هر قدم",
        "دکمه افزودن قدم جدید",
        "دکمه‌های ویرایش و حذف ایده",
        "تغییر وضعیت ایده (جدید، در حال انجام، انجام‌شده)",
      ],
    },
    {
      name: "ثبت یا ویرایش ایده",
      purpose: "فرم ساده برای ثبت ایده تازه یا ویرایش ایده موجود",
      elements: [
        "فیلد عنوان ایده (الزامی)",
        "فیلد توضیحات چندخطی",
        "انتخاب دسته‌بندی از لیست آماده",
        "انتخاب اولویت: کم، متوسط، زیاد",
        "دکمه ذخیره و دکمه انصراف",
      ],
    },
  ],
  features: [
    "ثبت سریع ایده با عنوان، توضیح، دسته‌بندی و اولویت",
    "تقسیم هر ایده به قدم‌های کوچک قابل تیک زدن (چک‌لیست)",
    "محاسبه خودکار درصد پیشرفت هر ایده بر اساس قدم‌های انجام‌شده",
    "تغییر وضعیت ایده بین سه حالت جدید، در حال انجام و انجام‌شده",
    "جستجوی زنده در عنوان و توضیح ایده‌ها",
    "فیلتر ایده‌ها بر اساس وضعیت و دسته‌بندی",
    "کارت‌های آماری در داشبورد برای نمای کلی",
    "ویرایش و حذف ایده و قدم‌ها",
    "نمایش تاریخ شمسی ثبت هر ایده",
    "ذخیره‌سازی کامل و دائمی اطلاعات روی خود گوشی (بدون نیاز به اینترنت)",
  ],
  dataModel: [
    {
      entity: "Idea",
      fields: [
        { name: "id", type: "string" },
        { name: "title", type: "string" },
        { name: "description", type: "string" },
        { name: "category", type: "string" },
        { name: "priority", type: "string" },
        { name: "status", type: "string" },
        { name: "createdAt", type: "number" },
      ],
    },
    {
      entity: "Step",
      fields: [
        { name: "id", type: "string" },
        { name: "ideaId", type: "string" },
        { name: "title", type: "string" },
        { name: "isDone", type: "boolean" },
      ],
    },
  ],
  userFlows: [
    "باز کردن اپ ← دکمه «ثبت ایده جدید» ← نوشتن عنوان و توضیح ← انتخاب دسته‌بندی و اولویت ← ذخیره",
    "داشبورد ← انتخاب یک ایده ← افزودن قدم‌های انجام آن",
    "صفحه جزئیات ایده ← تیک زدن قدم‌ها ← مشاهده افزایش درصد پیشرفت",
  ],
  sampleContent: [
    "ایده: «راه‌اندازی فروشگاه آنلاین صنایع‌دستی» — دسته کسب‌وکار، اولویت زیاد، وضعیت در حال انجام با قدم‌های: تحقیق بازار، تهیه عکس محصول، انتخاب پلتفرم فروش",
    "ایده: «نوشتن کتاب مجموعه داستان کوتاه» — دسته خلاقانه، اولویت متوسط، وضعیت جدید با قدم‌های: فهرست داستان‌ها، نگارش پیش‌نویس اول",
    "ایده: «برنامه ورزش صبحگاهی» — دسته شخصی، اولویت متوسط، وضعیت انجام‌شده",
    "ایده: «یادگیری زبان انگلیسی تا سطح آیلتس» — دسته شخصی، اولویت زیاد، وضعیت در حال انجام",
  ],
  businessModules: ["telegram-bale-alerts", "payment-gateway", "seo-pack", "otp-admin"],
  devicePermissions: [],
});

/** Realistic, strictly-typed Flash Phase-2 output that imports directly from the deterministic foundation and wires all 4 screens + 4 business modules. */
const ideayarFlashPhase2Output = {
  files: [
    {
      path: "src/screens/DashboardScreen.tsx",
      content: `import { StatCard } from "../components/Layout";
import { formatJalali, formatNumber } from "../lib/fa";
import type { Idea, Step } from "../types";

export function DashboardScreen({
  ideas,
  steps,
  query,
  onQueryChange,
  onOpenIdea,
  onCreateNew,
}: {
  ideas: Idea[];
  steps: Step[];
  query: string;
  onQueryChange: (value: string) => void;
  onOpenIdea: (id: string) => void;
  onCreateNew: () => void;
}) {
  const newCount = ideas.filter((i) => i.status === "جدید").length;
  const activeCount = ideas.filter((i) => i.status === "در حال انجام").length;
  const doneCount = ideas.filter((i) => i.status === "انجام‌شده").length;
  const filtered = ideas.filter((i) => !query.trim() || i.title.includes(query.trim()) || i.description.includes(query.trim()));

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <StatCard label="جدید" value={formatNumber(newCount)} tone="primary" />
        <StatCard label="در حال انجام" value={formatNumber(activeCount)} tone="warning" />
        <StatCard label="انجام‌شده" value={formatNumber(doneCount)} tone="success" />
      </div>
      <div className="flex gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="جستجوی سریع ایده..."
          className="flex-1 rounded-xl border border-border bg-card px-3 py-2 text-sm"
        />
        <button type="button" onClick={onCreateNew} className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white">
          ثبت ایده جدید
        </button>
      </div>
      <div className="space-y-2">
        {filtered.slice(0, 5).map((idea) => {
          const itemSteps = steps.filter((s) => s.ideaId === idea.id);
          const done = itemSteps.filter((s) => s.isDone).length;
          return (
            <button
              key={idea.id}
              type="button"
              onClick={() => onOpenIdea(idea.id)}
              className="flex w-full items-center justify-between rounded-2xl border border-border bg-card p-4 text-start"
            >
              <div>
                <div className="font-bold">{idea.title}</div>
                <div className="text-xs text-ink-muted">{idea.category} · {formatJalali(idea.createdAt)}</div>
              </div>
              <span className="rounded-full bg-surface-muted px-2.5 py-1 text-xs font-semibold">
                {idea.status} ({formatNumber(done)}/{formatNumber(itemSteps.length)})
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
`,
    },
    {
      path: "src/screens/IdeasListScreen.tsx",
      content: `import { useState } from "react";
import { EmptyState } from "../components/Layout";
import { formatJalali, formatNumber } from "../lib/fa";
import type { Idea, Step } from "../types";

const STATUSES = ["همه", "جدید", "در حال انجام", "انجام‌شده"] as const;
const CATEGORIES = ["همه", "کار", "شخصی", "کسب‌وکار", "خلاقانه"] as const;

export function IdeasListScreen({
  ideas,
  steps,
  onOpenIdea,
  onCreateNew,
}: {
  ideas: Idea[];
  steps: Step[];
  onOpenIdea: (id: string) => void;
  onCreateNew: () => void;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("همه");
  const [categoryFilter, setCategoryFilter] = useState<string>("همه");

  const visible = ideas.filter((idea) => {
    if (statusFilter !== "همه" && idea.status !== statusFilter) return false;
    if (categoryFilter !== "همه" && idea.category !== categoryFilter) return false;
    if (query.trim() && !idea.title.includes(query.trim()) && !idea.description.includes(query.trim())) return false;
    return true;
  });

  return (
    <section className="space-y-4">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="جستجو در عنوان و توضیح ایده‌ها..."
        className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm"
      />
      <div className="flex flex-wrap gap-2">
        {STATUSES.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={\`rounded-full px-3 py-1 text-xs font-bold \${statusFilter === st ? "bg-primary text-white" : "border border-border bg-card"}\`}
          >
            {st}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={\`rounded-lg px-2.5 py-1 text-xs \${categoryFilter === cat ? "bg-primary/15 text-primary font-bold" : "border border-border bg-card text-ink-muted"}\`}
          >
            {cat}
          </button>
        ))}
      </div>
      {visible.length === 0 ? (
        <EmptyState
          title="ایده‌ای با این فیلتر پیدا نشد"
          description="اولین ایده خود را ثبت کنید تا قدم‌به‌قدم دنبال شود."
          action={
            <button type="button" onClick={onCreateNew} className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white">
              ثبت ایده جدید
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {visible.map((idea) => {
            const linked = steps.filter((s) => s.ideaId === idea.id);
            const pct = linked.length ? Math.round((linked.filter((s) => s.isDone).length / linked.length) * 100) : idea.status === "انجام‌شده" ? 100 : 0;
            return (
              <button
                key={idea.id}
                type="button"
                onClick={() => onOpenIdea(idea.id)}
                className="rounded-2xl border border-border bg-card p-4 text-start space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm">{idea.title}</strong>
                  <span className="text-xs text-primary font-bold">{formatNumber(pct)}٪</span>
                </div>
                <div className="text-xs text-ink-muted">{idea.category} · {idea.priority} · {formatJalali(idea.createdAt)}</div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
`,
    },
    {
      path: "src/screens/IdeaDetailScreen.tsx",
      content: `import { useState } from "react";
import { formatNumber } from "../lib/fa";
import type { Idea, Step } from "../types";

export function IdeaDetailScreen({
  idea,
  steps,
  onToggleStep,
  onAddStep,
  onChangeStatus,
  onEdit,
  onDelete,
  onNotify,
}: {
  idea: Idea;
  steps: Step[];
  onToggleStep: (stepId: string) => void;
  onAddStep: (ideaId: string, title: string) => void;
  onChangeStatus: (ideaId: string, status: string) => void;
  onEdit: (idea: Idea) => void;
  onDelete: (ideaId: string) => void;
  onNotify: (idea: Idea) => void;
}) {
  const [newStep, setNewStep] = useState("");
  const doneCount = steps.filter((s) => s.isDone).length;
  const progress = steps.length ? Math.round((doneCount / steps.length) * 100) : idea.status === "انجام‌شده" ? 100 : 0;

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold">{idea.title}</h2>
          <p className="mt-1 text-sm text-ink-muted">{idea.description}</p>
          <div className="mt-2 text-xs text-ink-muted">دسته: {idea.category} · اولویت: {idea.priority}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onEdit(idea)} className="rounded-xl border border-border px-3 py-1.5 text-xs font-bold">ویرایش</button>
          <button type="button" onClick={() => onNotify(idea)} className="rounded-xl border border-primary/40 px-3 py-1.5 text-xs font-bold text-primary">ارسال اعلان تلگرام/بله</button>
          <button type="button" onClick={() => onDelete(idea.id)} className="rounded-xl border border-red-300 px-3 py-1.5 text-xs font-bold text-red-600">حذف</button>
        </div>
      </div>

      <div className="space-y-1">
        <div className="flex justify-between text-xs font-bold">
          <span>پیشرفت قدم‌ها</span>
          <span>{formatNumber(progress)}٪</span>
        </div>
        <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
          <div className="h-full bg-primary" style={{ width: \`\${progress}%\` }} />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {["جدید", "در حال انجام", "انجام‌شده"].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => onChangeStatus(idea.id, st)}
            className={\`rounded-full px-3 py-1 text-xs font-bold \${idea.status === st ? "bg-primary text-white" : "border border-border"}\`}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        {steps.map((step) => (
          <label key={step.id} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm">
            <input type="checkbox" checked={step.isDone} onChange={() => onToggleStep(step.id)} />
            <span className={step.isDone ? "line-through text-ink-muted" : ""}>{step.title}</span>
          </label>
        ))}
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!newStep.trim()) return;
          onAddStep(idea.id, newStep.trim());
          setNewStep("");
        }}
      >
        <input
          value={newStep}
          onChange={(e) => setNewStep(e.target.value)}
          placeholder="افزودن قدم جدید..."
          className="flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white">افزودن قدم</button>
      </form>
    </section>
  );
}
`,
    },
    {
      path: "src/screens/IdeaFormScreen.tsx",
      content: `import { useState } from "react";
import type { Idea } from "../types";

export function IdeaFormScreen({
  initial,
  onSave,
  onCancel,
}: {
  initial: Idea | null;
  onSave: (draft: Omit<Idea, "id" | "createdAt">, existingId?: string) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [category, setCategory] = useState(initial?.category ?? "کسب‌وکار");
  const [priority, setPriority] = useState(initial?.priority ?? "متوسط");
  const [status, setStatus] = useState(initial?.status ?? "جدید");

  return (
    <form
      className="space-y-4 rounded-2xl border border-border bg-card p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onSave({ title: title.trim(), description: description.trim(), category, priority, status }, initial?.id);
      }}
    >
      <h2 className="text-base font-extrabold">{initial ? "ویرایش ایده" : "ثبت ایده جدید"}</h2>
      <input
        required
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="عنوان ایده (الزامی)"
        className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
      />
      <textarea
        rows={4}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="توضیحات ایده..."
        className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-xl border border-border bg-surface px-3 py-2 text-sm">
          {["کار", "شخصی", "کسب‌وکار", "خلاقانه"].map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={priority} onChange={(e) => setPriority(e.target.value)} className="rounded-xl border border-border bg-surface px-3 py-2 text-sm">
          {["کم", "متوسط", "زیاد"].map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl border border-border bg-surface px-3 py-2 text-sm">
          {["جدید", "در حال انجام", "انجام‌شده"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div className="flex gap-2">
        <button type="submit" className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-white">ذخیره</button>
        <button type="button" onClick={onCancel} className="rounded-xl border border-border px-4 py-2 text-xs font-bold">انصراف</button>
      </div>
    </form>
  );
}
`,
    },
    {
      path: "src/App.tsx",
      content: `import { useEffect, useState } from "react";
import { Layout } from "./components/Layout";
import { OtpAdminDrawer } from "./components/modules/OtpAdminDrawer";
import { APP_SCREENS, INITIAL_IDEAS, INITIAL_STEPS, loadStored, saveStored } from "./data/seed";
import { createPaymentCheckout } from "./lib/modules/paymentGateway";
import { SEO_METADATA } from "./lib/modules/seo";
import { sendBusinessAlert } from "./lib/modules/telegramBale";
import { DashboardScreen } from "./screens/DashboardScreen";
import { IdeaDetailScreen } from "./screens/IdeaDetailScreen";
import { IdeaFormScreen } from "./screens/IdeaFormScreen";
import { IdeasListScreen } from "./screens/IdeasListScreen";
import type { Idea, ScreenId, Step } from "./types";

export default function App() {
  const [ideas, setIdeas] = useState<Idea[]>(() => loadStored("ideas", INITIAL_IDEAS));
  const [steps, setSteps] = useState<Step[]>(() => loadStored("steps", INITIAL_STEPS));
  const [activeScreen, setActiveScreen] = useState<ScreenId>(APP_SCREENS[0]?.id ?? "home");
  const [selectedIdeaId, setSelectedIdeaId] = useState<string>(INITIAL_IDEAS[0]?.id ?? "");
  const [editingIdea, setEditingIdea] = useState<Idea | null>(null);
  const [query, setQuery] = useState("");
  const [adminOpen, setAdminOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    saveStored("ideas", ideas);
  }, [ideas]);

  useEffect(() => {
    saveStored("steps", steps);
  }, [steps]);

  const listScreenId: ScreenId = APP_SCREENS[1]?.id ?? activeScreen;
  const detailScreenId: ScreenId = APP_SCREENS[2]?.id ?? activeScreen;
  const formScreenId: ScreenId = APP_SCREENS[3]?.id ?? activeScreen;
  const activeIdea = ideas.find((i) => i.id === selectedIdeaId) ?? ideas[0] ?? null;

  async function handleNotify(idea: Idea) {
    const res = await sendBusinessAlert({
      eventType: "lead",
      title: idea.title,
      customerName: "کاربر ایده‌یار",
      details: [idea.category, idea.priority, idea.status],
    });
    setToast(res.ok ? "اعلان ایده آماده ارسال شد." : "خطا در ارسال اعلان");
  }

  async function handleUpgradeSupport() {
    const checkout = await createPaymentCheckout({
      amountToman: 99000,
      description: \`حمایت از \${SEO_METADATA.title}\`,
      orderId: \`pro-\${Date.now()}\`,
    });
    setToast(checkout.ok ? \`لینک درگاه آماده شد (\${checkout.authority ?? "آزمایشی"})\` : "درگاه در دسترس نیست");
  }

  return (
    <Layout
      title={SEO_METADATA.title}
      subtitle="ثبت و پیگیری قدم‌به‌قدم ایده‌ها"
      activeScreen={activeScreen}
      onSelectScreen={(id) => {
        if (id === formScreenId) setEditingIdea(null);
        setActiveScreen(id);
      }}
      headerActions={
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => void handleUpgradeSupport()} className="rounded-xl border border-border px-2.5 py-1.5 text-[11px] font-bold">
            حمایت / پرداخت
          </button>
          <button type="button" onClick={() => setAdminOpen(true)} className="rounded-xl bg-primary/15 px-2.5 py-1.5 text-[11px] font-bold text-primary">
            پنل مدیریت OTP
          </button>
        </div>
      }
      floatingAction={
        activeScreen !== formScreenId ? (
          <button
            type="button"
            onClick={() => {
              setEditingIdea(null);
              setActiveScreen(formScreenId);
            }}
            className="rounded-full bg-primary px-4 py-3 text-xs font-extrabold text-white shadow-lg"
          >
            + ثبت ایده جدید
          </button>
        ) : null
      }
    >
      {toast && (
        <div className="mb-4 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary">
          {toast}
        </div>
      )}

      {activeScreen === listScreenId ? (
        <IdeasListScreen
          ideas={ideas}
          steps={steps}
          onOpenIdea={(id) => {
            setSelectedIdeaId(id);
            setActiveScreen(detailScreenId);
          }}
          onCreateNew={() => {
            setEditingIdea(null);
            setActiveScreen(formScreenId);
          }}
        />
      ) : activeScreen === detailScreenId && activeIdea ? (
        <IdeaDetailScreen
          idea={activeIdea}
          steps={steps.filter((s) => s.ideaId === activeIdea.id)}
          onToggleStep={(stepId) =>
            setSteps((prev) => prev.map((s) => (s.id === stepId ? { ...s, isDone: !s.isDone } : s)))
          }
          onAddStep={(ideaId, title) =>
            setSteps((prev) => [...prev, { id: \`step-\${Date.now()}\`, ideaId, title, isDone: false }])
          }
          onChangeStatus={(ideaId, status) =>
            setIdeas((prev) => prev.map((i) => (i.id === ideaId ? { ...i, status } : i)))
          }
          onEdit={(idea) => {
            setEditingIdea(idea);
            setActiveScreen(formScreenId);
          }}
          onDelete={(ideaId) => {
            setIdeas((prev) => prev.filter((i) => i.id !== ideaId));
            setSteps((prev) => prev.filter((s) => s.ideaId !== ideaId));
            setActiveScreen(listScreenId);
          }}
          onNotify={(idea) => void handleNotify(idea)}
        />
      ) : activeScreen === formScreenId ? (
        <IdeaFormScreen
          initial={editingIdea}
          onCancel={() => setActiveScreen(APP_SCREENS[0]?.id ?? "home")}
          onSave={(draft, existingId) => {
            if (existingId) {
              setIdeas((prev) => prev.map((i) => (i.id === existingId ? { ...i, ...draft } : i)));
              setSelectedIdeaId(existingId);
              setActiveScreen(detailScreenId);
            } else {
              const id = \`idea-\${Date.now()}\`;
              setIdeas((prev) => [{ id, createdAt: Date.now(), ...draft }, ...prev]);
              setSelectedIdeaId(id);
              setActiveScreen(detailScreenId);
            }
          }}
        />
      ) : (
        <DashboardScreen
          ideas={ideas}
          steps={steps}
          query={query}
          onQueryChange={setQuery}
          onOpenIdea={(id) => {
            setSelectedIdeaId(id);
            setActiveScreen(detailScreenId);
          }}
          onCreateNew={() => {
            setEditingIdea(null);
            setActiveScreen(formScreenId);
          }}
        />
      )}

      <OtpAdminDrawer
        open={adminOpen}
        onClose={() => setAdminOpen(false)}
        appName={SEO_METADATA.title}
        records={ideas.map((idea) => ({
          id: idea.id,
          title: idea.title,
          status: idea.status,
          subtitle: idea.category,
        }))}
      />
    </Layout>
  );
}
`,
    },
  ],
  libraries: [],
  notes: "تمام ۴ صفحه و ۴ ماژول کسب‌وکار ایده‌یار روی اسکلت قطعی پیاده‌سازی شد.",
};

function arvanJsonResponse(model: string, payload: unknown, promptTokens = 4800, completionTokens = 4200) {
  return new Response(
    JSON.stringify({
      model,
      choices: [{ message: { content: JSON.stringify(payload) }, finish_reason: "stop" }],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        completion_tokens_details: { reasoning_tokens: 400 },
      },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

beforeAll(async () => {
  client = new PGlite();
  for (const file of readdirSync("drizzle")
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort()) {
    await client.exec(readFileSync(`drizzle/${file}`, "utf8"));
  }
  database = drizzle(client, { schema });
  h.database = database;
}, 60000);

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await client.exec("DELETE FROM ai_tariffs; DELETE FROM rate_limits; DELETE FROM users;");
  [devUser] = await database.insert(schema.users).values({ email: PRIMARY_DEVELOPER_EMAIL }).returning();
  vi.stubEnv("AI_GATEWAY_KIND", "arvan");
  vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
  vi.stubEnv("AI_GATEWAY_API_KEY", "fake-arvan-staging-key");
  vi.stubEnv("ARVAN_AGENT_FRONTEND_MODEL", "Gemini-2.5-Flash");
  vi.stubEnv("AI_DISABLE_AUTO_FALLBACK", "1");
  vi.stubEnv("AI_DISABLE_AUTO_RETRY", "1");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Ideayar staging: deterministic Spec-driven frontend-foundation (fake gateway, 0 paid calls)", () => {
  it("deterministically generates strictly-typed Ideayar types, linked seed ideas/steps, and 4-screen RTL Layout", () => {
    const first = buildDeterministicFrontendFoundation(
      { kind: "app", slug: "app-2ht2u", template: "capacitor" },
      ideayarSpec,
    );
    const second = buildDeterministicFrontendFoundation(
      { kind: "app", slug: "app-2ht2u", template: "capacitor" },
      ideayarSpec,
    );
    // Byte-identical across invocations so PostgreSQL input_hash replays cleanly on Resume.
    expect(first.files).toEqual(second.files);

    const byPath = Object.fromEntries(first.files.map((f) => [f.path, f.content]));
    expect(Object.keys(byPath).sort()).toEqual([
      "src/components/Layout.tsx",
      "src/data/seed.ts",
      "src/types.ts",
    ]);

    expect(byPath["src/types.ts"]).toContain("export interface Idea");
    expect(byPath["src/types.ts"]).toContain("export interface Step");
    expect(byPath["src/types.ts"]).toContain("isDone: boolean;");
    expect(byPath["src/types.ts"]).toContain("createdAt: number;");

    expect(byPath["src/data/seed.ts"]).toContain("export const INITIAL_IDEAS: Idea[]");
    expect(byPath["src/data/seed.ts"]).toContain("export const INITIAL_STEPS: Step[]");
    expect(byPath["src/data/seed.ts"]).toContain("راه‌اندازی فروشگاه آنلاین صنایع‌دستی");
    expect(byPath["src/data/seed.ts"]).toContain("تحقیق بازار");
    expect(byPath["src/data/seed.ts"]).toContain('"ideaId": "idea-1"');
    expect(byPath["src/data/seed.ts"]).toContain("صفحه اصلی (داشبورد)");
    expect(byPath["src/data/seed.ts"]).toContain("لیست ایده‌ها");
    expect(byPath["src/data/seed.ts"]).toContain("جزئیات ایده");
    expect(byPath["src/data/seed.ts"]).toContain("ثبت یا ویرایش ایده");

    expect(byPath["src/components/Layout.tsx"]).toContain('dir="rtl"');
    expect(byPath["src/components/Layout.tsx"]).toContain("export function Layout");
    expect(byPath["src/components/Layout.tsx"]).toContain("export function StatCard");
    expect(byPath["src/components/Layout.tsx"]).toContain("export function EmptyState");
  });

  it("builds Ideayar with 0 foundation gateway calls, 1 Flash screens call, real TypeScript verification, all 4 screens & all 4 modules", async () => {
    vi.stubEnv("AI_RUN_HARD_CAP_TOMAN", "60000");

    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: devUser!.id,
        name: "ایده‌یار",
        slug: "app-2ht2u",
        idea: ideayarSpec.summary,
        aiProvider: "openai",
        kind: "app",
        template: "capacitor",
        needsCloud: false,
        status: "spec_approved",
        spec: ideayarSpec,
        specApprovedAt: new Date("2026-12-05T13:41:24Z"),
      })
      .returning();

    const gatewayCalls: { model: string; maxTokens: number; existingPaths: string[]; system: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
        const body = JSON.parse(String(init?.body ?? "{}"));
        const sys = String(body.messages?.find((m: { role: string }) => m.role === "system")?.content ?? "");
        const userPayload = JSON.parse(
          String(body.messages?.find((m: { role: string }) => m.role === "user")?.content ?? "{}"),
        );
        gatewayCalls.push({
          model: body.model,
          maxTokens: body.max_tokens,
          existingPaths: (userPayload.existingFiles ?? []).map((f: { path: string }) => f.path),
          system: sys,
        });
        return arvanJsonResponse("google/gemini-2.5-flash", ideayarFlashPhase2Output, 5200, 4600);
      }),
    );

    const runId = await enqueueWorkflow(devUser!, project!, { kind: "code", provider: "openai" });
    expect(await workOne(undefined, { runId })).toBe(true);

    // Strictly ONE gateway call (Phase 2 screens only); Phase 1 foundation used 0 gateway calls.
    expect(gatewayCalls).toHaveLength(1);
    expect(gatewayCalls[0]).toMatchObject({
      model: "Gemini-2.5-Flash",
      maxTokens: FRONTEND_SCREENS_MAX_OUTPUT_TOKENS,
    });
    expect(gatewayCalls[0]!.system).toContain("PHASE 2 OF 2 (SCREENS & ENTRY)");
    expect(gatewayCalls[0]!.existingPaths.sort()).toEqual([
      "src/components/Layout.tsx",
      "src/data/seed.ts",
      "src/types.ts",
    ]);

    const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
    expect(run?.status).toBe("succeeded");

    const tasks = await database.select().from(schema.agentTasks).where(eq(schema.agentTasks.runId, runId));
    const taskByKey = Object.fromEntries(tasks.map((t) => [t.key, t]));
    expect(taskByKey["frontend-foundation"]?.status).toBe("succeeded");
    expect((taskByKey["frontend-foundation"]?.output as { model?: string })?.model).toBe("deterministic-foundation");
    expect(taskByKey["frontend"]?.status).toBe("succeeded");
    // No repair/debugger call needed: real TypeScript compiler passed on round 0!
    expect(taskByKey["repair-0"]).toBeUndefined();

    const [ev] = await database.select().from(schema.evaluations).where(eq(schema.evaluations.runId, runId));
    expect(ev?.status).toBe("passed");
    const checks = ((ev?.report as any)?.verification?.checks ?? []) as { name: string; status: string }[];
    expect(checks.find((c) => c.name === "typecheck")?.status).toBe("passed");

    const [gen] = await database.select().from(schema.generationJobs).where(eq(schema.generationJobs.id, runId));
    const allPaths = new Set((gen?.files ?? []).map((f) => f.path));

    // All 3 deterministic foundation files + all 4 screens + App.tsx preserved
    for (const required of [
      "src/types.ts",
      "src/data/seed.ts",
      "src/components/Layout.tsx",
      "src/screens/DashboardScreen.tsx",
      "src/screens/IdeasListScreen.tsx",
      "src/screens/IdeaDetailScreen.tsx",
      "src/screens/IdeaFormScreen.tsx",
      "src/App.tsx",
    ]) {
      expect(allPaths.has(required), `missing ${required}`).toBe(true);
    }

    // All 4 pre-installed business modules preserved in rendered project
    for (const modPath of [
      "src/lib/modules/telegramBale.ts",
      "src/lib/modules/paymentGateway.ts",
      "src/lib/modules/otpAdmin.ts",
      "src/components/modules/OtpAdminDrawer.tsx",
      "src/lib/modules/seo.ts",
      "public/robots.txt",
      "public/sitemap.xml",
    ]) {
      expect(allPaths.has(modPath), `missing business module file ${modPath}`).toBe(true);
    }

    // Cost accounting: exactly 1 settled reservation (0 held), strictly below 60,000 Toman cap
    const reservations = await database
      .select()
      .from(schema.usageReservations)
      .where(eq(schema.usageReservations.runId, runId));
    expect(reservations).toHaveLength(1);
    expect(reservations[0]?.state).toBe("settled");
    expect(Number(reservations[0]?.reservedToman ?? 0)).toBeLessThanOrEqual(60_000);

    const records = await database
      .select()
      .from(schema.usageRecords)
      .where(eq(schema.usageRecords.runId, runId));
    expect(records).toHaveLength(1);
    expect(records[0]?.estimatedCostToman).toBeGreaterThan(0);
    expect(records[0]?.estimatedCostToman ?? 0).toBeLessThan(60_000);
  });

  it("replays deterministic foundation cleanly on Resume and enforces AI_RUN_HARD_CAP_TOMAN before calling gateway", async () => {
    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: devUser!.id,
        name: "ایده‌یار (تست Resume و سقف)",
        slug: "app-2ht2u-resume",
        idea: ideayarSpec.summary,
        aiProvider: "openai",
        kind: "app",
        template: "capacitor",
        needsCloud: false,
        status: "spec_approved",
        spec: ideayarSpec,
        specApprovedAt: new Date("2026-12-05T13:41:24Z"),
      })
      .returning();

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      // Phase A: Timeout on frontend call under 60,000 Toman cap -> 1 call, 1 held reservation, 0 auto-retry.
      vi.stubEnv("AI_RUN_HARD_CAP_TOMAN", "60000");
      let shouldTimeout = true;
      let calls = 0;
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          calls += 1;
          if (shouldTimeout) {
            throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
          }
          return arvanJsonResponse("google/gemini-2.5-flash", ideayarFlashPhase2Output, 5200, 4600);
        }),
      );

      const runId = await enqueueWorkflow(devUser!, project!, { kind: "code", provider: "openai" });
      expect(await workOne(undefined, { runId })).toBe(true);
      expect(calls).toBe(1);
      expect(await workOne(undefined, { runId })).toBe(false);
      expect(calls).toBe(1);

      const [resAfterTimeout] = await database
        .select()
        .from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runId));
      expect(resAfterTimeout?.state).toBe("held");
      const firstReserved = Number(resAfterTimeout?.reservedToman ?? 0);
      expect(firstReserved).toBeGreaterThan(0);

      // Phase B: Lower hard cap below (firstReserved + nextReservation) -> Resume MUST block BEFORE calling gateway!
      vi.stubEnv("AI_RUN_HARD_CAP_TOMAN", String(firstReserved + 1000));
      shouldTimeout = false;
      const [p1] = await database.select().from(schema.projects).where(eq(schema.projects.id, project!.id));
      await resumeWorkflow(devUser!, p1!);
      expect(await workOne(undefined, { runId })).toBe(true);
      expect(calls).toBe(1); // Blocked BEFORE any outbound HTTP call!

      const [cappedRun] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(cappedRun?.status).toBe("failed");
      expect(cappedRun?.error).toContain("سقف هزینهٔ تجمعی");

      // Phase C: Set cap high enough to cover retained 'held' reservation + 1 resumed Phase-2 call
      // -> Resume replays deterministic foundation (0 calls), runs ONLY frontend (1 new call), and succeeds!
      const resumeCap = firstReserved * 2 + 5000;
      vi.stubEnv("AI_RUN_HARD_CAP_TOMAN", String(resumeCap));
      const [p2] = await database.select().from(schema.projects).where(eq(schema.projects.id, project!.id));
      await resumeWorkflow(devUser!, p2!);
      expect(await workOne(undefined, { runId })).toBe(true);
      expect(calls).toBe(2);

      const [finalRun] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(finalRun?.status).toBe("succeeded");

      const allRes = await database
        .select()
        .from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runId));
      expect(allRes).toHaveLength(2);
      expect(allRes.filter((r) => r.state === "held")).toHaveLength(1);
      expect(allRes.filter((r) => r.state === "settled")).toHaveLength(1);
      const cumulativeReserved = allRes.reduce((acc, r) => acc + Number(r.reservedToman ?? 0), 0);
      expect(cumulativeReserved).toBeLessThanOrEqual(resumeCap);
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});

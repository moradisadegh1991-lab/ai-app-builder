# نقشهٔ راه و پیگیری پیشرفت Idea2App AI (استودیوی کلاس جهانی ساخت اپ و وب)

> **سازوکار ماندگار پیگیری کارها**: این فایل منبع اصلی حقیقت (Single Source of Truth) برای مسیر ارتقای پلتفرم است. هر زمان کاربر برگردد و بگوید **«ادامه بده»** یا **«کار بعدی»**، دقیقاً از **ایستگاه فعلی** زیر شروع می‌کنیم، پیاده‌سازی و تست کامل (`typecheck` + `test` + `build`) انجام می‌دهیم، تیک آن بخش را `[x]` می‌زنیم، گزارش آن را در جدول پایین ثبت می‌کنیم و در `main` مرج/پوش می‌کنیم.

---

## ایستگاه فعلی (Current Checkpoint)

- **پیشرفت کل**: `25 / 25` بخش تکمیل و تست‌شده (`100%` — تمامی فازهای ۰ تا ۵ به‌طور کامل تکمیل شدند 🎉)
- **فاز فعال**: تمامی فازهای ۰ تا ۵ تکمیل شدند
- **کار بعدی آمادهٔ اجرا**: هیچ مورد ناتمامی باقی نمانده است
- **آخرین بخش تأییدشده**: `P5-6` (ثبت‌شده در جدول پیشرفت پایین)

---

## پروتکل استاندارد اتمام هر بخش (Definition of Done)

هیچ بخشی تیک `[x]` نمی‌خورد مگر اینکه هر ۵ شرط زیر پاس شده باشند:
1. پیاده‌سازی کامل (فرانت‌اند، بک‌اند/API و مستندسازی در صورت نیاز).
2. افزودن یا به‌روزرسانی تست‌های خودکار مرتبط در `tests/`.
3. اجرای موفق `npm run typecheck` (۰ خطا).
4. اجرای موفق کل مجموعه تست‌ها `npm test` (۰ خطا).
5. اجرای موفق `npm run build` (و در تغییرات زیرساختی `npm run build:selfhost`)، تیک زدن `[x]` در همین فایل، به‌روزرسانی بخش «ایستگاه فعلی»، کامیت تمیز و مرج/پوش در `main`.

---

## فاز ۰: زیربنای موتور ساخت کد و امنیت (تکمیل‌شده)

- [x] **P0-1 — بازطراحی موتور ساخت کد + کامپایلر/اسکنر امنیتی + استودیوی کد**
  - تبدیل زنجیرهٔ ۶ ایجنتی به موتور چابک مبتنی بر نقشهٔ مرحله قبل (`buildSpecBlueprint`)، خودترمیمی قطعی و پارسر واقعی TypeScript + اسکنر امنیتی (`src/lib/agents/verifier.ts`)، مقاوم‌سازی JSON/Schema و بازطراحی UX بخش کد (`CodeSection.tsx`).
  - کامیت تأییدشده: `06ca0b3` (۳۰۳ تست پاس + بیلد موفق).
- [x] **P0-2 — ارتقای امنیتی Next.js و هدرهای HTTP**
  - ارتقای `next` از `16.4.3` به `16.5.0` (۰ آسیب‌پذیری در `npm audit --omit=dev`)، فعال‌سازی `experimental.agentUpgrade: "security"` و افزودن هدرهای `Permissions-Policy`، `Cross-Origin-Opener-Policy` و `X-DNS-Prefetch-Control`.
  - کامیت تأییدشده: `14bae0b`.

---

## فاز ۱: جهش تجربهٔ کاربری و «لحظهٔ شگفتی» (Quick Wins — بیشترین نرخ تبدیل)

- [x] **P1-1 — تاریخچهٔ نسخه‌ها و بازگشت ۱-کلیکی (Version History & Instant Rollback)**
  - **هدف**: کاربر با خیال راحت تغییرات AI را امتحان کند و هر لحظه با ۱ کلیک به هر نسخهٔ قبلیِ `generation_jobs` برگردد (بدون مصرف توکن).
  - **تحویل‌دادنی‌ها**:
    - API لیست نسخه‌های موفق پروژه و endpoint بازگردانی ایمن (`POST /api/projects/[id]/generations/[generationId]/restore`) با بررسی مالکیت و قفل نبودن workflow فعال.
    - پنل تاریخچهٔ نسخه‌ها در `CodeSection.tsx` (نمایش زمان، نوع ساخت/ویرایش، مدل، خلاصه و دکمهٔ «بازگشت به این نسخه»).
    - تست‌های کامل API و DB برای restore و جلوگیری از دسترسی غیرمجاز (`tests/generation-history.test.ts` — ۴ تست پاس).

- [x] **P1-2 — دستیار هوشمند عمق‌دهی ایده و مصاحبهٔ پویا (AI Product Co-Founder)**
  - **هدف**: تبدیل ایده‌های کوتاه ۱-خطی کاربران غیرفنی به توصیف فنی، عمیق و دقیق پیش از ساخت نقشه.
  - **تحویل‌دادنی‌ها**:
    - API جدید `POST /api/ai/expand-idea` برای عمق‌دهی هوشمند ایده، پیشنهاد نام برند، جریان‌های کاربری، صفحات پیشنهادی و تولید هم‌زمان سؤالات تطبیقی با گزینه‌های ۱-کلیکی در `NewProjectForm.tsx`.
    - غنی‌سازی `AppSpec`، `SPEC_SYSTEM`، `buildSpecBlueprint` و `RequirementsSection.tsx` با `valueProposition`، `userFlows` و `sampleContent` با حفظ سازگاری کامل با پروژه‌های قدیمی.
    - تست‌های کامل واحد و یکپارچه‌سازی (`tests/idea-expand.test.ts` — ۴ تست پاس).

- [x] **P1-3 — پیش‌نمایش زندهٔ واقعی در مرورگر (Instant Live Sandboxed Preview)**
  - **هدف**: کاربر بلافاصله پس از ساخت کد (قبل از GitHub/Vercel/VPS) اپ یا وب‌سایت واقعیِ ساخته‌شده را زنده ببیند و با دکمه‌ها و فرم‌هایش تعامل کند.
  - **تحویل‌دادنی‌ها**:
    - کامپایلر درون‌حافظه‌ای `src/lib/preview/bundle.ts` با `esbuild` و `Tailwind CSS v4` (بدون وابستگی به CDN خارجی، شیم‌های کامل برای `lucide-react`، `react-router-dom`، `zustand`، `recharts`، `date-fns` و `@capacitor/*`، پلی‌فیل امن `localStorage` و CSP سخت‌گیرانه `default-src 'none'`).
    - مسیر API احراز هویت‌شده `GET /api/projects/[id]/live-preview` و ارتقای `InteractiveProductPreview.tsx` با `iframe` ایزوله (`sandbox="allow-scripts"`)، سوییچر «اجرای زنده / نقشهٔ صفحات»، نمای موبایل/تبلت/دسکتاپ و بازگشت امن در خطا.
    - تست‌های واحد، امنیتی (جلوگیری از path traversal و `node:fs` و `</script>`) و API (`tests/live-preview.test.ts` — ۴ تست پاس).

- [x] **P1-4 — انتخاب سبک بصری و نقشهٔ ناوبری (Design Style Presets & Sitemap Preview)**
  - **هدف**: کنترل دقیق‌تر ظاهر و حس‌وحال محصول در مرحلهٔ نیازمندی‌ها پیش از ساخت کد.
  - **تحویل‌دادنی‌ها**:
    - ۵ پک سبک بصری آماده در `src/lib/design-presets.ts` (مینیمال تمیز، مدرن پرانرژی، رسمی شرکتی، لوکس تیره و طلایی، گرم و صمیمی) با پالت و توکن‌های کامل، انتخابگر دیداری در `RequirementsSection.tsx` و تزریق مستقیم به `AppSpec`، `buildSpecBlueprint`، قالب‌های Vite/Expo و پیش‌نمایش زنده (`src/lib/preview/bundle.ts`).
    - موتور ساخت گراف ناوبری قطعی (`src/lib/sitemap.ts`) و پیش‌نمایش تعاملی نقشهٔ صفحات (`src/components/workspace/SitemapPreview.tsx`) با قابلیت انتخاب صفحهٔ شروع، نمایش مسیرها/جریان‌های کاربری و انتقال مستقیم `sitemap` به `buildSpecBlueprint`.
    - تست‌های کامل واحد و یکپارچه‌سازی (`tests/design-presets-sitemap.test.ts` — ۴ تست پاس).

---

## فاز ۲: تمپلیت‌های واقعی و ماژول‌های پول‌ساز کسب‌وکار (مزیت رقابتی پایدار)

- [x] **P2-1 — کتابخانهٔ تمپلیت‌های کد واقعی و قابل‌ریمیکس (Real Starter Kits)**
  - **هدف**: ارائهٔ ۶ تا ۸ تمپلیت کد واقعیِ مهندسی‌شده و تست‌شده (فروشگاه تومانی، نوبت‌دهی کلینیک، منوی دیجیتال کافه/رستوران، لندینگ شرکتی، پنل CRM، اپ بازرسی میدانی) که کاربر با ۱ کلیک Remix کند و AI فقط شخصی‌سازی کند (سرعت ۵ برابر و کیفیت تضمینی).
  - **تحویل‌دادنی‌ها**:
    - کتابخانهٔ ۶ تمپلیت واقعی و تست‌شده در `src/lib/starter-kits/` (`toman-shop`، `clinic-booking`، `cafe-menu`، `corporate-landing`، `sales-crm`، `field-inspector`) همراه با کاتالوگ سبک سمت کلاینت (`catalog.ts`)، موتور رندر و تأیید کامپایلر (`renderStarterKitProject`) و پیش‌نمایش زندهٔ کش‌شده (`buildStarterKitPreview`).
    - مسیر API احراز هویت‌شده `GET /api/starter-kits/[id]/preview` و گالری تعاملی انتخاب و پیش‌نمایش زنده (`StarterKitGallery.tsx`) در فرم ساخت پروژه جدید (`NewProjectForm.tsx`).
    - ریمیکس فوری ۱-کلیکی در `POST /api/projects` (تحویل آنی پروژهٔ تأییدشده با ۰ توکن اولیه) و حالت `REMIX MODE` در `src/lib/agents/orchestrator.ts` برای شخصی‌سازی نقطه‌ای توسط AI به‌جای بازنویسی از صفر + نمایش شفاف برچسب ریمیکس در `CodeSection.tsx`.
    - تست‌های کامل واحد، کامپایلر/امنیت `verifier.ts`، پیش‌نمایش زنده و API ریمیکس (`tests/starter-kits.test.ts` و `tests/starter-kit-remix-api.test.ts` — ۷ تست جدید، کل مجموعه ۳۲۶/۳۲۶ پاس).

- [x] **P2-2 — ویرایش نقطه‌ای روی پیش‌نمایش و نمایش تغییرات (Click-to-Edit & Diff Summary)**
  - **هدف**: امکان کلیک مستقیم روی هر بخش در پیش‌نمایش برای ویرایش دقیق + نمایش شفاف فایل‌ها و تغییرات اعمال‌شده در هر ویرایش.
  - **تحویل‌دادنی‌ها**:
    - ابزار بازرس نقطه‌ای درون‌حافظه‌ای و بدون وابستگی خارجی در `src/lib/preview/bundle.ts` (با حفظ CSP سخت‌گیرانه) همراه با اعتبارسنجی امن در `src/lib/edit-target.ts` و کنترل انتخاب مستقیم در `InteractiveProductPreview.tsx` (در هر دو حالت اجرای زنده و نقشهٔ صفحات).
    - انتقال هدف انتخاب‌شده (`target`) از `CodeSection.tsx` و `ProjectWorkspace.tsx` به `POST /api/projects/[id]/edit`، `AgentTaskInput` و `orchestrator.ts` (`CLICK-TO-EDIT MODE`) برای اعمال تغییر جراحی روی همان بخش.
    - موتور مقایسهٔ خط‌به‌خط و فایل‌به‌فایل بدون وابستگی خارجی (`src/lib/diff.ts`)، مسیر احراز هویت‌شده `GET /api/projects/[id]/generations/[generationId]/diff` و پنل شفاف `DiffSummaryPanel.tsx` با نمایش فایل‌های جدید/ویرایش‌شده/حذف‌شده، مقایسهٔ خط‌به‌خط Unified Diff و دکمهٔ «تغییرات» در تاریخچهٔ نسخه‌ها.
    - تست‌های کامل واحد، پیش‌نمایش، ارکستراتور و API با دیتابیس PGlite (`tests/click-to-edit-and-diff.test.ts` و `tests/generation-diff-api.test.ts` — ۷ تست جدید، کل مجموعه ۳۳۳/۳۳۳ پاس).

- [x] **P2-3 — ماژول‌های آمادهٔ کسب‌وکار (Plug-and-Play Business Modules)**
  - **هدف**: افزودن ۱-کلیکی قابلیت‌های پول‌ساز به اپ/سایت تولیدشده:
    - اطلاع‌رسانی خودکار سفارش/نوبت به ربات تلگرام یا بله (`src/lib/modules/telegramBale.ts` + `server/modules/telegramBale.ts`).
    - اسکلت آمادهٔ درگاه پرداخت زرین‌پال v4 / Stripe (`src/lib/modules/paymentGateway.ts` + `server/modules/payment.ts`).
    - ورود با شماره موبایل ایران (OTP) و پنل مدیریت آماده Admin CRUD (`src/lib/modules/otpAdmin.ts`، `src/components/modules/OtpAdminDrawer.tsx` + `server/modules/otpAdmin.ts`).
    - پک سئوی خودکار (OpenGraph، Twitter Card، Canonical، JSON-LD در `index.html` + `public/robots.txt`، `public/sitemap.xml` و `src/lib/modules/seo.ts`).
  - **تحویل‌دادنی‌ها**:
    - رجیستری و موتور تولید فایل‌های ماژول در `src/lib/business-modules/`، اتصال به `AppSpec`، قالب‌های Vite/Backend (`src/lib/templates/`) و `buildSpecBlueprint` در `orchestrator.ts`.
    - مسیر `POST /api/projects/[id]/modules` برای نصب فوری ۱-کلیکی (۰ توکن با تأیید کامپایلر و ثبت نسخه در تاریخچه) یا اتصال هوشمند به صفحات با AI + کامپوننت `BusinessModulesPicker.tsx` در هر دو مرحلهٔ نیازمندی‌ها و استودیوی کد.
    - تست‌های کامل واحد، کامپایلر/امنیت `verifier.ts`، پیش‌نمایش زنده و API با دیتابیس PGlite (`tests/business-modules.test.ts` و `tests/business-modules-api.test.ts` — ۵ تست جدید، کل مجموعه ۳۳۸/۳۳۸ پاس).

- [x] **P2-4 — تولید خودکار دارایی‌های برند و آیکون واقعی APK (Brand & App Assets)**
  - **هدف**: تولید خودکار آیکون اپلیکیشن (Adaptive Icon)، Splash Screen و گرافیک/کاورهای SVG متناسب با رنگ و حوزهٔ برند در قالب‌های Web، Capacitor و Expo.
  - **تحویل‌دادنی‌ها**:
    - موتور ایزومورفیک تولید دارایی‌های برند (`src/lib/brand-assets.ts`) با تشخیص هوشمند حوزهٔ کسب‌وکار (فروشگاه، کلینیک، کافه/رستوران، CRM، بازرسی میدانی، آموزش، شرکتی، عمومی) و تولید SVGهای ایمن (ضد XSS) برای آیکون اپ، صفحهٔ شروع (Splash) و کاور OpenGraph (۱۲۰۰×۶۳۰) متناسب با پالت و سبک بصری انتخاب‌شده.
    - تزریق خودکار در قالب‌ها: Web/PWA (`public/brand/*.svg`، `public/site.webmanifest`، لینک Favicon/Apple Touch/OG Image در `index.html`)، Capacitor (`scripts/apply-android-assets.mjs` برای تولید VectorDrawable بومی اندروید `ic_launcher_foreground.xml`، `ic_launcher_background.xml`، `mipmap-anydpi-v26/ic_launcher*.xml` و `drawable/splash.xml` در CI) و Expo (`app.json` icon/splash/adaptiveIcon + اسکریپت بدون وابستگی `scripts/generate-expo-assets.mjs` برای تولید PNGهای واقعی).
    - کارت پیش‌نمایش زنده و دانلود ۱-کلیکی SVGها (`BrandAssetsCard.tsx`) در هر دو مرحلهٔ نیازمندی‌ها (`RequirementsSection.tsx`) و استودیوی کد (`CodeSection.tsx`).
    - تست‌های کامل واحد، قالب‌ها و اجرای واقعی اسکریپت‌های Capacitor و Expo (`tests/brand-assets.test.ts` — ۴ تست جدید، کل مجموعه ۳۴۲/۳۴۲ پاس).

---

## فاز ۳: مقیاس‌پذیری و درآمد اشتراکی پایدار (Managed SaaS & Growth)

- [x] **P3-1 — انتشار فوری ۱-کلیکی روی ساب‌دامین مدیریت‌شده (`*.idea2app.ir`)**
  - **هدف**: حذف دیوار فنی GitHub/Vercel برای کاربران غیرفنی و تحویل لینک زندهٔ آنی پس از ساخت کد.
  - **تحویل‌دادنی‌ها**:
    - جدول جدید `managed_publishes` در `src/lib/db/schema.ts` + مایگریشن `drizzle/0016_managed_publishes.sql` (و همگام‌سازی `_journal.json` و `all-in-one.sql`) با ذخیرهٔ ساب‌دامین یکتا، HTML کامپایل‌شده، وضعیت (`live`/`unpublished`)، حجم بسته و شمارندهٔ بازدید.
    - موتور انتشار مدیریت‌شده در `src/lib/managed-hosting.ts` و اعتبارسنجی ساب‌دامین/رزروها در `src/lib/managed-hosting-domain.ts` (کامپایل بدون CDN همراه با Favicon برند، OpenGraph و هدرهای امنیتی سخت‌گیرانه CSP).
    - مسیریابی wildcard ساب‌دامین در `src/proxy.ts` (استاندارد Next.js 16) + روت عمومی `GET /sites/[subdomain]` و روت‌های احراز هویت‌شده `POST/DELETE /api/projects/[id]/publish`.
    - کارت انتشار ۱-کلیکی `InstantPublishCard.tsx` در هر دو بخش `CodeSection.tsx` و `DeploySection` (`ProjectWorkspace.tsx`) + نمایش وضعیت به‌روزرسانی نسخه و آمار بازدید بدون نیاز به GitHub/Vercel.
    - تست‌های کامل واحد، `proxy.ts` و API با دیتابیس PGlite (`tests/managed-publish.test.ts` — ۲ تست جامع، کل مجموعه ۳۴۴/۳۴۴ پاس + `assemble-standalone.mjs` موفق).

- [x] **P3-2 — بیلد ابری APK بدون نیاز به حساب GitHub شخصی کاربر**
  - **هدف**: ساخت و دانلود مستقیم فایل نصب اندروید از طریق زیرساخت مدیریت‌شدهٔ پلتفرم با سهمیه‌بندی پلن‌ها.
  - **تحویل‌دادنی‌ها**:
    - مایگریشن `drizzle/0017_managed_cloud_apk_builds.sql` (و همگام‌سازی `_journal.json` و `all-in-one.sql`) همراه با ستون‌های `provider`/`generation_id`/`builder_owner`/`builder_repo` روی `build_jobs`، `managed_build_owner`/`managed_build_repo` روی `projects`، جدول `managed_apk_admissions` و تابع اتمی PostgreSQL `admit_managed_apk_build` با قفل سطح کاربر (کاملاً ایزوله از سهمیهٔ GitHub شخصی `admit_free_build`).
    - سرویس مدیریت‌شدهٔ `src/lib/managed-apk.ts` با سهمیه‌بندی ۳۰ روزهٔ پلن‌ها (`رایگان: ۲`، `پلاس: ۱۵`، `پرو: ۶۰`، `مکس: ۲۰۰`، `توسعه‌دهنده: نامحدود` + امکان بازنویسی با `MANAGED_APK_QUOTA_*`)، ایجاد مخزن خصوصی روی زیرساخت پلتفرم (`MANAGED_APK_GITHUB_TOKEN` و `MANAGED_APK_GITHUB_ORG`)، تزریق خودکار `API_URL`، مخفی‌سازی کامل آدرس مخزن و توکن پلتفرم از کاربر و دانلود مستقیم با لینک امضاشدهٔ کوتاه‌عمر در `GET /api/projects/[id]/apk`.
    - مسیر جدید `POST /api/projects/[id]/cloud-apk`، پشتیبانی کامل `syncBuild`/`rebuild`/`downloadApkUrl` در `src/lib/pipeline.ts` و بازسازی خودکار در `worker.ts` پس از اصلاح خطا (`fix`) بدون نیاز به GitHub شخصی.
    - کارت ۱-کلیکی `CloudApkBuildCard.tsx` با نوار سهمیه، پیشرفت زنده، دانلود مستقیم APK و اصلاح خودکار خطا در هر دو بخش `BuildSection.tsx` و `CodeSection.tsx` + ارتقای `workspace/model.ts` (هدایت مستقیم اپ‌ها به بیلد ابری بدون مانع GitHub) و جدول مقایسهٔ `/pricing`.
    - تست‌های کامل واحد، سهمیه‌بندی اتمی، امنیت و API با دیتابیس PGlite (`tests/managed-cloud-apk.test.ts` — ۵ تست جامع، کل مجموعه ۳۴۹/۳۴۹ پاس + `build:selfhost` موفق).

- [x] **P3-3 — اتصال دامنهٔ اختصاصی + آنالیتیکس داخلی پروژه‌ها**
  - **هدف**: اتصال دامنهٔ `.ir` / `.com` و نمایش آمار بازدید، ثبت فرم و سفارش برای صاحبان سایت/اپ.
  - **تحویل‌دادنی‌ها**:
    - جداول جدید `custom_domains` و `project_analytics_events` در `src/lib/db/schema.ts` + مایگریشن `drizzle/0018_custom_domains_and_analytics.sql` (و همگام‌سازی `_journal.json` و `all-in-one.sql`).
    - موتور اعتبارسنجی دامنهٔ `.ir`/`.com` و ساخت راهنمای DNS (TXT + CNAME/A برای آروان‌کلود، کلودفلر و ثبت‌کننده‌ها) در `src/lib/custom-domains-shared.ts` و تأیید واقعی DNS (`resolveTxt`/`resolveCname`/`resolve4`) در `src/lib/custom-domains.ts` + مسیریابی دامنه‌های اختصاصی در `src/proxy.ts` و رندر عمومی `GET /sites/domain/[domain]`.
    - موتور آنالیتیکس داخلی حریم‌خصوصی‌محور (`src/lib/project-analytics.ts`) بدون کوکی و بدون ذخیرهٔ IP خام، تزریق خودکار ردیاب سبک درون بستهٔ HTML منتشرشده (با حفظ تک‌تگ `<script>` و `connect-src 'self'` در CSP) برای ثبت خودکار بازدید صفحه، بازدیدکنندهٔ یکتا، ارسال فرم، سفارش/رزرو و مبلغ تومانی.
    - مسیرهای API: `GET/POST /api/projects/[id]/domains`، `DELETE /api/projects/[id]/domains/[domainId]`، `POST /api/projects/[id]/domains/[domainId]/verify`، `GET /api/projects/[id]/analytics` و دریافت‌کنندهٔ rate-limited عمومی `POST /api/public/analytics`.
    - کارت‌های تعاملی `CustomDomainCard.tsx` (با کپی ۱-کلیکی رکوردهای DNS و بررسی زنده) و `ProjectAnalyticsCard.tsx` (۴ کارت KPI، نمودار روند روزانهٔ ۷/۱۴/۳۰ روزه و فید آخرین فرم‌ها و سفارش‌ها) در `ProjectWorkspace.tsx` و `OverviewSection.tsx` + به‌روزرسانی جدول مقایسهٔ `/pricing`.
    - تست‌های کامل واحد، `proxy.ts`، تأیید DNS، رندر دامنهٔ اختصاصی و آنالیتیکس روی PGlite (`tests/custom-domains-and-analytics.test.ts` — ۳ تست جامع، کل مجموعه ۳۵۲/۳۵۲ پاس + `build:selfhost` موفق).

- [x] **P3-4 — گالری عمومی نمونه‌کارها و ریمیکس اجتماعی (Showcase & PLG Loop)**
  - **هدف**: صفحهٔ نمایش نمونه‌کارهای ساخته‌شده با Idea2App AI و دکمهٔ «شبیه این بساز» برای جذب ارگانیک کاربر.
  - **تحویل‌دادنی‌ها**:
    - ستون‌های گالری عمومی (`showcase_enabled`، `showcase_category`، `showcase_tagline`، `remix_count`، `showcase_published_at`) روی `managed_publishes` در `src/lib/db/schema.ts` + مایگریشن `drizzle/0019_public_showcase.sql` (و همگام‌سازی `_journal.json` و `all-in-one.sql`) با ایندکس جزئی بهینه.
    - سرویس گالری عمومی و ریمیکس اجتماعی در `src/lib/showcase.ts` و انواع مشترک `src/lib/showcase-shared.ts`: ترکیب پروژه‌های زنده و اختیاری (opt-in) کاربران با تمپلیت‌های رسمی آماده، بدون افشای ایمیل سازنده، ریمیکس فوری ۱-کلیکی در فضای کاربری (با ۰ توکن و اعمال سهمیهٔ `maxProjects`) و شمارشگر اتمی ریمیکس.
    - مسیرهای API: `GET /api/showcase` (کاتالوگ عمومی با فیلتر دسته‌بندی/نوع/جست‌وجو)، `GET /api/showcase/preview/[id]` (پیش‌نمایش زندهٔ ایزوله با CSP سخت‌گیرانه `default-src 'none'`)، `POST /api/showcase/remix` (ریمیکس ۱-کلیکی) و `PATCH /api/projects/[id]/publish` (فعال/غیرفعال‌سازی نمایش در گالری، دسته‌بندی و توضیح کوتاه).
    - صفحهٔ عمومی `/showcase` (`src/app/showcase/page.tsx`) و کامپوننت تعاملی `ShowcaseGallery.tsx` با جست‌وجو، فیلتر دسته‌بندی/وب‌سایت/اپ اندروید، مودال پیش‌نمایش زنده (دسکتاپ/موبایل با بستن با `Escape`)، دکمهٔ «شبیه این بساز» و حفظ جریان ورود کاربران مهمان (`/?remix=...#login`).
    - حلقهٔ رشد ارگانیک (PLG): نشان ظریف «ساخته‌شده با Idea2App AI · شبیه این بساز» در سایت‌های منتشرشده (`src/lib/managed-hosting.ts`)، کنترل opt-in با دسته‌بندی و توضیح کوتاه در `InstantPublishCard.tsx` و لینک‌های مستقیم در `PublicHeader.tsx`، `HeaderNavigation.tsx`، `NavDrawer.tsx` و صفحهٔ اصلی `src/app/page.tsx`.
    - تست‌های کامل واحد، حریم خصوصی، سهمیه‌بندی، پیش‌نمایش CSP و ریمیکس روی PGlite (`tests/showcase-and-remix.test.ts` — ۲ تست جامع، کل مجموعه ۳۵۴/۳۵۴ پاس + `build:selfhost` موفق).

---

## فاز ۴: تجربهٔ استودیوی ساخت به سبک Google AI Studio (Build Mode)

- [x] **P4-1 — استودیوی دوپنلهٔ هم‌زمان + کامپوزر ایدهٔ هوشمند (Google AI Studio Split Build Workspace)**
  - **هدف**: کاهش اصطکاک نوشتن ایده و تبدیل صفحهٔ کد از کارت‌های عمودی پراکنده به محیط متمرکز دوپنله (مکالمه و چک‌پوینت‌ها در کنار پیش‌نمایش زنده).
  - **تحویل‌دادنی‌ها**:
    - ماژول مشترک `src/lib/studio-prompt.ts` شامل چیپ‌های قابلیت آماده (`CAPABILITY_CHIPS`)، موتور پیشنهاد شانسی ایده (`LUCKY_IDEAS` و `pickLuckyIdea`)، ترکیب بدون تکرار ایده + قابلیت‌ها (`composeIdeaWithCapabilities`) و سازندهٔ تایم‌لاین چک‌پوینت‌های استودیو (`buildStudioCheckpoints`).
    - ارتقای `IdeaStarter.tsx` و `NewProjectForm.tsx` با دکمهٔ «پیشنهاد شانسی ایده» (I'm Feeling Lucky) و چیپ‌های تقویت ایده (Supercharge Capability Chips) با پشتیبانی سه‌زبانه (`fa`/`ar`/`en`).
    - کامپوننت جدید `src/components/workspace/StudioBuilderRail.tsx` (پنل مکالمهٔ ساخت، حباب ایدهٔ اولیه، کارت‌های چک‌پوینت نسخه‌ها با دکمه‌های مستقیم `تغییرات` و `بازگشت`، نمایش هدف Click-to-Edit و کامپوزر چسبیده با `Ctrl/Cmd + Enter`).
    - بازطراحی `CodeSection.tsx` به ۴ تب منظم (`استودیوی زنده` با چیدمان دوپنله و دکمهٔ گسترش پیش‌نمایش، `کدها`، `تغییرات` و `انتشار و ابزارها`).
    - تست‌های کامل واحد (`tests/studio-experience.test.ts` — ۴ تست جدید، کل مجموعه ۴۵۰/۴۵۰ پاس).

- [x] **P4-2 — ساخت سریع ۱-کلیکی (Fast-Track Prompt-to-Live) و تایپ صوتی ایده**
  - **هدف**: حذف کلیک‌های میانی برای کاربرانی که می‌خواهند مستقیم از ایده به پیش‌نمایش زنده برسند + امکان گفتن ایده با میکروفن (Web Speech API).
  - **تحویل‌دادنی‌ها**:
    - ماشین حالت قطعی و بدون هم‌پوشانی `src/lib/fast-track.ts` (`nextFastTrackAction`) + کلید نشست و پارامتر `?fastTrack=1`.
    - انتخابگر «ساخت سریع (مستقیم تا پیش‌نمایش زنده)» در کنار حالت «گام‌به‌گام» در `NewProjectForm.tsx` و اجرای پیوستهٔ خودکار «تحلیل ایده ← تأیید نقشه ← ساخت کد ← هدایت مستقیم به استودیوی زنده» همراه با بنر زنده و دکمهٔ «توقف حالت سریع» در `ProjectWorkspace.tsx` (به‌علاوهٔ دکمهٔ شروع Fast-Track برای پروژه‌های موجود بدون کد).
    - ماژول `src/lib/voice-input.ts` و کامپوننت `src/components/ui/VoiceInputButton.tsx` (با آیکون `mic` و پشتیبانی سه‌زبانه `fa-IR`/`ar-SA`/`en-US` و progressive enhancement امن بدون خطای hydration) در `IdeaStarter.tsx`، `NewProjectForm.tsx` و `StudioBuilderRail.tsx`.
    - تست‌های کامل واحد (`tests/fast-track-and-voice.test.ts` — ۳ تست جدید، کل مجموعه ۴۵۳/۴۵۳ پاس).

- [x] **P4-3 — ویرایش مستقیم فایل در مرورگر + کنسول خطاهای پیش‌نمایش زنده (Live Code Editor & Preview Console)**
  - **هدف**: امکان ویرایش دستی کد در تب `کدها` با بازکامپایل آنی پیش‌نمایش زنده + پنل کنسول خطا/لاگ در پایین پیش‌نمایش زنده با دکمهٔ ۱-کلیکی «ارسال به هوش مصنوعی برای اصلاح».
  - **تحویل‌دادنی‌ها**:
    - سرویس `saveManualProjectFileEdit` در `src/lib/projects.ts` و مسیر API احراز هویت‌شده `PATCH /api/projects/[id]/files` (`src/app/api/projects/[id]/files/route.ts`) با جلوگیری از path traversal، بررسی مالکیت و قفل نبودن workflow فعال، و ثبت نسخهٔ جدید در `generation_jobs` (۰ توکن) که بلافاصله پیش‌نمایش زنده و تاریخچهٔ Diff را به‌روزرسانی می‌کند.
    - ویرایشگر کد درون‌مرورگری در تب `کدها` در `CodeSection.tsx` همراه با میانبر `Ctrl/Cmd + S`، نشانگر تغییرات ذخیره‌نشده و ذخیرهٔ رایگان ۱-کلیکی.
    - پل کنسول زندهٔ محدودشده (`idea2app-preview-console` برای `console.error`/`warn`/`log` با حفظ CSP سخت‌گیرانه) در `src/lib/preview/bundle.ts` و کشوی کنسول تاشو در `InteractiveProductPreview.tsx` با شمارندهٔ خطا، پاک‌سازی و دکمهٔ ۱-کلیکی «اصلاح خطاها با هوش مصنوعی».
    - تست‌های کامل PGlite و پیش‌نمایش زنده (`tests/manual-edit-and-console.test.ts` — ۳ تست جدید، کل مجموعه ۴۵۶/۴۵۶ پاس).

- [x] **P4-4 — حاشیه‌نویسی بصری روی پیش‌نمایش (Visual Annotate & Multi-Pin Feedback)**
  - **هدف**: الهام از حالت Annotate در Google AI Studio: امکان ثبت چند یادداشت/نقطهٔ بصری روی پیش‌نمایش زنده و ارسال یک‌جا به دستیار ساخت برای اعمال هماهنگ تغییرات.
  - **تحویل‌دادنی‌ها**:
    - ماژول مشترک `src/lib/visual-annotations.ts` برای مدیریت لیست نشانه‌ها (تا سقف ۸ بخش بدون تکرار)، ثبت یادداشت اختصاصی هر بخش و ساخت دستور شماره‌گذاری‌شدهٔ هماهنگ (`composeMultiPinEditInstruction`) با پشتیبانی سه‌زبانه (`fa`/`ar`/`en`).
    - ارتقای `InteractiveProductPreview.tsx` به حالت «نشانه‌گذاری بصری (Annotate)» با شمارندهٔ نشانه‌ها، نوار نشانه‌های شماره‌گذاری‌شده در بالای پیش‌نمایش، دکمهٔ «افزودن بخش دیگر» و «پاک کردن همه».
    - ویرایشگر یادداشت‌های هر نشانه در `StudioBuilderRail.tsx` و ارسال یک‌جا به موتور ویرایش در `CodeSection.tsx`.
    - تست‌های کامل واحد (`tests/visual-annotations.test.ts` — ۳ تست جدید، کل مجموعه ۴۵۹/۴۵۹ پاس).

---

## فاز ۵: پرداخت بر اساس مصرف به سبک Google AI Studio (Pay-as-you-go)

> **هدف فاز**: گذار از مدل صرفاً اشتراکی (سهمیهٔ توکن ۵ ساعته/هفتگی) به مدل «پرداخت به اندازهٔ مصرف»: کیف پول ریالی، قیمت شفاف برای هر مدل، کسر اتمیک هزینهٔ هر تماس، سهمیهٔ رایگان و سقف هزینه، و داشبورد مصرف. زیرساخت موجود (`usage_records.estimated_cost_toman`، `reserve_ai_money` و snapshot تعرفهٔ آروان) پایهٔ این فاز است.

- [x] **P5-1 — رفع نشت توکن خریداری‌شده + دفتر اعتبار توکن در PostgreSQL**
  - **مشکل**: تأیید خرید بستهٔ توکن مقدار را به `bonusTokens` اضافه می‌کرد و `effectiveTokenLimits` همان را به سقف **هر** بازهٔ ۵ ساعته و هفتگی می‌افزود؛ یعنی خرید یک‌بارهٔ ۱ میلیون توکن، سقف را برای همیشه بالا می‌برد.
  - **تحویل‌دادنی‌ها**:
    - migration `0021_token_credit_wallet`: جدول append-only `token_credit_ledger` (کلید یکتای `reference` برای idempotency) و ستون `credit_funded` روی `usage_reservations`/`usage_records`.
    - بازنویسی `reserve_ai_usage`: وقتی سقف بازهٔ طرح پر است، تماس فقط در صورتی پذیرفته می‌شود که موجودی کل رزرو را پوشش دهد و کسر آن در همان تراکنش (با قفل ردیف کاربر) ثبت می‌شود. مصرف تأمین‌شده از اعتبار در سقف بازه‌ها شمرده نمی‌شود.
    - `settleUsage` اختلاف رزرو و مصرف واقعی را به دفتر برمی‌گرداند و `releaseUsage` کل کسر را بازپرداخت می‌کند (هر دو idempotent).
    - تأیید سفارش رمزارزی (`crypto:<orderId>`) و اکشن جدید مدیر `grant_credit_tokens` (با `requestId`) فقط در دفتر ثبت می‌شوند. `bonusTokens` قدیمی یک‌بار به اعتبار مصرفی تبدیل می‌شود (`legacy_bonus:<userId>`).
    - نمایش موجودی توکن در `UsageMeter` و پنل کاربران مدیر.
    - تست‌ها: `tests/token-credits.test.ts` (۹ تست) و به‌روزرسانی `tests/workflow-db.test.ts`.
- [x] **P5-2a — راه‌اندازی پرداخت منطقه‌ای (ایران: درگاه بانکی + رمزارز؛ خارج از ایران: رمزارز) و انتقال سفارش‌های رمزارزی به PostgreSQL**
  - migration `0022_payments_topup_crypto`: یکپارچه‌سازی خرید طرح و بستهٔ توکن (زرین‌پال و رمزارز) در جدول `payments` و تابع اتمیک `complete_payment` (اعتباردهی دقیقاً یک‌باره به `token_credit_ledger` یا `subscriptions`).
  - انتخابگر منطقه (`داخل ایران` / `خارج از ایران`) با کوکی `billing_region`: کاربران داخل ایران به درگاه شتاب (زرین‌پال) و رمزارز دسترسی دارند؛ کاربران خارج از ایران فعلاً فقط پرداخت رمزارزی می‌بینند.
  - حذف آدرس‌های نمونهٔ جعلی کیف‌پول + اعتبارسنجی آدرس‌های واقعی و پشتیبانی از تنظیم کیف‌پول‌ها از طریق متغیرهای محیطی (`CRYPTO_USDT_TRC20_ADDRESS`، `CRYPTO_TON_ADDRESS`، `CRYPTO_BTC_ADDRESS`).
  - تست‌های کامل واحد و PGlite (`tests/payments-region-crypto.test.ts` — ۵ تست جدید).
- [x] **P5-2b — کیف پول ریالی (`wallet_ledger`) و شارژ موجودی پولی**
  - migration `0023_toman_wallet_ledger`: جدول append-only `wallet_ledger` با کلید یکتای `reference` (idempotent)، پشتیبانی از `payments.kind = 'wallet'` و ارتقای تابع اتمیک `complete_payment` برای واریز مستقیم موجودی تومانی.
  - سرویس `src/lib/billing/wallet.ts` (`walletBalanceToman`، `walletBalancesToman`، `listWalletLedger`، `grantWalletToman`، `validateWalletTopupAmount`).
  - اتصال شارژ کیف پول به درگاه زرین‌پال (`POST /api/billing/checkout`) و پرداخت رمزارزی (`POST /api/billing/topup`) + تب «شارژ کیف پول» در `TopUpAndCryptoPanel.tsx` و کارت موجودی و ریز تراکنش‌ها در `AccountDashboard.tsx`.
  - تست‌های کامل PGlite (`tests/wallet-ledger.test.ts` — ۳ تست جدید).
- [x] **P5-3 — جدول قیمت عمومی هر مدل، کسر ریالی از کیف پول و انتخاب واحد قیمت (تومان / تتر)**
  - ماژول `src/lib/billing/currency.ts` و کامپوننت `CurrencyToggle.tsx` برای انتخاب واحد نمایش قیمت‌ها (**تومان IRT** یا **تتر USDT**) در تنظیمات کاربر (`/settings`)، `/pricing` و `/account` با کوکی `billing_currency`.
  - کاتالوگ عمومی قیمت هر مدل (`src/lib/billing/model-pricing.ts`) از روی تعرفه‌های تأییدشدهٔ آروان + حاشیهٔ سود قابل تنظیم (`PAYG_MARGIN_PERCENT`) و جدول شفاف قیمت هر ۱ میلیون توکن روی `/pricing`.
  - migration `0024_wallet_payg_deduction`: کسر اتمیک (hold) از `wallet_ledger` در `reserve_ai_money` هنگام اتمام سهمیهٔ طرح، بازگردانی مابه‌التفاوت در `settleUsage` و بازپرداخت کامل در `releaseUsage` (`budgets.ts` + `ai/index.ts`).
  - تست‌های کامل واحد و PGlite (`tests/payg-wallet-pricing.test.ts` — ۳ تست جامع).
- [x] **P5-4 — سهمیهٔ رایگان و محدودیت نرخ به سبک AI Studio**
  - ماژول `src/lib/billing/free-tier.ts` با محدودیت دقیقه‌ای (`FREE_TIER_RPM`، پیش‌فرض ۵) و روزانه (`FREE_TIER_RPD`، پیش‌فرض ۲۵) روی مدل‌های اقتصادی برای کاربران طرح رایگان (بدون محدودیت برای کاربران دارای موجودی کیف پول، طرح پولی، توسعه‌دهنده و BYOK) با پیام‌های راهنمای روشن `429`.
  - اتصال به مسیر فراخوانی `src/lib/ai/index.ts` و نمایش شفاف سهمیهٔ رایگان RPM/RPD در `UsageMeter.tsx` و `/pricing`.
  - تست‌های کامل PGlite (`tests/free-tier-limits.test.ts` — ۳ تست جامع).
- [x] **P5-5 — سقف هزینه و هشدار (Monthly Spend Cap & 50/80/100% Alerts)**
  - migration `0025_spend_caps`: ستون‌های `monthly_spend_cap_toman` روی `users` و `projects` با قید حداقل ۱۰ هزار تومان.
  - سرویس `src/lib/billing/spend-cap.ts` (`evaluateSpendCap`، `userMonthlySpendStatus`، `projectMonthlySpendStatus`، `enforceUserAndProjectSpendCaps`، `updateUserMonthlySpendCap`) و مسیر `GET/PUT /api/account/spend-cap`.
  - اتصال توقف ایمن در ۱۰۰٪ به `src/lib/ai/index.ts` + کارت تعاملی `SpendCapCard.tsx` با نوار پیشرفت، هشدارهای ۵۰/۸۰/۱۰۰٪ و سازگار با واحد نمایش انتخابی کاربر (تومان/تتر) در `/settings`.
  - تست‌های کامل PGlite (`tests/spend-caps.test.ts` — ۲ تست جامع).
- [x] **P5-6 — داشبورد مصرف و هزینه (Usage & Spend Dashboard + CSV Export)**
  - سرویس `src/lib/billing/usage-dashboard.ts` (`loadUserUsageDashboard` و `formatUserUsageCsv` با خنثی‌سازی formula injection و UTF-8 BOM برای اکسل فارسی) و مسیر `GET /api/account/usage?days=7|14|30&format=csv`.
  - کامپوننت تعاملی `UserUsageDashboard.tsx` در `/account` با نمودار هزینهٔ روزانه، تفکیک هزینه به تفکیک مدل و پروژه، فید آخرین تماس‌ها (با برچسب کیف پول / سهمیه طرح)، دانلود ۱-کلیکی CSV و نمایش هماهنگ با واحد قیمت انتخابی کاربر (تومان / تتر USDT).
  - تست‌های کامل PGlite (`tests/usage-dashboard.test.ts` — ۳ تست جامع).

---

## دفترچه ثبت پیشرفت (Changelog)

| شناسه | تاریخ (UTC) | وضعیت | کامیت | خلاصهٔ تست و تأیید |
| :--- | :--- | :--- | :--- | :--- |
| `P0-1` | 2026-12-03 | ✅ تکمیل | `06ca0b3` | `typecheck` (۰ خطا) · `npm test` (۳۰۳/۳۰۳) · `build:selfhost` موفق |
| `P0-2` | 2026-12-03 | ✅ تکمیل | `14bae0b` | `next@16.5.0` · `npm audit --omit=dev` (۰ آسیب‌پذیری) · `build:selfhost` موفق |
| `P1-1` | 2026-12-03 | ✅ تکمیل | `6125bf8` | `typecheck` (۰ خطا) · `npm test` (۳۰۷/۳۰۷) · `next build` موفق |
| `P1-2` | 2026-12-03 | ✅ تکمیل | `9fc7944` | `typecheck` (۰ خطا) · `npm test` (۳۱۱/۳۱۱) · `next build` موفق |
| `P1-3` | 2026-12-03 | ✅ تکمیل | `d5de7dc` | `typecheck` (۰ خطا) · `npm test` (۳۱۵/۳۱۵) · `next build` موفق |
| `P1-4` | 2026-12-04 | ✅ تکمیل | `6160a92` | `typecheck` (۰ خطا) · `npm test` (۳۱۹/۳۱۹) · `next build` موفق |
| `P2-1` | 2026-12-04 | ✅ تکمیل | `8c7a92e` | `typecheck` (۰ خطا) · `npm test` (۳۲۶/۳۲۶) · `next build` موفق |
| `P2-2` | 2026-12-04 | ✅ تکمیل | `2ddb6bf` | `typecheck` (۰ خطا) · `npm test` (۳۳۳/۳۳۳) · `next build` موفق |
| `P2-3` | 2026-12-04 | ✅ تکمیل | `7e08245` | `typecheck` (۰ خطا) · `npm test` (۳۳۸/۳۳۸) · `next build` موفق |
| `P2-4` | 2026-12-05 | ✅ تکمیل | `e806c6c` | `typecheck` (۰ خطا) · `npm test` (۳۴۲/۳۴۲) · `next build` موفق |
| `P3-1` | 2026-12-05 | ✅ تکمیل | `860f5cf` | `typecheck` (۰ خطا) · `npm test` (۳۴۴/۳۴۴) · `next build` + `selfhost` موفق |
| `P3-2` | 2026-12-05 | ✅ تکمیل | `e4f7804` | `typecheck` (۰ خطا) · `npm test` (۳۴۹/۳۴۹) · `next build` + `selfhost` موفق |
| `P3-3` | 2026-12-05 | ✅ تکمیل | `6a393cb` | `typecheck` (۰ خطا) · `npm test` (۳۵۲/۳۵۲) · `next build` + `selfhost` موفق |
| `P3-4` | 2026-12-06 | ✅ تکمیل | `ace440c` | `typecheck` (۰ خطا) · `npm test` (۳۵۴/۳۵۴) · `next build` + `selfhost` موفق |
| `E2E-Audit` | 2026-12-06 | ✅ تأیید | `fix(standalone)` | راستی‌آزمایی سرتاسری ۱۷/۱۷ سناریو روی سرور تولیدی Standalone + PostgreSQL 16 + رفع باگ tracing فایل‌های `react`/`react-dom`/`scheduler`/`tailwindcss` در `next.config.ts` و `assemble-standalone.mjs` |
| `P4-1` | 2026-12-15 | ✅ تکمیل | `working-tree` | `typecheck` (۰ خطا) · `npm test` (۴۵۰/۴۵۰ پاس) · `build:selfhost` تأییدشده |
| `P4-2` | 2026-12-15 | ✅ تکمیل | `working-tree` | `typecheck` (۰ خطا) · `npm test` (۴۵۳/۴۵۳ پاس) · `build:selfhost` تأییدشده |
| `P4-3` | 2026-12-15 | ✅ تکمیل | `working-tree` | `typecheck` (۰ خطا) · `npm test` (۴۵۶/۴۵۶ پاس) · `build:selfhost` تأییدشده |
| `P4-4` | 2026-12-15 | ✅ تکمیل | `working-tree` | `typecheck` (۰ خطا) · `npm test` (۴۵۹/۴۵۹ پاس) · `build:selfhost` تأییدشده |
| `P5-1` | 2026-12-15 | ✅ تکمیل | `5cd1f5b` | `typecheck` (۰ خطا) · `npm test` (۴۸۰/۴۸۰ پاس، ۱۱ رد شده) · `build:selfhost` موفق |
| `P5-2a` | 2026-12-15 | ✅ تکمیل | `8a017c1` | `typecheck` (۰ خطا) · `npm test` (۴۸۵/۴۸۵ پاس) · `build:selfhost` تأییدشده |
| `P5-2b` | 2026-12-15 | ✅ تکمیل | `4ffa503` | `typecheck` (۰ خطا) · `npm test` (۴۸۸/۴۸۸ پاس) · `build:selfhost` تأییدشده |
| `P5-3` | 2026-12-15 | ✅ تکمیل | `3c7d385` | `typecheck` (۰ خطا) · `npm test` (۴۹۱/۴۹۱ پاس) · `build:selfhost` تأییدشده |
| `P5-4` | 2026-12-15 | ✅ تکمیل | `8936fe9` | `typecheck` (۰ خطا) · `npm test` (۴۹۴/۴۹۴ پاس) · `build:selfhost` تأییدشده |
| `P5-5` | 2026-12-15 | ✅ تکمیل | `b6b96a8` | `typecheck` (۰ خطا) · `npm test` (۴۹۶/۴۹۶ پاس) · `build:selfhost` تأییدشده |
| `P5-6` | 2026-12-15 | ✅ تکمیل | `working-tree` | `typecheck` (۰ خطا) · `npm test` (۴۹۹/۴۹۹ پاس) · `build:selfhost` تأییدشده |

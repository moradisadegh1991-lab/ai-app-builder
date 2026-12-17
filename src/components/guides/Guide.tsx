"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import { GUIDES, type GuideId } from "./data";
import { MockScreen } from "./MockScreen";
import { Icon } from "../ui/Icon";

interface LocalizedStepCopy {
  title: string;
  body: string;
  tip?: string;
}

interface LocalizedGuideCopy {
  title: string;
  summary: string;
  steps: LocalizedStepCopy[];
}

const VPS_ONLINE_STEP: Record<Exclude<AppLanguage, "fa">, LocalizedStepCopy> = {
  ar: {
    title: "انتظر حتى تصبح الحالة «نشط»",
    body: "يستغرق التثبيت من ٥ إلى ١٥ دقيقة وتتحدث صفحة المشروع تلقائياً. عندما تصبح الحالة «نشط» سيظهر رابط HTTPS لموقعك أو واجهة API. بعد ذلك، يُنشر كل Commit جديد تلقائياً خلال دقيقتين.",
  },
  en: {
    title: "Wait until status becomes Active",
    body: "Installation takes 5 to 15 minutes and your project page updates automatically. Once Active, your live HTTPS URL appears. Every new GitHub commit will auto-deploy in about 2 minutes.",
  },
};

const GUIDE_I18N: Record<GuideId, Record<Exclude<AppLanguage, "fa">, LocalizedGuideCopy>> = {
  "studio-build": {
    ar: {
      title: "بناء المنتج في الاستوديو الذكي",
      summary: "تحويل فكرتك إلى موقع ويب أو تطبيق أندرويد مع مراجعة المتطلبات والمعاينة الحية.",
      steps: [
        { title: "اكتب الفكرة أو اختر قالباً", body: "حدد نوع المنتج واكتب وصفاً مختصراً للمزايا المطلوبة." },
        { title: "مراجعة المتطلبات واعتمادها", body: "يُعدّ مهندس النظام الخطة المعمارية؛ اعتمدها لبدء كتابة الكود." },
        { title: "المعاينة الحية والتعديل", body: "عاين منتجك مباشرةً وعدّل التفاصيل عبر المحرر الذكي." },
      ],
    },
    en: {
      title: "Building Products in Smart Studio",
      summary: "Turn an idea into a website, web app, or Android app with staged spec approval and live preview.",
      steps: [
        { title: "Define your idea or pick a template", body: "Select Website, Web App, or Android App and describe your core features." },
        { title: "Review & approve specifications", body: "Inspect the proposed architecture and data model, then approve to start generation." },
        { title: "Live preview & AI editing", body: "Test your generated product live and refine any section interactively." },
      ],
    },
  },
  "delivery-hosting": {
    ar: {
      title: "تصدير ZIP والاستضافة على نطاق فرعي",
      summary: "بعد تسوية المشروع، نزّل الشيفرة الكاملة كحزمة ZIP أو فعّل استضافة النطاق الفرعي.",
      steps: [
        { title: "التحقق من تسوية المشروع", body: "بعد التسوية المالية تُفتح خيارات التصدير والاستضافة." },
        { title: "تنزيل حزمة ZIP الكاملة", body: "احصل على كامل الملفات البرمجية القابلة للتشغيل بدون أي تقييد." },
        { title: "النشر على النطاق الفرعي والربط بنطاق مخصص", body: "اختر مدة الاستضافة (شهر إلى سنة) وانشر فوراً على نطاق فرعي مُدار." },
      ],
    },
    en: {
      title: "ZIP Export & Subdomain Hosting",
      summary: "After project settlement, download the complete runnable ZIP archive or publish on a managed subdomain.",
      steps: [
        { title: "Check project settlement", body: "Settlement status appears inside Deploy & Delivery and unlocks full delivery options." },
        { title: "Download full runnable ZIP", body: "Export the entire codebase cleanly as a standalone ZIP archive." },
        { title: "Publish to managed subdomain & custom DNS", body: "Pick a hosting cycle (monthly to annual) to go live and attach custom domains." },
      ],
    },
  },
  "android-apk": {
    ar: {
      title: "بناء تطبيق أندرويد (APK) والربط بالخادم",
      summary: "يُستخدم GitHub حصرياً لبناء ملفات APK وتُربط التطبيقات المتصلة بالإنترنت بعنوان API تلقائياً.",
      steps: [
        { title: "ربط حساب GitHub", body: "اربط GitHub في الإعدادات لبناء تطبيقات أندرويد فقط (المواقع لا تحتاج GitHub)." },
        { title: "ربط API_URL التلقائي", body: "للتطبيقات التي تحتاج خادماً، يتم تفعيل النطاق الفرعي وربط عنوانه تلقائياً في البناء." },
        { title: "تجميع وتنزيل APK", body: "شغّل البناء السحابي واحصل على رابط تنزيل ملف APK مباشرة." },
      ],
    },
    en: {
      title: "Android APK Build & Auto API Wiring",
      summary: "GitHub is used strictly for Android APK builds; online apps automatically wire API_URL to their platform subdomain.",
      steps: [
        { title: "Connect GitHub (Android APK only)", body: "Authorize GitHub in Settings when building Android apps; websites do not need GitHub." },
        { title: "Automatic backend API wiring", body: "Online Android apps auto-provision their backend subdomain and set API_URL during builds." },
        { title: "Compile & download APK", body: "Start the build pipeline and download your signed APK package." },
      ],
    },
  },
  "wallet-billing": {
    ar: {
      title: "المحفظة، عملة العرض والدفع",
      summary: "اختيار اللغة والمظهر وعملة العرض (تومان أو USDT) في الإعدادات وشحن المحفظة.",
      steps: [
        { title: "تفضيلات اللغة والمظهر والعملة", body: "من «الإعدادات ← التفضيلات» اضبط اللغة والمظهر وعملة الأسعار." },
        { title: "الشحن والدفع الإلكتروني", body: "ادفع عبر البوابة البنكية أو شبكات العملات الرقمية لتفعيل الباقات أو الرصيد." },
      ],
    },
    en: {
      title: "Wallet, Display Currency & Billing",
      summary: "Set language, theme, and Toman/USDT display currency in Settings, and top up via bank gateway or crypto.",
      steps: [
        { title: "Configure preferences in Settings", body: "Choose language, theme, and Toman or USDT pricing display in Settings." },
        { title: "Bank gateway or crypto checkout", body: "Activate plans or wallet funds via bank checkout or supported crypto networks." },
      ],
    },
  },
  "smart-support": {
    ar: {
      title: "الدعم الذكي ومتابعة التذاكر",
      summary: "استخدم المساعد الذكي الفوري أسفل الشاشة أو أرسل تذكرة دعم رسمية.",
      steps: [
        { title: "اسأل المساعد الذكي", body: "افتح نافذة الدعم لطرح الأسئلة والحصول على إرشادات مرتبطة بصفحتك الحالية." },
        { title: "تصعيد المحادثة إلى تذكرة", body: "أنشئ تذكرة رسمية بنقرة واحدة وتابع رد الدعم الفني من حسابك." },
      ],
    },
    en: {
      title: "Smart Support & Tickets",
      summary: "Use the context-aware Smart Support drawer for instant guidance or official ticket tracking.",
      steps: [
        { title: "Ask the AI assistant", body: "Open Smart Support from any page for context-aware answers and quick links." },
        { title: "Escalate to support ticket", body: "Convert your inquiry into a tracked ticket and view replies in Support Tickets or Account." },
      ],
    },
  },
  login: {
    ar: {
      title: "التسجيل والدخول (Google أو GitHub أو رمز البريد)",
      summary: "بدون كلمة مرور: ادخل بحساب Google أو GitHub، أو عبر رمز من ٦ أرقام يُرسل إلى بريدك الإلكتروني.",
      steps: [
        {
          title: "اختر طريقة تسجيل الدخول",
          body: "انقر «المتابعة عبر Google» أو «المتابعة عبر GitHub» للدخول بنقرة واحدة وإنشاء حسابك تلقائياً. إذا كنت قد سجّلت سابقاً بنفس البريد فسيتم دمج الحسابين. أو تابع الخطوات التالية للدخول برمز البريد.",
          tip: "تسجيل الدخول عبر GitHub يقرأ هويتك فقط؛ صلاحية الوصول للمستودعات تُطلب لاحقاً بشكل منفصل عند ربط GitHub.",
        },
        {
          title: "أو أدخل بريدك الإلكتروني",
          body: "اكتب بريدك الإلكتروني واضغط «إرسال الرمز». إذا لم يكن لديك حساب بعد، سيتم إنشاؤه تلقائياً.",
        },
        {
          title: "انسخ الرمز من بريدك",
          body: "ستصلك رسالة بعنوان «رمز دخول Idea2App AI». إذا لم تجدها في الوارد، تحقّق من مجلد الرسائل غير المرغوب فيها (Spam). الرمز صالح لمدة ١٠ دقائق.",
        },
        {
          title: "أدخل الرمز وابدأ",
          body: "أدخل الرمز المكوّن من ٦ أرقام واضغط «تسجيل الدخول». تُفعَّل الباقة المجانية على حسابك تلقائياً.",
        },
      ],
    },
    en: {
      title: "Sign Up & Sign In (Google, GitHub, or Email Code)",
      summary: "Passwordless sign-in with Google, GitHub, or a 6-digit verification code sent to your email.",
      steps: [
        {
          title: "Choose your sign-in method",
          body: "Click “Continue with Google” or “Continue with GitHub” for 1-click sign-in and automatic account creation. Matching emails are linked automatically. Or follow the next steps to sign in with an email code.",
          tip: "GitHub sign-in only reads your identity. Repository access is requested separately later when you connect GitHub in Settings.",
        },
        {
          title: "Or enter your email address",
          body: "Enter your email address and click “Send code”. If you don't have an account yet, one is created automatically.",
        },
        {
          title: "Check your inbox for the code",
          body: "Look for an email with your Idea2App AI sign-in code. Check your Spam folder if you don't see it within a minute. Codes expire after 10 minutes.",
        },
        {
          title: "Enter the 6-digit code",
          body: "Type the 6-digit code and click “Sign in”. The Free plan is activated automatically on your account.",
        },
      ],
    },
  },

  github: {
    ar: {
      title: "ربط حساب GitHub",
      summary: "تُحفظ شيفرة تطبيقك في مستودع خاص داخل حساب GitHub الخاص بك وتُبنى هناك مباشرة.",
      steps: [
        {
          title: "أنشئ حساب GitHub إن لم يكن لديك واحد",
          body: "اذهب إلى github.com واضغط Sign up. يكفي بريدك الإلكتروني وكلمة مرور واسم مستخدم، والخطة المجانية من GitHub كافية تماماً.",
        },
        {
          title: "اضغط «ربط GitHub» داخل Idea2App",
          body: "افتح «الاتصالات والمفاتيح» من القائمة العلوية واضغط زر «ربط GitHub».",
        },
        {
          title: "وافق على الصلاحية في GitHub",
          body: "سيسألك GitHub السماح لـ Idea2App بإنشاء مستودعات وتشغيل Workflows. اضغط Authorize. كلمة مرورك في GitHub لا تُشارك أبداً مع Idea2App.",
        },
        {
          title: "تم الربط بنجاح",
          body: "ستعود تلقائياً إلى Idea2App ويظهر اسم مستخدم GitHub الخاص بك مع شارة «متصل».",
        },
      ],
    },
    en: {
      title: "Connect Your GitHub Account",
      summary: "Your app's source code is stored in a private repository in your own GitHub account and built there.",
      steps: [
        {
          title: "Create a free GitHub account if needed",
          body: "Visit github.com and click Sign up. You only need an email, password, and username — GitHub's free tier is all you need.",
        },
        {
          title: "Click “Connect GitHub” in Idea2App",
          body: "Open “Connections & API Keys” from the top menu and click the “Connect GitHub” button.",
        },
        {
          title: "Authorize access on GitHub",
          body: "GitHub asks whether Idea2App may create repositories and run Workflows. Click Authorize. Your GitHub password is never shared with Idea2App.",
        },
        {
          title: "Connection confirmed",
          body: "You'll return to Idea2App and see your GitHub username with a “Connected” badge.",
        },
      ],
    },
  },

  "install-apk": {
    ar: {
      title: "تثبيت ملف APK على هاتف أندرويد",
      summary: "يُثبّت ملف APK التجريبي مباشرة على هاتفك دون الحاجة لمتجر Google Play.",
      steps: [
        {
          title: "حمّل ملف APK",
          body: "عند نجاح البناء، اضغط «تحميل ملف APK» في صفحة المشروع. يُفضَّل فتح الصفحة من متصفح هاتفك مباشرة.",
        },
        {
          title: "افتح الملف الذي تم تحميله",
          body: "بعد اكتمال التنزيل، المس إشعار «اكتمل التنزيل» أو افتح تطبيق الملفات (Files) وتوجّه إلى مجلد Download ثم اضغط على ملف .apk.",
        },
        {
          title: "اسمح بتثبيت التطبيقات غير المعروفة",
          body: "في المرة الأولى سيسألك أندرويد السماح. اضغط «الإعدادات» وفعّل «السماح من هذا المصدر» للمتصفح أو تطبيق الملفات، ثم عُد.",
          tip: "هذا الملف موقّع بمفتاح تجريبي (Debug). للنشر على Google Play يلزم بناء نسخة موقّعة بمفتاح إصدار.",
        },
        {
          title: "التثبيت والتشغيل",
          body: "اضغط «تثبيت». إذا ظهر تنبيه من Play Protect اختر «مزيد من التفاصيل ← التثبيت على أي حال»، ثم اضغط «فتح».",
        },
      ],
    },
    en: {
      title: "Install an APK on Android",
      summary: "Debug APKs install directly on any Android phone — no Google Play Store required.",
      steps: [
        {
          title: "Download the APK file",
          body: "Once the build succeeds, click “Download APK” in your project page. Doing this directly from your phone's browser is the fastest way.",
        },
        {
          title: "Open the downloaded file",
          body: "Tap the “Download complete” notification, or open your Files app, go to Downloads, and tap the .apk file.",
        },
        {
          title: "Allow installing unknown apps",
          body: "Android asks once per source. Tap “Settings”, toggle on “Allow from this source” for Chrome or Files, then go back.",
          tip: "This APK is signed with a debug key. Publishing to Google Play requires a release-signed build.",
        },
        {
          title: "Install and launch",
          body: "Tap “Install”. If Google Play Protect shows a prompt, tap “More details → Install anyway”, then tap “Open”.",
        },
      ],
    },
  },

  "own-vps": {
    ar: {
      title: "النشر على خادمك الخاص VPS (عبر الوكيل)",
      summary: "نفّذ أمراً واحداً على خادمك، وسيتولى الوكيل سحب الكود من GitHub وبناءه وتشغيله عبر HTTPS تلقائياً مع كل Commit.",
      steps: [
        {
          title: "تجهيز خادم مناسب",
          body: "خادم Ubuntu 24.04 (أو 22.04 أو Debian 12) بصلاحية root، وذاكرة ١ جيجابايت على الأقل (٢ جيجابايت أفضل) ومساحة ١٠ جيجابايت. تأكد من فتح المنافذ 22 و80 و443 في الجدار الناري.",
          tip: "لا تحتاج لنطاق مسبقاً: يُنشأ تلقائياً رابط HTTPS مجاني بصيغة https://<IP>.sslip.io.",
        },
        {
          title: "انسخ أمر التثبيت",
          body: "في صفحة المشروع ضمن قسم «التشغيل على الخادم»، اضغط «إنشاء أمر التثبيت» وانسخ الأمر. يحتوي الأمر على رمز صالح لمرة واحدة لمدة ٢٤ ساعة.",
        },
        {
          title: "اتصل بالخادم عبر SSH",
          body: "افتح PowerShell على ويندوز أو Terminal على ماك أو Termux على الهاتف وسجّل الدخول بعنوان IP وكلمة المرور أو مفتاح SSH.",
        },
        {
          title: "الصق الأمر ونفّذه",
          body: "الصق الأمر واضغط Enter. سيقوم المثبّت بتجهيز Node وCaddy وPostgreSQL عند الحاجة، وسحب الكود من GitHub وبناء المشروع وتشغيله.",
          tip: "أوامر الإدارة اللاحقة على الخادم: sudo idea2app status | deploy | log | logs",
        },
        VPS_ONLINE_STEP.ar,
      ],
    },
    en: {
      title: "Deploy to Your Own VPS (with Agent)",
      summary: "Run a single command on your server. The agent pulls from GitHub, builds, serves over HTTPS, and auto-deploys every new commit.",
      steps: [
        {
          title: "Prepare a compatible server",
          body: "Use Ubuntu 24.04 (or 22.04 / Debian 12) with root access, at least 1 GB RAM (2 GB recommended), and 10 GB free disk. Ensure ports 22, 80, and 443 are open in your provider's firewall.",
          tip: "No domain required: a free HTTPS URL like https://<dashed-ip>.sslip.io is provisioned automatically.",
        },
        {
          title: "Copy the install command",
          body: "In your project's “Run on Server” section, click “Generate install command” and copy it. It includes a one-time token valid for 24 hours.",
        },
        {
          title: "Connect to your server via SSH",
          body: "Open PowerShell on Windows, Terminal on macOS, or Termux on Android and SSH in using your server IP and password or SSH key.",
        },
        {
          title: "Paste and run the command",
          body: "Paste the command and press Enter. The installer configures Node, Caddy, and PostgreSQL (if needed), sets up a read-only deploy key, pulls your repo, and builds.",
          tip: "Useful server commands later: sudo idea2app status | deploy | log | logs",
        },
        VPS_ONLINE_STEP.en,
      ],
    },
  },

  oracle: {
    ar: {
      title: "خادم VPS مجاني دائم على Oracle Cloud",
      summary: "أقوى VPS مجاني: خادم ARM حتى ٢ نواة و١٢ جيجابايت رام بدون تاريخ انتهاء. الصق سكربت التهيئة عند الإنشاء والباقي تلقائي.",
      steps: [
        {
          title: "إنشاء حساب Oracle Cloud",
          body: "اذهب إلى oracle.com/cloud/free واضغط Start for free. اختر منطقة Home Region قريبة منك (مثل Frankfurt أو Amsterdam) لأنها لا تتغير لاحقاً.",
          tip: "تطلب Oracle بطاقة بنكية دولية للتحقق من الهوية فقط دون خصم رسوم.",
        },
        {
          title: "إنشاء الخادم: Create instance",
          body: "من لوحة التحكم انتقل إلى Compute ← Instances واضغط Create instance.",
        },
        {
          title: "نظام التشغيل ومواصفات الخادم",
          body: "في قسم Image and shape اضغط Edit، واختر Canonical Ubuntu 24.04 ومن فئة Ampere اختر VM.Standard.A1.Flex (مجاني دائماً حتى ٢ OCPU و١٢ جيجابايت رام).",
          tip: "إذا ظهرت رسالة Out of capacity جرّب Availability Domain آخر أو ١ OCPU أو أعد المحاولة لاحقاً.",
        },
        {
          title: "احفظ مفتاح SSH",
          body: "في قسم Add SSH keys اترك خيار Generate a key pair مفعّلاً واضغط Save private key للرجوع اليدوي عند الحاجة.",
        },
        {
          title: "أضف سكربت Idea2App في Initialization script",
          body: "افتح Show advanced options ← تبويب Management ← Initialization script ← Paste cloud-init script والصق السكربت المنسوخ من Idea2App ثم اضغط Create.",
        },
        {
          title: "افتح المنفذين 80 و443",
          body: "بعد إنشاء الخادم، افتح Subnet ثم Security List الافتراضية وأضف قاعدتي Ingress: Source CIDR بقيمة 0.0.0.0/0 وبروتوكول TCP للمنفذ 80 ثم 443.",
        },
        VPS_ONLINE_STEP.ar,
      ],
    },
    en: {
      title: "Always-Free VPS on Oracle Cloud",
      summary: "Generous always-free ARM server (up to 2 OCPUs & 12 GB RAM). Paste Idea2App's cloud-init script during creation and everything sets up automatically.",
      steps: [
        {
          title: "Create an Oracle Cloud account",
          body: "Go to oracle.com/cloud/free and click Start for free. Pick a nearby Home Region (e.g., Frankfurt or Amsterdam) — it cannot be changed later.",
          tip: "Oracle requires an international payment card for identity verification only (no charges are made on Always Free resources).",
        },
        {
          title: "Create a VM: Create instance",
          body: "In the Oracle Console, navigate to Compute → Instances and click Create instance.",
        },
        {
          title: "Choose Ubuntu & Always-Free shape",
          body: "Under Image and shape, click Edit. Select Canonical Ubuntu 24.04 and choose Ampere VM.Standard.A1.Flex (up to 2 OCPU and 12 GB RAM Always Free).",
          tip: "If you see “Out of capacity”, try another Availability Domain, select 1 OCPU, or retry a few hours later.",
        },
        {
          title: "Save your SSH key",
          body: "In Add SSH keys, leave “Generate a key pair” selected and click Save private key for manual SSH access if ever needed.",
        },
        {
          title: "Paste Idea2App's cloud-init script",
          body: "Expand Show advanced options → Management → Initialization script → Paste cloud-init script, paste the script from Idea2App, and click Create.",
        },
        {
          title: "Open ports 80 and 443",
          body: "After creation, click your Subnet → default Security List and add two TCP Ingress Rules for 0.0.0.0/0 targeting Destination Port 80 and 443.",
        },
        VPS_ONLINE_STEP.en,
      ],
    },
  },

  gcp: {
    ar: {
      title: "خادم VPS مجاني على Google Cloud (e2-micro)",
      summary: "خادم e2-micro صغير (١ جيجابايت رام) في مناطق أمريكا مجاني دائماً ومناسب للمواقع وواجهات API الخفيفة.",
      steps: [
        {
          title: "إنشاء الحساب والمشروع",
          body: "انتقل إلى console.cloud.google.com وسجّل الدخول بحساب Google وفعّل Free Trial ثم أنشئ مشروعاً جديداً.",
          tip: "تطلب Google بطاقة دولية للتحقق. بعد انتهاء الفترة التجريبية يظل خادم e2-micro مجانياً ضمن الفئة المجانية.",
        },
        {
          title: "إنشاء الخادم (Create instance)",
          body: "من القائمة اختر Compute Engine ← VM instances ← Create instance. اختر المنطقة us-west1 أو us-central1 أو us-east1 ونوع الجهاز e2-micro.",
        },
        {
          title: "نظام التشغيل والقرص",
          body: "في Boot disk اضغط Change واختر Ubuntu 24.04 LTS ونوع القرص Standard persistent disk بحجم 30 GB (الحد المجاني).",
        },
        {
          title: "السماح بحركة HTTP وHTTPS",
          body: "في قسم Firewall حدّد خياري Allow HTTP traffic وAllow HTTPS traffic.",
        },
        {
          title: "ضع سكربت Idea2App في Startup script",
          body: "افتح Advanced options ← Management ← Automation ← Startup script والصق السكربت من Idea2App ثم اضغط Create.",
          tip: "يعمل Startup script عند كل تشغيل وهو آمن للتكرار، ويمكنك إزالته بعد اكتمال أول تثبيت ناجح.",
        },
        VPS_ONLINE_STEP.ar,
      ],
    },
    en: {
      title: "Free VPS on Google Cloud (e2-micro)",
      summary: "One e2-micro server (1 GB RAM) in eligible US regions is always free — great for lightweight websites and APIs.",
      steps: [
        {
          title: "Create account & project",
          body: "Open console.cloud.google.com, sign in with Google, activate Free Trial, and create a new project.",
          tip: "Google requires a card for verification. After the trial ends, an eligible e2-micro instance stays free.",
        },
        {
          title: "Create instance",
          body: "Go to Compute Engine → VM instances → Create instance. Pick region us-west1, us-central1, or us-east1 and Machine type e2-micro.",
        },
        {
          title: "OS & boot disk",
          body: "Under Boot disk, click Change and pick Ubuntu 24.04 LTS with a 30 GB Standard persistent disk (the free tier limit).",
        },
        {
          title: "Allow HTTP & HTTPS",
          body: "Under Firewall, check both “Allow HTTP traffic” and “Allow HTTPS traffic”.",
        },
        {
          title: "Add Idea2App's Startup script",
          body: "Expand Advanced options → Management → Automation → Startup script, paste the Idea2App script, and click Create.",
          tip: "Startup scripts run on every boot. The installer is idempotent, though you may clear it once initial setup succeeds.",
        },
        VPS_ONLINE_STEP.en,
      ],
    },
  },

  aws: {
    ar: {
      title: "خادم VPS على Amazon AWS (الرصيد المجاني)",
      summary: "تمنح حسابات AWS الجديدة رصيداً وخطة مجانية تشمل خوادم t3.micro وt4g.micro.",
      steps: [
        {
          title: "تشغيل الخادم (Launch instance)",
          body: "في لوحة تحكم AWS انتقل إلى EC2 ← Instances ← Launch instances.",
          tip: "تطلب AWS بطاقة دولية. تحقّق دائماً من وجود شارة Free tier eligible قبل الإنشاء.",
        },
        {
          title: "اختيار Ubuntu ونوع الخادم",
          body: "اختر Ubuntu Server 24.04 LTS في Application and OS Images ونوع جهاز يحمل شارة Free tier eligible مثل t3.micro، ثم أنشئ Key pair وحمّله.",
        },
        {
          title: "السماح بـ HTTP وHTTPS",
          body: "في Network settings فعّل خياري Allow HTTPS traffic from the internet وAllow HTTP traffic from the internet.",
        },
        {
          title: "إضافة سكربت Idea2App في User data",
          body: "افتح Advanced details والصق سكربت Idea2App داخل حقل User data ثم اضغط Launch instance.",
        },
        VPS_ONLINE_STEP.ar,
      ],
    },
    en: {
      title: "Amazon AWS VPS (Free Tier)",
      summary: "New AWS accounts include free credits and Free Tier eligibility covering t3.micro and t4g.micro instances.",
      steps: [
        {
          title: "Launch instance",
          body: "In the AWS Console, navigate to EC2 → Instances → Launch instances.",
          tip: "AWS requires a card on file. Always verify the “Free tier eligible” badge before launching.",
        },
        {
          title: "Select Ubuntu & instance type",
          body: "Pick Ubuntu Server 24.04 LTS under OS Images and a Free tier eligible Instance type (such as t3.micro). Create and download a key pair.",
        },
        {
          title: "Allow HTTP & HTTPS",
          body: "Under Network settings, check both “Allow HTTPS traffic from the internet” and “Allow HTTP traffic from the internet”.",
        },
        {
          title: "Paste Idea2App script in User data",
          body: "Expand Advanced details, paste the Idea2App script into User data, and click Launch instance.",
        },
        VPS_ONLINE_STEP.en,
      ],
    },
  },

  payment: {
    ar: {
      title: "شراء الباقة وشحن المحفظة",
      summary: "الدفع عبر البوابة البنكية أو العملات الرقمية مع إمكانية عرض الأسعار بالتومان أو USDT.",
      steps: [
        {
          title: "اختر الباقة المناسبة",
          body: "افتح صفحة «الباقات والأسعار» لمقارنة الحصص ومزايا كل باقة.",
        },
        {
          title: "اختر وسيلة الدفع",
          body: "ادفع عبر البوابة البنكية المحلية أو شبكات العملات الرقمية (USDT TRC20 / TON / BTC).",
        },
        {
          title: "التفعيل الفوري للباقة",
          body: "تُفعّل الباقة أو رصيد المحفظة مباشرةً فور تأكيد الدفع لمدة ٣٠ يوماً.",
        },
      ],
    },
    en: {
      title: "Plans, Wallet & Payment",
      summary: "Pay via local bank gateway or Crypto networks, with Toman / USDT display currency support.",
      steps: [
        {
          title: "Choose your plan",
          body: "Open Pricing to compare token quotas and tier capacities.",
        },
        {
          title: "Select payment method",
          body: "Choose Zarinpal bank gateway or Crypto (USDT TRC20 / TON / BTC).",
        },
        {
          title: "Instant activation",
          body: "Your plan or wallet deposit activates immediately upon confirmation.",
        },
      ],
    },
  },
};

/** Step-by-step visual guide: one schematic screen per step, with prev/next. */
export function Guide({ id, compact = false }: { id: GuideId; compact?: boolean }) {
  const { lang } = useLanguage();
  const baseGuide = GUIDES[id];
  const localized = lang === "fa" ? null : GUIDE_I18N[id][lang];
  const [index, setIndex] = useState(0);

  const guideTitle = localized?.title ?? baseGuide.title;
  const guideSummary = localized?.summary ?? baseGuide.summary;
  const baseStep = baseGuide.steps[index]!;
  const localizedStep = localized?.steps[index];
  const stepTitle = localizedStep?.title ?? baseStep.title;
  const stepBody = localizedStep?.body ?? baseStep.body;
  const stepTip = localizedStep ? localizedStep.tip : baseStep.tip;
  const last = baseGuide.steps.length - 1;

  const isEn = lang === "en";
  const prevArrow = isEn ? "arrow-left" : "arrow-right";
  const nextArrow = isEn ? "arrow-right" : "arrow-left";

  return (
    <div className="panel p-4 shadow-xs sm:p-5">
      {!compact && (
        <div className="mb-4 space-y-2">
          {baseGuide.image && (
            <div className="ai-visual-frame mb-3 overflow-hidden rounded-2xl border border-primary-line/40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={baseGuide.image} alt={guideTitle} className="aspect-[21/9] w-full object-cover" />
            </div>
          )}
          <h3 className="flex items-center gap-2 font-bold text-fg">
            <Icon name="book" size={17} className="text-info-fg" />
            {guideTitle}
          </h3>
          <p className="text-sm text-fg-2">{guideSummary}</p>
        </div>
      )}

      <div
        className="mb-3 flex flex-wrap gap-1.5"
        role="tablist"
        aria-label={pickLang(lang, "مراحل", "الخطوات", "Steps")}
      >
        {baseGuide.steps.map((s, i) => {
          const title = localized?.steps[i]?.title ?? s.title;
          return (
            <button
              key={s.title}
              role="tab"
              aria-selected={i === index}
              onClick={() => setIndex(i)}
              className={`flex size-7 items-center justify-center rounded-full text-xs font-bold transition ${
                i === index
                  ? "bg-info text-white"
                  : i < index
                    ? "bg-info-soft text-info-fg"
                    : "bg-surface text-muted"
              }`}
              title={title}
            >
              {formatLocalizedNumber(i + 1, lang)}
            </button>
          );
        })}
      </div>

      <div className="grid items-start gap-4 md:grid-cols-[1fr_1.2fr]">
        <div className="order-2 md:order-1">
          <div className="text-xs text-info-fg">
            {pickLang(
              lang,
              `مرحله ${formatLocalizedNumber(index + 1, lang)} از ${formatLocalizedNumber(baseGuide.steps.length, lang)}`,
              `الخطوة ${formatLocalizedNumber(index + 1, lang)} من ${formatLocalizedNumber(baseGuide.steps.length, lang)}`,
              `Step ${formatLocalizedNumber(index + 1, lang)} of ${formatLocalizedNumber(baseGuide.steps.length, lang)}`,
            )}
          </div>
          <h4 className="mb-2 font-bold">{stepTitle}</h4>
          <p className="text-sm leading-7 text-fg-2">{stepBody}</p>
          {stepTip && (
            <p className="mt-3 rounded-lg bg-warning-soft p-2 text-xs leading-6 text-warning-fg">
              <span className="font-semibold">{pickLang(lang, "نکته:", "ملاحظة:", "Tip:")}</span> {stepTip}
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <button className="btn-secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>
              <Icon name={prevArrow} size={15} />
              {pickLang(lang, "قبلی", "السابق", "Previous")}
            </button>
            <button className="btn-primary" disabled={index === last} onClick={() => setIndex(index + 1)}>
              {pickLang(lang, "بعدی", "التالي", "Next")}
              <Icon name={nextArrow} size={15} />
            </button>
          </div>
        </div>
        <div className="order-1 md:order-2">
          <MockScreen mock={baseStep.mock} lang={lang} />
          <p className="mt-2 text-center text-[11px] text-muted">
            {pickLang(
              lang,
              "تصویر نمادین؛ دایره‌های شماره‌دار جای کلیک را نشان می‌دهند.",
              "شاشة توضيحية؛ تشير الدوائر المرقّمة إلى أماكن النقر بدقة.",
              "Schematic preview; numbered circles highlight exactly where to click.",
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

/** A collapsed "show visual guide" toggle for use inside a workflow step. */
export function GuideToggle({ id, label }: { id: GuideId; label?: string }) {
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const guideTitle = lang === "fa" ? GUIDES[id].title : GUIDE_I18N[id][lang].title;
  const closedChevron = lang === "en" ? "chevron-right" : "chevron-left";

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-info-fg hover:underline"
        aria-expanded={open}
      >
        <Icon name={open ? "chevron-down" : closedChevron} size={15} />
        <Icon name="book" size={15} />
        {label ??
          pickLang(
            lang,
            `آموزش تصویری: ${guideTitle}`,
            `دليل مصوّر: ${guideTitle}`,
            `Visual guide: ${guideTitle}`,
          )}
      </button>
      {open && (
        <div className="mt-3">
          <Guide id={id} />
        </div>
      )}
    </div>
  );
}

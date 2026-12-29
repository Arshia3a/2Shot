# وضعیت پروژهٔ 2Shot

## گام ۱ · بررسی کد و طرح استقرار

- مبنا مخزن `Arshia3a/2Shot` روی شاخهٔ `main` و کامیت `bfd68e8` است. داشبورد React/TypeScript، API مبتنی بر FastAPI، طرح PostgreSQL و گردش تأیید کارگردان موجودند.
- اجرای فعلی به بستهٔ PostgreSQL مخصوص ویندوز وابسته است. نصب در Linux با خطای `EBADPLATFORM` متوقف شد. وابستگی SQLModel در فهرست Python نبود. سرور ورودی را به localhost محدود کرده و ذخیره‌سازی فایل روی دیسک محلی است.
- مسیر استقرار یک Web Service از نوع Render Free برای رابط و API هم‌مبدأ، Aiven PostgreSQL Free، Cloudinary Free برای پیش‌نمایش و لینک Google Drive برای فایل اصلی است.
- دسترسی خواندن مخزن تأیید شد. اعتبارنامهٔ فعلی GitHub هنگام بررسی دسترسی نوشتن HTTP 401 داد. پنل‌های استقرار به ورود مالک نیاز دارند.
- قدم بعدی سازگارکردن پروژه با Linux و آماده‌کردن اتصال‌های خارجی و ورود Director در همان برنامه است.

## گام ۲ · آماده‌سازی و آزمون استقرار

- فایل‌های `Dockerfile` و `render.yaml` بیلد Linux و سرویس واحد Render Free را تعریف می‌کنند. React و FastAPI از یک مبدأ ارائه می‌شوند. وابستگی Windows اکنون اختیاری است و SQLModel و Cloudinary به وابستگی‌های Python اضافه شدند.
- حالت آنلاین به PostgreSQL با TLS و بررسی نام میزبان، گواهی CA آوین و Cloudinary نیاز دارد. پیش‌نمایش خصوصی Cloudinary با پیوند مدت‌دار پس از بررسی دسترسی ارائه می‌شود. مهاجرت `002` اطلاعات فایل و لینک را در PostgreSQL ثبت می‌کند. فایل اصلی در Drive باقی می‌ماند.
- حساب Director با توکن یک‌بارمصرف در راه‌اندازی اولیه ساخته می‌شود. ثبت حساب تیمی در حالت آنلاین غیرفعال است. محدودیت تلاش ورود و کوکی امن اضافه شد. در حالت تک‌کاربره Director می‌تواند در دپارتمان‌های فعلی به خودش تسک تخصیص دهد.
- آزمون‌ها موفق بودند: بیلد React/TypeScript روی Linux، ساخت تصویر Docker با CA موقت شبکهٔ آزمایش و بررسی ورود ماژول API و خوانایی فایل‌ها با کاربر غیرمدیر داخل کانتینر، آزمون گردش تولید موجود و آزمون حالت آنلاین با PostgreSQL محلی و TLS. دو مرورگر مستقل با نمای دسکتاپ و موبایل روی HTTPS محلی، ورود، ایجاد پروژه و تسک، ثبت لینک Drive، آپلود آزمایشی تصویر، نمایش تصویر و همگام‌سازی خودکار را تأیید کردند. اتصال Cloudinary در آزمون شبیه‌سازی شده است.
- انتظار برای دسترسی: GitHub در بررسی اعتبارنامه HTTP 401 برگرداند و Push آزمایشی به احراز هویت نیاز داشت. پنل‌های Render، Aiven و Cloudinary برای ورود مستقیم مالک در مرورگر ابری باز شده‌اند. هیچ سرویس یا آزمایش پولی فعال نشده است.
- قدم بعدی ثبت این شاخه در GitHub، ساخت سرویس‌های رایگان در حساب مالک، واردکردن مقادیر فقط در پنل امن، ساخت Director، آزمون روی نشانی واقعی و تحویل لینک است. توسعهٔ Review بعد از تحویل لینک شروع می‌شود.


## گام ۳ · دسترسی GitHub

- اتصال GitHub و نقش `ADMIN` کاربر برای مخزن `Arshia3a/2Shot` تأیید شد. GitHub در Push و ایجاد Git tree از طریق افزونه خطای 403 داد. شاخهٔ استقرار `codex/render-hosting` فعلاً در مخزن محلی است و برای ثبت روی GitHub به دسترسی نوشتن نیاز دارد.
- صفحات ورود Render، Aiven و Cloudinary برای ورود مالک در مرورگر ابری آماده‌اند. ساخت سرویس‌ها و آزمون روی نشانی واقعی پس از ورود انجام می‌شود.

## گام ۴ · آماده‌سازی سرویس‌های ابری

- ورود مالک به Render، Aiven و Cloudinary بررسی شد. در Aiven سرویس `studio-2shot-db` در اروپا با طرح `Free-1-1gb` ساخته شد و ساخت آن در پنل آغاز شد. برای این سرویس اعتبار آزمایشی یا طرح پولی انتخاب نشد.
- فرم Render با مخزن عمومی `Arshia3a/2Shot`، شاخهٔ `codex/render-hosting`، Docker، منطقهٔ Frankfurt و نمونهٔ Free تنظیم شد. استقرار به ثبت شاخه در GitHub و واردکردن تنظیمات محرمانهٔ سرویس نیاز دارد.
- قدم بعدی ثبت شاخه، واردکردن مقادیر Aiven و Cloudinary در پنل Render، ساخت حساب Director و آزمون روی HTTPS واقعی است.

## گام ۵ · تشخیص خطای GitHub و آماده‌کردن انتقال شاخه

- درخواست خواندنی GitHub از محیط ابری با یک توکن آزمایشی نامعتبر نیز هویت `Arshia3a` را برگرداند. این اتصال از اعتبارنامهٔ خودش استفاده می‌کند و بررسی توکن کاربر از این مسیر معتبر نیست.
- برای ثبت شاخه با ورود Git روی ویندوز، تاریخچهٔ شاخهٔ `codex/render-hosting` در یک Git bundle قرار می‌گیرد. فایل شامل دادهٔ مخزن و کامیت‌هاست. کلیدها و تنظیمات محرمانهٔ سرویس‌ها در فایل قرار ندارند.
- بعد از ثبت شاخه در GitHub، فرم Render Free و اتصال به پایگاه داده و فضای رسانه تکمیل می‌شود.

## گام ۶ · تطبیق نسخهٔ GitHub و آماده‌سازی محیط Render

- شاخهٔ `codex/render-hosting` روی GitHub ثبت شد. شناسهٔ نسخهٔ راه‌اندازی `03e2a600faac9c78b061bd57255404f195baba64` با کامیت محلی یکسان است.
- Aiven آماده‌بودن `studio-2shot-db` روی طرح رایگان را نشان داد. نشانی اتصال و گواهی CA همان سرویس در فیلدهای فرم Render وارد شدند. Render روی Docker، Frankfurt، شاخهٔ ثبت‌شده و طرح صفر دلاری تنظیم است.
- Cloudinary هنگام دسترسی به اعتبارنامه دوباره صفحهٔ ورود را باز کرد. فرم Render هنوز ارسال نشده است. قدم بعدی تأیید ورود Cloudinary، تکمیل متغیرهای محرمانه در Render و ساخت سرویس است.

## گام ۷ · تنظیم اتصال رسانه و مانع استقرار

- گواهی CA آوین و متغیرهای دیتابیس و Cloudinary در فرم خصوصی Render قرار گرفتند. توکن راه‌اندازی را خود Render تولید کرد. مقدار محرمانه‌ای در فایل‌های پروژه یا GitHub ثبت نشد.
- طرح Free با نمایش ۰ دلار در ماه، شاخهٔ `codex/render-hosting` و مسیر بررسی سلامت `/healthz` بررسی شدند. پس از ارسال فرم، Render پنجرهٔ `Add Card` را نشان داد؛ دکمه‌ای برای ادامه بدون کارت در پنجره وجود نداشت.
- مطابق شرط مالک، کارت وارد نشد و سرویس ایجاد و منتشر نشد. لینک HTTPS، ساخت حساب Director و آزمون روی استقرار واقعی باقی مانده‌اند. ادامه به فراهم‌شدن دسترسی Render بدون کارت یا اجازهٔ بررسی میزبان دیگری نیاز دارد.

## گام ۸ · انتخاب میزبان بدون کارت و آماده‌سازی کد

- مستندات [Back4app Containers](https://www.back4app.com/pricing/container-as-a-service) هزینهٔ ۰ دلار در ماه، ۲۵۶ مگابایت RAM، استقرار داکر از GitHub و امکان استفاده از Free بدون کارت را اعلام می‌کند. اجرای برنامه روی حساب مالک هنوز آزمایش نشده و اتصال خروجی کانتینر به PostgreSQL خارجی باید در استقرار واقعی بررسی شود.
- در `backend/settings.py` گواهی CA آوین اکنون می‌تواند از متغیر محیطی `STUDIO_DB_CA_PEM` خوانده شود. هر دو مسیر گواهی فایل و PEM در آزمون حالت میزبانی با PostgreSQL آزمایشی و TLS موفق بودند. بررسی نام میزبان دیتابیس فعال است.
- قدم بعدی ورود مالک به Back4app، ثبت تغییر کد روی شاخهٔ استقرار، تنظیم سرویس رایگان و آزمون روی دامنهٔ HTTPS میزبان است. Aiven و Cloudinary فعلی حفظ می‌شوند.

## Stage 2 – media review
- Added additive migration 003, version-scoped normalized overlays, authenticated GET/PUT API, optimistic revision checking, responsive review editor, frame/timecode controls, drawing tools, undo/redo and existing Review decision integration.
- Added explicit Director-only archived-project permanent cleanup with exact-name confirmation; no automated destructive migration.
- Source FPS is entered explicitly for constant-rate frame stepping; variable-frame-rate previews are identified by timestamps, not a guessed frame index.
- Tested real isolated PostgreSQL with two independent authenticated sessions (create/edit/reload/delete/version separation/conflict and original-file integrity), workflow regressions and frontend build. Browser and production verification must follow deployment; do not treat local API tests as physical cross-device tests.

## MCP integration
- Added OAuth discovery + PKCE S256, exact ChatGPT callback registration, hashed and rotating scoped tokens (migration 004); consent screen uses the existing Director login. Settings provides URL and revoke controls.
- MCP exposes project/task inspection, version annotations, planned-project and task creation, notes, and limited start/block work statuses; approvals, publication, deletion, and account changes remain manual.
- Isolated real PostgreSQL OAuth, scope enforcement, replay, refresh, revocation and tool calls passed; live ChatGPT plugin authentication and actual tool use still require deployment and user authorization.
- Live Review QA on Dec 30: five drawing types, undo/redo, edits and save/reload, deletion between two browser tabs, 12fps frame stepping and video timecode marker successfully exercised. Fixed a millisecond rounding bug for restoring CFR marks by seeking inside the exact stored frame. User-authorized permanent QA deletion verified: dashboard zero projects/tasks/activity, Director account preserved.

## Episodic production / timeline expansion
- Added migration 006 for Episode, Shot, and EpisodeWork mappings to normal tasks, migration 007 for preview duration metadata. New episodes default to two shots; existing tasks, versions, approval rules and preview storage are reused. Pre-production is episode-level, per-shot layout/animation/render/edit dependencies are independent, final mix requires all edits. Approved character designs can be reused by reference. Existing legacy tasks and projects remain compatible.
- Shot board and project tab show stage thumbnails/status and selected-cell review, normal task actions and version links. Playlists can group actual shot previews from Episodes. A separate whole-playlist ruler has duration-proportional status segments, hover preview and global playback time/progress; unavailable durations are explicitly estimated.
- Combined isolated real PostgreSQL tests: episode/shot workflow including approved character reuse, adding shots, final mix prerequisites and purge; OAuth/MCP; annotation; playlists; legacy workflow. All five passed. Frontend typecheck/build passed. Production and independent physical-device verification pending deployment.

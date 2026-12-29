# 2Shot Studio

داشبورد مدیریت تولید انیمیشن برای پروژه‌ها، وظایف، تحویل نسخه‌ها، بازبینی و تأیید کارگردان.

## اجرای محلی در ویندوز

[Start.cmd](Start.cmd) را اجرا کنید. برای راه‌اندازی اولیه به Node.js و uv نیاز دارید. نسخهٔ محلی از نشانی [127.0.0.1:8250](http://127.0.0.1:8250/) در دسترس است. [راهنمای فارسی](راهنما.md)

## کد و اطلاعات استودیو

پوشهٔ `ui` رابط React و TypeScript است. پوشهٔ `backend` شامل FastAPI، مدل‌ها و مهاجرت‌های PostgreSQL است. برای بررسی API، سرور را اجرا کنید و مسیر `/api/v1/docs` را ببینید.

همهٔ دستگاه‌ها باید به یک نشانی و یک پایگاه داده متصل باشند. اجرای جداگانه روی دستگاه دیگری دیتابیس محلی تازه می‌سازد. اطلاعات کاربران، رمزهای محلی، فایل‌های تولید و اطلاعات پروژه‌ها در مخزن ذخیره نمی‌شوند.

## آزمون

`Build.cmd` بررسی TypeScript و ساخت رابط را اجرا می‌کند. دستور `.venv\Scripts\python.exe tests\check.py` گردش تولید را با PostgreSQL آزمایشی جدا بررسی می‌کند.

## استقرار آنلاین

Render یک سرویس Web رایگان را با `render.yaml` و `Dockerfile` می‌سازد؛ FastAPI همان رابط React را روی همان دامنهٔ HTTPS ارائه می‌کند. پایگاه دادهٔ جدید PostgreSQL را روی **Aiven Free** بسازید. نشانی اتصال در `DATABASE_URL` و گواهی CA همان سرویس در Render به‌صورت Secret File با نام `aiven-ca.pem` وارد می‌شوند. اتصال دیتابیس نام میزبان و گواهی را بررسی می‌کند. نشانی Cloudinary Free را در متغیر محرمانهٔ `CLOUDINARY_URL` وارد کنید. از پنل حساب یا متغیرهای محرمانهٔ Render برای ورود مقادیر استفاده کنید.

پس از سبز شدن `/healthz`، مالک سایت در صفحهٔ Setup توکن تولیدشدهٔ `STUDIO_SETUP_TOKEN` و رمز شخصی حداقل ۸ کاراکتری را وارد می‌کند. پس از ایجاد Director، مسیر ساخت حساب اول دوباره قابل استفاده نیست و می‌توان توکن را از Render حذف کرد. ایجاد حساب‌های تیمی در حالت آنلاین به‌صورت پیش‌فرض غیرفعال است. نقش‌ها و دپارتمان‌ها برای توسعهٔ آتی در مدل داده باقی می‌مانند.

در **Attachments** فایل پیش‌نمایش JPEG، PNG، WebP، GIF، MP4 یا WebM را تا سقف ۸ MiB برای هر فایل اضافه کنید. فایل‌های اصلی و سنگین را در Drive نگه دارید و لینکشان را از همان فرم ثبت کنید. دسترسی Drive از طریق تنظیمات اشتراک همان فایل تعیین می‌شود. مرورگرهای واردشده به یک حساب از دیتابیس مشترک می‌خوانند و نمای فعال هر ۳۰ ثانیه یا هنگام بازگشت به تب به‌روزرسانی می‌شود. Render Free پس از ۱۵ دقیقه بی‌ترافیکی سرویس را موقتاً متوقف می‌کند و مراجعهٔ بعدی ممکن است با تأخیر شروع شود.

هیچ سرویس پولی، Trial پولی یا اطلاعات پرداخت برای این استقرار فعال نکنید. برای ثبت پیشرفت و نتایج آزمون، [وضعیت پروژه](PROJECT_STATE.md) را ببینید.

### استقرار با Back4app Containers Free

در بخش **Containers**، مخزن GitHub را انتخاب کنید و سرویس را از شاخهٔ استقرار و `Dockerfile` ریشه بسازید. طرح **Free** را انتخاب کنید. رابط و API از یک کانتینر و یک دامنهٔ HTTPS ارائه می‌شوند.

| متغیر | مقدار |
| --- | --- |
| `STUDIO_MODE` | `hosted` |
| `STUDIO_PUBLIC_HOST` | نام میزبان HTTPS که Back4app نشان می‌دهد، بدون پیشوند و مسیر |
| `DATABASE_URL` | نشانی محرمانهٔ اتصال Aiven |
| `STUDIO_DB_CA_PEM` | گواهی CA از پنل Aiven، به صورت PEM چندخطی یا با جداکنندهٔ لفظی `\n` |
| `CLOUDINARY_URL` | نشانی محرمانهٔ محیط Cloudinary |
| `STUDIO_SETUP_TOKEN` | توکن تصادفی حداقل ۳۲ کاراکتری برای ساخت حساب اول |

اگر نشانی سرویس بعد از ساخت نمایش داده شد، همان نام میزبان را در تنظیمات وارد و همان سرویس را دوباره راه‌اندازی کنید. بعد از تأیید `/healthz`، مدیر استودیو حساب Director را از صفحهٔ Setup می‌سازد. مقادیر محرمانه فقط در تنظیمات سرویس قرار می‌گیرند.

### ساخت روی Linux

`npm ci && npm run build` رابط را بررسی و بسته‌بندی می‌کند. آزمون موجود `tests/workflow_test.py` روی پایگاه دادهٔ آزمایشی جدا با نام `twoshot_checks` اجرا می‌شود. آزمون `tests/hosted_test.py` به یک PostgreSQL آزمایشی با TLS و نام `twoshot_hosted_qa` نیاز دارد و فراخوانی آپلود Cloudinary را شبیه‌سازی می‌کند. اجرای آزمون روی دادهٔ واقعی مجاز نیست.

### Media Review (image and video annotations)

Open **Annotate / Review** under any uploaded image/video preview in a project, task, or deliverable version. Draw with the pen, arrow, rectangle, ellipse or text; select/move marks, edit their comments/color/width, or delete. Undo/redo is local until **Save annotations**. Files are not changed; marks use relative coordinates, immutable asset IDs (and the linked deliverable version), timestamps and, for constant-FPS clips, zero-based frame numbers. Set the actual source FPS to enable frame stepping; variable-rate clips use presentation timestamps rather than an assumed exact frame number. Click a saved mark to seek to its time. Reopening loads annotations from PostgreSQL; a clean open editor checks for newer revisions periodically. Conflicting saves return 409 rather than silently overwriting a second device's work. The existing revision/approval workflow remains the source of truth.

API: authenticated GET/PUT `/api/v1/media-reviews/{asset-id}` returns/accepts the overlay with revision. PUT validates the shape, timing and payload limits and checks the revision atomically. Migrations are additive and preserve existing data. Archived/completed project overlays are read-only. Only a Director can explicitly purge an archived project by confirming its exact name; this removes its linked records and attempts cleanup of its own stored previews but never deletes external Drive originals.

For future MCP/agent/3D clients, use the existing versioned API and permissions (never direct DB access). Annotation writes, version decisions and publishing are separate actions; maintain least privilege, and require director confirmation for final approval/publishing. No agent or 3D integration is included here.

### Connect the private 2Shot MCP plugin (ChatGPT)

On the hosted studio, visit **Settings → ChatGPT · Private MCP** to obtain the HTTPS MCP URL. In ChatGPT on the web, open Plugins, use Add custom MCP server, enter that URL and choose OAuth. Do not choose anonymous/no-auth. Authorize with the existing Director account; select the optional write permission if you want ChatGPT to create projects, tasks, comments, or start/block work. The OAuth implementation supports discovery, exact ChatGPT redirect URI and restricted native Codex loopback URI validation, PKCE S256, expiring single-use codes, hashed access tokens, rotating refresh tokens, and revocation from studio Settings. The connection uses the existing database and permission checks and does not call the paid OpenAI API.

Available tools: list_projects, get_project, list_tasks, get_task, get_review_annotations, create_project, create_task, add_task_comment, change_task_work_status. The last four require write consent and preserve the existing stage/workflow rules. Final approval, publishing, destructive cleanup, and account changes are deliberately unavailable via MCP. Data is returned only after authorized requests. Use ChatGPT's confirmation controls for writes.

**Codex desktop:** Settings → MCP servers → Add server → Streamable HTTP, with the same HTTPS MCP URL. Leave the bearer-token environment-variable field blank. Save and restart, then select Authenticate; sign in to the 2Shot Director account and allow only the permissions you need. Native Codex OAuth uses PKCE with a local listener at `http://127.0.0.1:<port>/callback`. Windows CLI alternative: `codex mcp add 2shot --url https://YOUR-HOST/mcp --oauth-resource https://YOUR-HOST/mcp` then `codex mcp login 2shot` if prompted. Run `codex mcp list` or inspect `/mcp` in the composer. Do not paste studio passwords or OAuth tokens into a chat or configuration file.

Local QA (isolated PostgreSQL): `DATABASE_URL=postgresql://.../twoshot_mcp_qa python -m pytest tests/mcp_test.py`. The test covers OAuth registration, unauthorized/hostile requests, authorization-code exchange and replay protection, read-only vs write scopes, project/task/note tools, refresh rotation, and revocation. Production ChatGPT connection must be verified by installing the private plugin with the owner.

### Kitsu-inspired playlist review workspace

**Reviews → Playlists** opens the 2Shot review player. Select a project, create a named playlist and click **Add shots** to add more previews to any existing playlist. Group the stage/versions for the same shot yourself (for example Layout v1, Animation v2 and Render v3), or add selected previews as separate ordered shots. Existing assets are reused without duplicate uploads. Use the primary and comparison stage/version selectors to view two previews side by side. Frame ruler, seek, current shot and playlist timeline, playback-speed controls, loop, mute, annotation visibility, fullscreen, and direct Text/drawing actions are available. Use the known source FPS for constant-frame-rate clips. The player stores the playlist and ordering in PostgreSQL with optimistic revisions; the underlying overlay and versions remain unchanged.

The private MCP connector also exposes `list_review_playlists` and `get_review_playlist` read tools. No guest sharing, public playback links or paid video transcoding are added.

### Episodic studio / Shots board
Open **Shots** or the **Shots** tab on a project. Create an episode by code/title with two shots by default (configurable). Choose **Design new character** or select an approved design preview from an earlier episode. Episode pre-production: Idea → Character (design or selection) → Environment → Style. Each shot has independent Layout → Animation → Render → Editing cells; Final mix is episode-level and requires all shot edits to be approved and completed. Add additional shots before the final mix begins. Every cell is a normal Task (same IDs/status/versions/attachments/revisions/permissions); the last available preview is shown as its thumbnail, and the right-side detail panel opens versions, comments, annotations and the existing review actions. No new media storage provider is needed. Project-level legacy pipeline remains for ordinary projects/tasks; episodes use explicit task dependencies and Director approvals.

In **Reviews → Playlists → Add shots**, select a real episode shot to group its uploaded stage/version previews without copying files. The second, global timeline displays proportional shot lengths, task status colors, playback progress/timecode across the full playlist, hover previews and direct shot jumping. Actual video duration is stored from Cloudinary metadata on new uploads; old previews acquire duration when opened or their thumbnail is loaded. Unknown lengths are labeled estimates. The individual frame timeline and annotations remain separate.

MCP also exposes `list_episodes`, `get_episode`, and `create_episode` (write permission required), without exposing project deletion or final approval.

### Token-efficient MCP workflow (Director account)

Default tool results are compact. Do not repeatedly fetch whole project histories:
- Find the project once with `list_projects` (optionally `query`). Use `get_agent_work` with the project ID or exact project name, episode and shot codes, and the production step. Example: `{"project_name":"My Loop","episode_code":"EP001","shot_code":"SH010","step":"render","context":true}`.
- An agent can filter by `step`, `employee`, `department`, `statuses`, and `ready_only`. The latter checks startable status, active assignee, dependencies, and the legacy production stage rules. The output includes task IDs and prerequisites; actual write calls still enforce all dependencies and permissions.
- Set `context:true` only when the latest deliverable/review/preview/comment context is needed. Use `get_task` with `detail:true` and `history_limit` when additional history is necessary. `get_project` with `include_people:true` adds available departments/staff; `detail:true` adds descriptions and notes.
- Use `limit` and `offset` on lists. For a bounded shot/annotation/playlist page, follow `next_offset`. For append-only work sync, use `get_changes` with its fixed `until` watermark and `next_cursor`, then reuse the watermark for the next cycle; keep a small overlap to handle late commits. It is a change feed, not an immutable event log or a deletion audit.
- `get_review_annotations` defaults to short notes and frame/time metadata, optionally filtered by frame or time range. It never sends raw geometry or media. Use `detail:true` for longer notes.
- `batch_task_work_status` applies a bounded set of guarded start/block operations atomically. The Director's write OAuth consent remains mandatory. No auto-approval, publishing, deletion, or account edits are exposed.

These filters reduce model input and are **not** a new per-agent security boundary. Currently the OAuth identity is the single authorized Director; no autonomous agent runtime or separate agent accounts are created. A future multi-agent deployment should add per-agent authorization before granting real independent access.

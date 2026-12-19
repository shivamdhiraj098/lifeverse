import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

function makeTestPdf(line: string): Buffer {
  const safe = line.replace(/[()\\]/g, "");
  const stream = `BT /F1 12 Tf 72 720 Td (${safe}) Tj ET`;
  const objs = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >> endobj\n",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    `5 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\n${stream}\nendstream endobj\n`,
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const o of objs) {
    offsets.push(Buffer.byteLength(body, "utf8"));
    body += o;
  }
  const xref = Buffer.byteLength(body, "utf8");
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i += 1) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "utf8");
}

async function makeTestDocx(paragraph: string): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${paragraph}</w:t></w:r></w:p></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "nodebuffer" });
}

async function expectNoCriticalA11yViolations(page: import("@playwright/test").Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
}

test.describe("LIFEVERSE Complete 13-Step Journey, Failure Modes & WCAG 2.2 AA Audit", () => {
  test("completes end-to-end registration, upload, analysis, dashboard, chatbot, planner, game publish, anonymous visitor play, sharing, revocation, and axe-core checks", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const uniqueSuffix = Date.now().toString().slice(-6);
    const username = `hero_${uniqueSuffix}`;
    const email = `${username}@example.com`;

    // 1. Home page loads & passes WCAG 2.2 AA
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Transform Real-Life Experiences/i })).toBeVisible();
    await expectNoCriticalA11yViolations(page);

    // Keyboard navigation sanity check (Skip link focuses first on Tab)
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: /Skip to main content/i })).toBeFocused();

    // 2. Register a new account & verify login page accessibility
    await page.goto("/login");
    await expectNoCriticalA11yViolations(page);
    await page.getByRole("tab", { name: /Create Account/i }).click();
    await page.getByLabel(/Username/i).fill(username);
    await page.getByLabel(/Display Name/i).fill("E2E Journey Hero");
    await page.getByLabel(/Email Address/i).fill(email);
    await page.getByLabel(/Password/i).fill("QuestPass2026!");
    await page.getByRole("button", { name: /^Create Account$/i }).click();

    await expect(page).toHaveURL(/\/create/);
    await expectNoCriticalA11yViolations(page);

    // 3. Create custom full-year date range + optional goal
    await page.getByLabel(/Review Period Title/i).fill("Hero 2026 Journey");
    await page.getByLabel(/Start Date/i).fill("2026-01-01");
    await page.getByLabel(/End Date/i).fill("2026-12-31");
    await page.getByLabel(/Optional Future Goal/i).fill("Build a beloved indie studio");
    await page.getByRole("button", { name: /Create Review Period/i }).click();

    await expect(page.getByText(/365 days/i)).toBeVisible();

    // Failure case check: reject malformed / unsupported binary file upload
    await page.locator("#file-upload-input").setInputFiles({
      name: "bad.exe",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("MZ-disallowed-executable"),
    });
    await expect(page.locator("#main-content").getByRole("alert")).toContainText(
      /Unsupported file extension/i,
    );

    // 4. Load 3-month Q1 partial-coverage journal & verify coverage tracking
    await page.getByRole("button", { name: /Load Sample Q1 2026 Journal/i }).click();
    await expect(page.getByText(/Indexed 5 record/i)).toBeVisible();

    // 5. Run Personal History Analysis
    await page.getByRole("button", { name: /Analyze Personal History/i }).click();
    await expect(page.getByText(/Personal Intelligence Updated/i)).toBeVisible();

    // 6. Open Private Personal Intelligence Dashboard & inspect evidence drawer
    await page.getByRole("link", { name: /Open Private Dashboard/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: /Personal Intelligence Dashboard/i })).toBeVisible();
    await expectNoCriticalA11yViolations(page);

    await page.getByRole("button", { name: /Hardest Month/i }).click();
    await expect(page.getByRole("dialog")).toContainText(/Supporting Uploaded Records/i);
    await page.getByRole("button", { name: /Close evidence inspector/i }).click();

    // 7. Ask Your Life RAG Chatbot
    await page.getByRole("link", { name: /Ask Your Life →/i }).click();
    await expect(page).toHaveURL(/\/ask/);
    await expectNoCriticalA11yViolations(page);
    await page.getByRole("button", { name: /Why was March so stressful\?/i }).click();
    await expect(page.getByText(/Verified Records Retrieved/i)).toBeVisible();

    // 8. Next Year Planner & Private-by-Default Goal Conversion
    await page.goto("/planner");
    await expect(page.getByRole("heading", { name: /Next Year Planner/i })).toBeVisible();
    await page.getByRole("button", { name: /Generate START \/ STOP \/ CONTINUE \/ IMPROVE Plan/i }).click();
    await expect(page.getByRole("heading", { name: "START", exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Convert to Goal/i }).first().click();
    await expect(page.getByText(/Private Vault Only/i).first()).toBeVisible();
    await expectNoCriticalA11yViolations(page);

    // 9. Return to Create -> Generate Playable 2D Life Game & Preview Phaser 4.3 Engine
    await page.goto("/create");
    await page.getByRole("button", { name: /Generate Playable 2D Life Game Draft/i }).click();
    await expect(page.getByTestId("phaser-canvas-container")).toBeVisible();

    // Verify accessible story transcript toggle inside Phaser game shell
    await page.getByRole("button", { name: /Accessible Story Transcript/i }).click();
    await expect(page.getByText(/Accessible Text Transcript/i)).toBeVisible();

    // 10. Explicit Publishing Consent & 9:16 Instagram Story Share Modal
    await page.getByLabel(/Explicit Publishing Consent/i).check();
    await page.getByRole("button", { name: /^Publish Experience$/i }).click();
    await expect(page.getByRole("dialog")).toContainText(/9:16 Instagram Story Preview/i);

    const shareInputValue = await page.locator("#shareable-experience-url").inputValue();
    expect(shareInputValue).toMatch(/\/play\/experience-/);
    const slugPath = new URL(shareInputValue).pathname;
    await page.getByRole("button", { name: /Close share dialog/i }).click();

    // 11 & 12. Second User / Anonymous Visitor opens public experience URL without installing app or logging in
    const anonContext = await browser.newContext();
    const anonPage = await anonContext.newPage();

    // Unauthorized access check: anonymous visitor MUST receive 401 on private API
    const unauthPeriods = await anonPage.request.get("/api/periods");
    expect(unauthPeriods.status()).toBe(401);

    await anonPage.goto(slugPath);
    await expect(anonPage.getByTestId("phaser-canvas-container")).toBeVisible();
    await expectNoCriticalA11yViolations(anonPage);

    // Play / advance a stage as anonymous visitor
    await anonPage.getByRole("button", { name: /Next Stage/i }).click();
    await expect(anonPage.getByText(/Stage 2 of/i)).toBeVisible();

    // 13. Open External Share modal as visitor & verify 9:16 Story media streams (200 OK)
    await anonPage.getByRole("button", { name: /Share & 9:16 Instagram Story/i }).click();
    const storySrc = await anonPage
      .getByRole("dialog")
      .locator("img")
      .getAttribute("src");
    expect(storySrc).toBeTruthy();
    const storyMediaResp = await anonPage.request.get(storySrc!);
    expect(storyMediaResp.status()).toBe(200);
    await anonPage.getByRole("button", { name: /Close share dialog/i }).click();

    // Verify public profile hides private unpublished goal & private intelligence
    await anonPage.goto(`/u/${username}`);
    await expect(anonPage.getByRole("heading", { name: "E2E Journey Hero" })).toBeVisible();
    await expect(anonPage.getByText("Private Vault Only")).toHaveCount(0);
    await expectNoCriticalA11yViolations(anonPage);

    // Verify Leaderboard page passes WCAG 2.2 AA & opted-out new user is NOT listed publicly
    await anonPage.goto("/leaderboard");
    await expectNoCriticalA11yViolations(anonPage);
    await expect(anonPage.getByText(`@${username}`)).toHaveCount(0);

    // Creator revokes shared link in Settings -> Anonymous visitor & private media endpoint immediately return Revoked / 410
    await page.goto("/settings");
    await expectNoCriticalA11yViolations(page);
    await page.getByRole("button", { name: /Revoke Access/i }).first().click();
    await expect(page.getByText(/revoked immediately/i)).toBeVisible();

    await anonPage.goto(slugPath);
    await expect(anonPage.getByRole("heading", { name: /Access Revoked by Creator/i })).toBeVisible();
    const revokedMediaResp = await anonPage.request.get(storySrc!);
    expect(revokedMediaResp.status()).toBe(410);

    await anonContext.close();
  });

  test("generates Illustrated Social Post + Independent Goal Quest and records empirical latency benchmarks", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /Enter as @maya_pixel/i }).click();
    await expect(page).toHaveURL(/\/create/);

    // Measure Personal Dashboard load time
    const dashStart = Date.now();
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: /Personal Intelligence Dashboard/i })).toBeVisible();
    const dashboardLoadMs = Date.now() - dashStart;

    // Measure Cached Public Game load time
    const gameStart = Date.now();
    await page.goto("/play/maya-q1-2026-quest");
    await expect(page.getByTestId("phaser-canvas-container")).toBeVisible();
    const cachedGameLoadMs = Date.now() - gameStart;

    // Measure Feed Pagination API latency (after initial route warmup per Section 20)
    await page.request.get("/api/social/feed?limit=5");
    const feedStart = Date.now();
    const feedResp = await page.request.get("/api/social/feed?limit=5");
    expect(feedResp.status()).toBe(200);
    const feedPaginationMs = Date.now() - feedStart;

    // Measure Illustrated Social Post generation + Independent Goal Quest generation
    await page.goto("/create");
    await page.getByRole("tab", { name: /Option B: Illustrated Social Post/i }).click();
    const postStart = Date.now();
    await page.getByRole("button", { name: /Generate Character-Consistent Illustrated Post/i }).click();
    await expect(page.getByText(/STATUS: PRIVATE_DRAFT/i)).toBeVisible();
    const postGenerationMs = Date.now() - postStart;

    await page.getByRole("tab", { name: /Optional: Independent Goal Quest/i }).click();
    await page.getByLabel(/Future Goal Prompt/i).fill("Scale PixelHabit to 1,000 active creators");
    await page.getByRole("button", { name: /Generate Independent Goal Quest Draft/i }).click();
    await expect(page.getByText(/OPTIONAL GOAL QUEST/i)).toBeVisible();

    console.log(
      JSON.stringify({
        benchmarksMs: {
          dashboardLoadMs,
          cachedGameLoadMs,
          feedPaginationMs,
          postGenerationMs,
        },
      }),
    );

    expect(feedPaginationMs).toBeLessThan(1000);
    expect(postGenerationMs).toBeLessThan(30000);
  });

  test("verifies PNG 9:16 download, PDF/DOCX uploads, earned-badge attachment, social interactions, notifications, goal edit, jobs API, and mobile responsive audit", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const auditDir = path.join(process.cwd(), "playwright-audit");
    fs.mkdirSync(auditDir, { recursive: true });

    // Sign in as @maya_pixel (already has seeded earned badge "First Project Delivered")
    await page.goto("/login");
    await page.getByRole("button", { name: /Enter as @maya_pixel/i }).click();
    await expect(page).toHaveURL(/\/create/);

    // Verify spoofed PDF is rejected cleanly
    await page.locator("#file-upload-input").setInputFiles({
      name: "spoofed.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("not-really-a-pdf"),
    });
    await expect(page.locator("#main-content").getByRole("alert")).toContainText(/PDF signature/i);

    // Upload valid PDF + valid DOCX into Maya's active period
    const pdfBuf = makeTestPdf("2026-04-03 Spent 2 hours refining PDF export with Sam");
    const docxBuf = await makeTestDocx("2026-04-06 Shipped DOCX log parser milestone!");
    await page.locator("#file-upload-input").setInputFiles([
      { name: "april-notes.pdf", mimeType: "application/pdf", buffer: pdfBuf },
      {
        name: "april-win.docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        buffer: docxBuf,
      },
    ]);
    await expect(page.getByText(/Extracted 2 normalized record/i)).toBeVisible();

    // Run analysis & confirm processing jobs API returns structured history
    await page.getByRole("button", { name: /Analyze Personal History/i }).click();
    await expect(page.getByText(/Recent Processing Jobs/i)).toBeVisible();
    const jobsResp = await page.request.get("/api/jobs");
    expect(jobsResp.status()).toBe(200);
    const jobsJson = (await jobsResp.json()) as { queueMode: string; jobs: Array<{ status: string }> };
    expect(jobsJson.queueMode).toBe("inline_demo");
    expect(jobsJson.jobs.some((j) => j.status === "completed")).toBe(true);

    // Option B: Attach an earned badge to Illustrated Post, generate, edit & regenerate, then publish
    await page.getByRole("tab", { name: /Option B: Illustrated Social Post/i }).click();
    const badgeCheckbox = page.getByRole("checkbox", { name: /First Project Delivered/i });
    await expect(badgeCheckbox).toBeVisible();
    await badgeCheckbox.check();
    await page.getByLabel(/Milestone Headline/i).fill("Initial Badge Post Title");
    await page.getByRole("button", { name: /Generate Character-Consistent Illustrated Post/i }).click();
    await expect(page.getByText(/STATUS: PRIVATE_DRAFT/i)).toBeVisible();

    await page.getByLabel(/Milestone Headline/i).fill("Verified Badge Post Title");
    await page.getByRole("button", { name: /Save & Regenerate Draft Post/i }).click();
    await expect(page.getByRole("heading", { name: "Verified Badge Post Title" })).toBeVisible();

    await page.getByLabel(/Explicit Publishing Consent/i).check();
    await page.getByRole("button", { name: /^Publish Experience$/i }).click();
    await expect(page.getByRole("dialog")).toContainText(/Download 9:16 Story PNG/i);

    // Verify REAL PNG download event (magic bytes + 1080x1920 IHDR dimensions!)
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: /Download 9:16 Story PNG/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.png$/i);
    const savedPngPath = path.join(auditDir, "story-9x16-downloaded.png");
    await download.saveAs(savedPngPath);
    const pngBytes = fs.readFileSync(savedPngPath);
    expect(pngBytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    expect(pngBytes.subarray(12, 16).toString("ascii")).toBe("IHDR");
    expect(pngBytes.readUInt32BE(16)).toBe(1080);
    expect(pngBytes.readUInt32BE(20)).toBe(1920);

    const postUrl = await page.locator("#shareable-experience-url").inputValue();
    await page.getByRole("button", { name: /Close share dialog/i }).click();

    // Open published post and verify attached badge pill + generated illustration SVG bytes + WCAG 2.2 AA
    await page.goto(new URL(postUrl).pathname);
    await expect(page.getByRole("heading", { name: "Verified Badge Post Title" })).toBeVisible();
    await expect(page.getByText("First Project Delivered")).toBeVisible();
    const illustrationSrc = await page
      .locator('img[alt="Verified Badge Post Title"]')
      .first()
      .getAttribute("src");
    expect(illustrationSrc).toBeTruthy();
    const illustrationResp = await page.request.get(illustrationSrc!);
    expect(illustrationResp.status()).toBe(200);
    const illustrationSvgText = await illustrationResp.text();
    expect(illustrationSvgText).toContain("First Project Delive");
    await expectNoCriticalA11yViolations(page);

    // Social interactions: react & comment on Alex's post + check Explore, Play, Notifications
    await page.goto("/post/alex-marathon-milestone");
    await expectNoCriticalA11yViolations(page);
    await page.getByRole("button", { name: /^Celebrate$/i }).click();
    await page.getByPlaceholder(/Share encouragement/i).fill("Awesome marathon consistency, Alex!");
    await page.getByRole("button", { name: /^Post$/i }).click();
    await expect(page.getByText("Awesome marathon consistency, Alex!")).toBeVisible({ timeout: 15_000 });

    await page.goto("/explore");
    await expectNoCriticalA11yViolations(page);
    await page.screenshot({ path: path.join(auditDir, "desktop-explore.png"), fullPage: true });

    await page.goto("/play");
    await expectNoCriticalA11yViolations(page);

    await page.goto("/notifications");
    await expectNoCriticalA11yViolations(page);

    // Verify Ask Your Life refuses to fabricate missing March data (Maya only has April PDF/DOCX)
    // AND saved thread switcher persists across full page reload
    await page.goto("/ask");
    await page.getByRole("button", { name: /Why was March so stressful\?/i }).click();
    await expect(page.getByText(/Insufficient Evidence in Uploaded History/i)).toBeVisible();
    await expect(page.getByText(/Saved Threads:/i)).toBeVisible();
    await page.getByRole("button", { name: /\+ New Thread/i }).click();
    await expect(page.getByText(/Ask a question about your uploaded history above/i)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Saved Threads:/i)).toBeVisible();
    await page
      .getByLabel("Previous chat threads")
      .getByRole("button", { name: /Why was March so stressful/i })
      .first()
      .click();
    await expect(page.getByText(/Insufficient Evidence in Uploaded History/i)).toBeVisible();

    // Verify Next Year Planner inline Goal Edit (title + target date) persists across full page reload
    await page.goto("/planner");
    await page.getByLabel(/Goal Title/i).fill("Write Technical Handbook");
    await page.getByRole("button", { name: /^Add Goal$/i }).click();
    await expect(page.getByRole("heading", { name: "Write Technical Handbook" })).toBeVisible();
    await page.getByRole("button", { name: /^Edit$/i }).first().click();
    await page.getByLabel(/Edit goal title/i).fill("Publish Technical Handbook v1");
    await page.getByLabel(/Edit goal target date/i).fill("2027-09-15");
    await page.getByRole("button", { name: /Save Changes/i }).click();
    await expect(page.getByRole("heading", { name: "Publish Technical Handbook v1" })).toBeVisible();
    await expect(page.getByText("Due: 2027-09-15")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Publish Technical Handbook v1" })).toBeVisible();
    await expect(page.getByText("Due: 2027-09-15")).toBeVisible();

    // Desktop Home + Create screenshots for visual review
    await page.goto("/");
    await page.screenshot({ path: path.join(auditDir, "desktop-home.png"), fullPage: true });

    // Mobile responsive audit (390x844): verify zero horizontal overflow & zero a11y violations across all modified routes
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileRoutes = [
      { path: "/", shot: "mobile-home.png" },
      { path: "/explore", shot: "mobile-explore.png" },
      { path: "/play", shot: "mobile-play-directory.png" },
      { path: "/create", shot: "mobile-create.png" },
      { path: "/ask", shot: "mobile-ask.png" },
      { path: "/planner", shot: "mobile-planner.png" },
      { path: "/dashboard", shot: "mobile-dashboard.png" },
      { path: "/play/maya-q1-2026-quest", shot: "mobile-play.png" },
      { path: "/post/alex-marathon-milestone", shot: "mobile-post.png" },
      { path: "/leaderboard", shot: "mobile-leaderboard.png" },
      { path: "/settings", shot: "mobile-settings.png" },
    ];
    for (const r of mobileRoutes) {
      await page.goto(r.path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `Horizontal overflow on ${r.path} at 390px: ${overflow}px`).toBeLessThanOrEqual(1);
      await expectNoCriticalA11yViolations(page);
      await page.screenshot({ path: path.join(auditDir, r.shot), fullPage: false });
    }
  });
});

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const OUT_DIR = path.resolve("docs/diagrams");
fs.mkdirSync(OUT_DIR, { recursive: true });

function esc(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function defsBlock() {
  return `<defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#000000"/>
    </marker>
    <marker id="arrow-open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
      <path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="#000000" stroke-width="1.5"/>
    </marker>
  </defs>`;
}

function header(width, title, subtitle) {
  return [
    `<text x="${width / 2}" y="40" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="700" text-anchor="middle" fill="#000000">${esc(title)}</text>`,
    subtitle
      ? `<text x="${width / 2}" y="64" font-family="Arial, Helvetica, sans-serif" font-size="13" text-anchor="middle" fill="#000000">${esc(subtitle)}</text>`
      : "",
  ].join("\n");
}

function box(x, y, w, h, title, lines = [], opts = {}) {
  const rx = opts.rx ?? 6;
  const sw = opts.strokeWidth ?? 1.8;
  const dash = opts.dashed ? ` stroke-dasharray="6 4"` : "";
  const titleSize = opts.titleSize ?? 14;
  const lineSize = opts.lineSize ?? 12;
  const lineGap = lineSize + 5;
  const blockH = (title ? titleSize : 0) + (lines.length ? lines.length * lineGap + 4 : 0);
  let curY = y + (h - blockH) / 2 + (title ? titleSize * 0.85 : lineSize * 0.85);

  const out = [
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke="#000000" stroke-width="${sw}"${dash}/>`,
  ];
  if (title) {
    out.push(
      `<text x="${x + w / 2}" y="${curY.toFixed(1)}" font-family="Arial, Helvetica, sans-serif" font-size="${titleSize}" font-weight="700" text-anchor="middle" fill="#000000">${esc(title)}</text>`
    );
    curY += 6 + lineSize;
  }
  for (const lineTxt of lines) {
    out.push(
      `<text x="${x + w / 2}" y="${curY.toFixed(1)}" font-family="Arial, Helvetica, sans-serif" font-size="${lineSize}" text-anchor="middle" fill="#000000">${esc(lineTxt)}</text>`
    );
    curY += lineGap;
  }
  return out.join("\n");
}

function zone(x, y, w, h, label, sublabel = "") {
  const out = [
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="none" stroke="#000000" stroke-width="1.6" stroke-dasharray="9 5"/>`,
    `<text x="${x + 14}" y="${y + 24}" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="#000000">${esc(label)}</text>`,
  ];
  if (sublabel) {
    out.push(
      `<text x="${x + 14}" y="${y + 42}" font-family="Arial, Helvetica, sans-serif" font-size="11.5" fill="#000000">${esc(sublabel)}</text>`
    );
  }
  return out.join("\n");
}

function ellipse(cx, cy, rx, ry, lines, fontSize = 12.5) {
  const lineGap = Math.round(fontSize * 1.3);
  const startY = cy - ((lines.length - 1) * lineGap) / 2 + fontSize * 0.35;
  const out = [
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="#000000" stroke-width="1.8"/>`,
  ];
  lines.forEach((lineTxt, idx) => {
    out.push(
      `<text x="${cx}" y="${(startY + idx * lineGap).toFixed(1)}" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="700" text-anchor="middle" fill="#000000">${esc(lineTxt)}</text>`
    );
  });
  return out.join("\n");
}

function actor(cx, cy, lines, fontSize = 13) {
  const out = [
    `<circle cx="${cx}" cy="${cy - 34}" r="14" fill="none" stroke="#000000" stroke-width="2"/>`,
    `<line x1="${cx}" y1="${cy - 20}" x2="${cx}" y2="${cy + 12}" stroke="#000000" stroke-width="2"/>`,
    `<line x1="${cx - 20}" y1="${cy - 8}" x2="${cx + 20}" y2="${cy - 8}" stroke="#000000" stroke-width="2"/>`,
    `<line x1="${cx}" y1="${cy + 12}" x2="${cx - 15}" y2="${cy + 36}" stroke="#000000" stroke-width="2"/>`,
    `<line x1="${cx}" y1="${cy + 12}" x2="${cx + 15}" y2="${cy + 36}" stroke="#000000" stroke-width="2"/>`,
  ];
  lines.forEach((lineTxt, idx) => {
    out.push(
      `<text x="${cx}" y="${cy + 56 + idx * (fontSize + 4)}" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="700" text-anchor="middle" fill="#000000">${esc(lineTxt)}</text>`
    );
  });
  return out.join("\n");
}

function line(points, opts = {}) {
  const d = points.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x} ${y}`).join(" ");
  const dash = opts.dashed ? ` stroke-dasharray="6 4"` : "";
  const marker = opts.noArrow
    ? ""
    : opts.openArrow
      ? ` marker-end="url(#arrow-open)"`
      : ` marker-end="url(#arrow)"`;
  const startMarker = opts.biDirectional ? ` marker-start="url(#arrow)"` : "";
  const sw = opts.strokeWidth ?? 1.6;
  const labelSize = opts.labelSize ?? 11.5;
  const out = [
    `<path d="${d}" fill="none" stroke="#000000" stroke-width="${sw}"${dash}${marker}${startMarker}/>`,
  ];
  if (opts.label) {
    const lx = opts.labelX ?? points[0][0];
    const ly = opts.labelY ?? points[0][1];
    const anchor = opts.anchor ?? "middle";
    const labelLines = Array.isArray(opts.label) ? opts.label : [opts.label];
    labelLines.forEach((txt, idx) => {
      out.push(
        `<text x="${lx}" y="${ly + idx * (labelSize + 3)}" font-family="Arial, Helvetica, sans-serif" font-size="${labelSize}" font-weight="${opts.boldLabel ? "700" : "400"}" text-anchor="${anchor}" fill="#000000">${esc(txt)}</text>`
      );
    });
  }
  return out.join("\n");
}

function wrapSvg(width, height, body) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#ffffff"/>
  ${defsBlock()}
  ${body}
</svg>
`;
}

/* 1. Network Topology and Security Boundary Diagram */
function buildNetworkTopology() {
  const W = 1780;
  const H = 1080;
  const parts = [
    header(
      W,
      "Talaan — Network Topology & Security Boundary Diagram",
      "Trust zones, authentication gates, encryption boundaries, and outbound service isolation"
    ),

    // Zone 1: Public Internet (x=30..300) - start at y=125 so top bypass line at y=98 stays completely clear
    zone(30, 125, 270, 885, "Zone 1: Public Internet", "Untrusted clients & external triggers"),
    box(50, 200, 230, 115, "Store Owner Browser", [
      "Mobile / Desktop Web App",
      "IndexedDB Offline Queue",
      "HTTP-Only Session Cookies",
    ]),
    box(50, 455, 230, 110, "System Admin Browser", [
      "Read-Only Oversight UI",
      "Step-Up Password Prompt",
    ]),
    box(50, 765, 230, 110, "Scheduled Runners", [
      "Vercel Cron / GitHub Actions",
      "Constant-Time Bearer Auth",
    ], { dashed: true }),

    // Zone 2: Vercel Application & Security Perimeter (x=400..890)
    zone(400, 125, 490, 885, "Zone 2: Application Perimeter (Vercel)", "TLS 1.3 · HSTS · CSP · Same-Origin CSRF"),
    box(430, 190, 430, 110, "Edge Security Proxy", [
      "Enforces HTTPS & Security Headers",
      "Validates Same-Origin on Mutations",
      "Refreshes Session Cookies · Gates Views",
    ]),
    box(430, 340, 430, 345, "Next.js Application Server", [
      "Session Auth & Role Gate (Owner / Admin)",
      "Postgres Sliding-Window Rate Limiter",
      "Zod Input & Output Schema Validation",
      "Image Guard (Magic Bytes · 25MP · sharp)",
      "AES-256-GCM Crypto (PII, Photos, Backups)",
      "Deterministic Ledger & Hallucination Guard",
      "Outbound SSRF IP & HTTPS Allowlist Guard",
    ]),
    box(430, 740, 430, 150, "Privileged & Scheduled Handlers", [
      "Scheduled Encrypted Backup Builder (TLBK)",
      "Demo Tenant Cleanup Worker",
      "Admin Oversight Services (Read-Only + Audit)",
    ]),

    // Zone 3: Supabase Private Data Tier (x=1030..1330)
    zone(1030, 125, 300, 885, "Zone 3: Data Tier (Supabase)", "Tenant isolation & at-rest protection"),
    box(1050, 200, 260, 115, "Supabase Auth", [
      "Email / Password & OTP Verify",
      "Admin Role Metadata Claims",
      "JWT Session Verification",
    ]),
    box(1050, 385, 260, 240, "PostgreSQL Database", [
      "FORCE Row-Level Security (RLS)",
      "Owner Tenant Scoping",
      "Confirmed Ledger Immutability",
      "Atomic Confirm RPC (Row Lock)",
      "Append-Only Security Audit Logs",
      "Sliding-Window Rate Limit Store",
    ]),
    box(1050, 690, 260, 185, "Private Object Storage", [
      "Encrypted Notebook Photos (TLN1)",
      "10 MB & Strict MIME Allowlist",
      "Encrypted Backup Archives (TLBK)",
      "Private Buckets (No Public URLs)",
    ]),

    // Zone 4: External Services (x=1470..1750)
    zone(1470, 125, 280, 885, "Zone 4: External APIs", "Outbound HTTPS / TLS only"),
    box(1495, 205, 230, 115, "Google Gemini API", [
      "Primary: Gemini 3.1 Flash Lite",
      "Failover: Gemini 2.5 Flash",
      "Vision & Tool Calling",
    ]),
    box(1495, 395, 230, 95, "SMS Gateway", [
      "SMS API PH (HTTPS)",
      "Owner-Triggered Reminders",
    ]),
    box(1495, 560, 230, 95, "Email Relay", [
      "Brevo SMTP / Relay",
      "OTP, Reset & Reminders",
    ]),
    box(1495, 765, 230, 110, "Off-Provider Artifacts", [
      "GitHub Actions Storage",
      "Encrypted Backup Mirrors",
    ]),

    // Arrows Zone 1 -> Zone 2
    line([[280, 240], [430, 240]], { label: ["HTTPS +", "Cookies"], labelX: 350, labelY: 217 }),
    line([[280, 510], [350, 510], [350, 265], [430, 265]], { label: ["HTTPS +", "Step-Up"], labelX: 350, labelY: 530 }),
    line([[280, 820], [430, 820]], { label: ["HTTPS +", "Bearer Secret"], labelX: 350, labelY: 797 }),

    // Zone 2 internal
    line([[645, 300], [645, 340]], { label: "Verified Request", labelX: 655, labelY: 325, anchor: "start" }),
    line([[645, 685], [645, 740]], { biDirectional: true, label: "Shared Guards", labelX: 655, labelY: 717, anchor: "start" }),

    // Zone 2 -> Zone 3 (clean x=900..1020 gap, separated vertical lanes)
    line([[860, 250], [1050, 250]], { label: ["Session /", "Admin Auth"], labelX: 960, labelY: 227 }),
    line([[860, 460], [1050, 460]], { label: ["User JWT +", "FORCE RLS"], labelX: 960, labelY: 437 }),
    line([[860, 775], [965, 775], [965, 575], [1050, 575]], { label: ["Service Role", "(Scoped)"], labelX: 965, labelY: 675 }),
    line([[860, 835], [1050, 835]], { label: ["Encrypted", "Blobs"], labelX: 960, labelY: 812 }),
    line([[860, 625], [912, 625], [912, 735], [1050, 735]], { label: ["Photo", "Stream"], labelX: 912, labelY: 760 }),

    // Zone 2 -> Zone 4 routed strictly ABOVE Zone 3 (y=102) or BELOW Zone 3 (y=940) or through clear x=1355..1455 corridor
    line([[860, 365], [912, 365], [912, 102], [1420, 102], [1420, 255], [1495, 255]], {
      label: "Outbound HTTPS (SSRF Guard)",
      labelX: 1180,
      labelY: 93,
    }),
    line([[860, 390], [925, 390], [925, 345], [1375, 345], [1375, 442], [1495, 442]], {
      label: "HTTPS + Key",
      labelX: 1418,
      labelY: 430,
    }),
    line([[860, 415], [938, 415], [938, 360], [1358, 360], [1358, 607], [1495, 607]], {
      label: "TLS / SMTP",
      labelX: 1412,
      labelY: 595,
    }),
    line([[860, 875], [965, 875], [965, 945], [1400, 945], [1400, 820], [1495, 820]], {
      dashed: true,
      label: "Encrypted Backup Mirror",
      labelX: 1180,
      labelY: 935,
    }),

    // Legend / Footer
    box(30, 1025, W - 60, 34, "", [
      "Solid Arrow = Runtime Request / Data Flow     |     Dashed Border = Security / Trust Boundary     |     Dashed Arrow = Scheduled / Async Mirror",
    ], { lineSize: 12, rx: 4, strokeWidth: 1.2 }),
  ];
  return wrapSvg(W, H, parts.join("\n"));
}

/* 2. Software Component Flow Diagram */
function buildComponentFlow() {
  const W = 1680;
  const H = 1170;
  const parts = [
    header(
      W,
      "Talaan — Software Component Flow Diagram",
      "Two-Phase Bookkeeping (Prepare -> Human Confirm -> Act), failover paths, and admin oversight"
    ),

    // Phase 1 Band (y=90..395)
    zone(30, 90, 1620, 305, "Phase 1: Capture & Prepare (Unconfirmed Staging)", "AI parses handwriting; deterministic code checks every centavo; balances remain untouched"),
    box(60, 175, 195, 105, "Store Owner UI", ["Capture / Upload Photo", "or Offline Scan Queue"]),
    box(305, 175, 210, 105, "Image Pre-Processor", ["Magic-Byte & MIME Check", "25MP Pixel-Bomb Guard", "sharp Optimize"]),
    box(565, 125, 210, 85, "Photo Crypto Service", ["AES-256-GCM (TLN1)", "Save to Private Storage"]),
    box(565, 240, 210, 105, "AI Model Client", ["Google Gemini API", "3.1 Primary -> 2.5 Backup", "Zod Schema Validation"]),
    box(840, 290, 200, 85, "Retake Requested", ["Unreadable Image Flagged", "Owner Retake Prompt"], { dashed: true }),
    box(840, 165, 240, 105, "Deterministic Ledger", ["Row Math (Qty x Price)", "Page Sum Discrepancy", "Fuzzy Customer Match"]),
    box(1140, 165, 230, 105, "Staged Database", ["Page: Needs Review", "Entries: Unconfirmed", "(Zero Balance Impact)"]),
    box(1420, 165, 200, 105, "Private Photo Storage", ["Encrypted Blob Stored", "Served via Auth Proxy"]),

    line([[255, 227], [305, 227]]),
    line([[515, 200], [540, 200], [540, 167], [565, 167]]),
    line([[515, 255], [540, 255], [540, 292], [565, 292]]),
    line([[775, 167], [1110, 167], [1110, 130], [1520, 130], [1520, 165]], { label: "Encrypted Blob", labelX: 1320, labelY: 120 }),
    line([[775, 265], [810, 265], [810, 217], [840, 217]], { label: "Valid JSON", labelX: 805, labelY: 205 }),
    line([[775, 325], [840, 335]], { dashed: true, label: "Unreadable", labelX: 803, labelY: 355 }),
    line([[1080, 217], [1140, 217]]),

    // Phase 2 Band (y=445..705) - 50px gap above for "Load Staged Rows"
    zone(30, 445, 1620, 260, "Phase 2: Human-in-the-Loop Review & Confirm", "Store owner inspects red-margin flags and two-ply proof bar before immutable commit"),
    box(110, 520, 290, 115, "Review Workspace UI", ["Red Margin Discrepancy Gutter", "Two-Ply Proof Bar (Written vs Calc)", "Customer Link / Create · Edit Rows"]),
    box(490, 520, 250, 115, "Confirm Validation Gate", ["Zod Payload & UUID Check", "Overpayment & Credit Limit Check", "Recompute Centavos"]),
    box(830, 520, 270, 115, "Atomic Confirm RPC", ["Row Lock (Double-Tap Safe)", "Authoritative SQL Total Recomputation", "Mark Confirmed & Immutable"]),
    box(1200, 520, 360, 115, "Confirmed Ledger & Audit Trail", ["Entries Confirmed (Immutable Triggers)", "FIFO Aging & Net Utang Balances", "Append-Only Security Audit Logs"]),

    line([[1255, 270], [1255, 422], [255, 422], [255, 520]], { label: "Load Staged Rows", labelX: 740, labelY: 414 }),
    line([[400, 577], [490, 577]], { label: "Submit", labelX: 445, labelY: 565 }),
    line([[740, 577], [830, 577]], { label: "Validated", labelX: 785, labelY: 565 }),
    line([[490, 615], [445, 615], [445, 665], [255, 665], [255, 635]], { dashed: true, label: "Discrepancy / Overpayment Review", labelX: 350, labelY: 685 }),
    line([[1100, 577], [1200, 577]], { label: "Commit", labelX: 1150, labelY: 565 }),

    // Phase 3 Band (y=755..1110) - 50px gap above for bus line
    zone(30, 755, 1620, 355, "Phase 3: Act, Backup & Administrative Oversight", "Post-confirmation analytics, guarded AI outputs, encrypted backups, and read-only governance"),
    box(60, 855, 330, 170, "Ledger Analytics & Payments", [
      "Customer Utang Balances & E-Resibo",
      "Direct Counter Payments",
      "Liquidity Health & Wholesale Margins",
      "Pamalengke Restock & CSV Export",
    ]),
    box(440, 855, 350, 170, "Reminder & Messaging Flow", [
      "Taglish Draft via Gemini API",
      "Deterministic Number Guard + Clamp",
      "Encrypted Draft Storage (AES-256-GCM)",
      "SMS Gateway / Email Relay / Copy Share",
    ]),
    box(840, 855, 360, 170, "Conversational Ledger Agent", [
      "Deterministic Tool Queries (No LLM Math)",
      "Gemini API Response Synthesis",
      "Hallucination Number Guard",
      "(Rejects Fabricated Peso -> Fallback)",
    ]),
    box(1250, 855, 370, 170, "Backup & Admin Oversight", [
      "Monthly Full + Daily Diff Archives (TLBK)",
      "Backup Storage + GitHub Artifacts",
      "Admin Console (Read-Only Ledgers & Logs)",
      "Step-Up Auth Backup Download",
    ]),

    // Bus sits at y=732 strictly ABOVE Phase 3 border (y=755), drops straight down at right side of subtitles or wait - drop straight down through open space at y=818?
    // Even cleaner: Phase 3 title+subtitle ends at x=560 (y=797); bus at y=822 inside Phase 3 is completely BELOW subtitle y=797 and ABOVE boxes y=855!
    line([[1380, 635], [1380, 822], [225, 822], [225, 855]]),
    line([[615, 822], [615, 855]]),
    line([[1020, 822], [1020, 855]]),
    line([[1435, 822], [1435, 855]]),

    // Footer legend
    box(30, 1125, W - 60, 30, "", [
      "Solid Arrow = Primary Control / Data Flow     |     Dashed Arrow = Exception / Fallback / Review Loop",
    ], { lineSize: 12, rx: 4, strokeWidth: 1.2 }),
  ];
  return wrapSvg(W, H, parts.join("\n"));
}

/* 3. High-Level Architecture Diagram */
function buildHighLevelArchitecture() {
  const W = 1540;
  const H = 1040;
  const parts = [
    header(
      W,
      "Talaan — High-Level Architecture Diagram",
      "Four-tier web architecture separating deterministic financial code from AI inference and database isolation"
    ),

    // Tier 1: Presentation (y=90..250)
    zone(40, 90, 1460, 160, "Presentation Tier (Mobile-First Web Clients)", "High-contrast daylight interface with client offline queue"),
    box(90, 145, 630, 88, "Store Owner Workspace", [
      "Photo Capture & Offline Scan Queue · Two-Ply Review Screen",
      "Customer Utang Directory, Counter Payments, Summary & Conversational Agent",
    ]),
    box(820, 145, 630, 88, "System Administration Console", [
      "Read-Only Cross-Store Ledger Oversight · Security Audit Log Viewer",
      "Backup Status Verification & Step-Up Encrypted Archive Download",
    ]),

    // Tier 2: Application & Security (y=295..565) - bus inside y=345..365 strictly below subtitle y=337!
    zone(40, 295, 1460, 270, "Application & Security Tier (Vercel / Next.js Server)", "Server-side enforcement; zero LLM arithmetic; zero client secrets"),
    box(80, 375, 315, 170, "Security Perimeter", [
      "Edge Proxy (CSP, HSTS, CSRF)",
      "Session & Admin Role Gate",
      "Step-Up Password Verification",
      "Postgres Sliding Rate Limiter",
    ]),
    box(435, 375, 325, 170, "Deterministic Ledger Core", [
      "Integer-Centavo Math Engine",
      "Row & Page Discrepancy Checks",
      "FIFO Debt Aging & Margins",
      "CSV Formula Neutralization",
    ]),
    box(800, 375, 325, 170, "Media & AI Orchestration", [
      "sharp Image Pre-Processor",
      "Gemini API Client (3.1 -> 2.5)",
      "Strict Zod Schema Validators",
      "Deterministic Hallucination Guard",
    ]),
    box(1165, 375, 295, 170, "Crypto & Backup Core", [
      "AES-256-GCM PII Encryption",
      "Encrypted Photo Streaming Proxy",
      "Monthly Full + Daily Diff Builder",
      "SHA-256 & Centavo Checksums",
    ]),

    // Tier 3: Data & Identity (y=615..785)
    zone(40, 615, 1460, 170, "Data & Identity Tier (Supabase Platform)", "Authoritative tenant isolation & immutable financial records"),
    box(80, 678, 360, 88, "Supabase Auth", [
      "Email/Password, OTP & Recovery Links",
      "Admin Metadata Claims & Demo Anon Auth",
    ]),
    box(500, 678, 520, 88, "PostgreSQL Database", [
      "Stores, Customers, Catalog Items, Pages, Entries, Audit Logs",
      "FORCE RLS · Immutability Triggers · Atomic Confirm RPC",
    ]),
    box(1080, 678, 380, 88, "Private Object Storage", [
      "Encrypted Notebook Photos Bucket",
      "Encrypted System Backups Bucket (Service Role Only)",
    ]),

    // Tier 4: External Services (y=835..985)
    zone(40, 835, 1460, 150, "External Services & Automation Tier", "SSRF-validated HTTPS endpoints & off-provider backup redundancy"),
    box(80, 898, 315, 68, "Google Gemini API", ["Multimodal Extraction & Reasoning"]),
    box(435, 898, 315, 68, "SMS Gateway (SMS API PH)", ["Automated Payment Reminders"]),
    box(790, 898, 315, 68, "Email Relay (Brevo SMTP)", ["OTP, Password Reset & Email Reminders"]),
    box(1145, 898, 315, 68, "GitHub Actions", ["Scheduled Backups & Off-Provider Artifacts"]),

    // Tier 1 -> Tier 2: drop at x=540 (completely clear of Tier 2 left subtitle) and x=1135
    line([[450, 233], [450, 272], [597, 272], [597, 375]]),
    line([[450, 272], [450, 356], [237, 356], [237, 375]]),
    line([[1135, 233], [1135, 272], [1312, 272], [1312, 375]]),
    line([[1135, 272], [775, 272], [775, 356], [270, 356], [270, 375]]),

    // Tier 2 -> Tier 3: route along y=590 (between Tier 2 y=565 and Tier 3 y=615) and drop via open gap at y=664 (below Tier 3 subtitle y=657, above boxes y=678)
    // Drop vertically at x=470 (gap between Auth and Postgres!) so NO line touches Tier 3 title text (x=54..430)!
    line([[237, 545], [237, 590], [458, 590], [458, 666], [260, 666], [260, 678]]),
    line([[597, 545], [597, 590], [710, 590], [710, 678]]),
    line([[962, 545], [962, 590], [820, 590], [820, 678]]),
    line([[1312, 545], [1312, 678]]),
    line([[1312, 590], [920, 590], [920, 678]]),

    // Tier 2 -> Tier 4: drop strictly through the open vertical corridors between Tier 3 boxes (x=475 between Auth & Postgres; x=1050 between Postgres & Storage!)
    line([[962, 545], [962, 578], [475, 578], [475, 810], [237, 810], [237, 898]]),
    line([[475, 810], [592, 810], [592, 898]]),
    line([[592, 810], [947, 810], [947, 898]]),
    line([[1302, 766], [1302, 898]], { dashed: true }),

    box(40, 998, W - 80, 28, "", [
      "Core Invariant: Financial calculations run strictly in Deterministic Ledger Core & PostgreSQL RPC — never in the LLM or browser.",
    ], { lineSize: 12, rx: 4, strokeWidth: 1.2 }),
  ];
  return wrapSvg(W, H, parts.join("\n"));
}

/* 4. Enterprise Use Case Diagram */
function buildEnterpriseUseCase() {
  const W = 1380;
  const H = 1220;
  const parts = [
    header(
      W,
      "Talaan — Enterprise Use Case Diagram",
      "User and automated system roles across notebook bookkeeping, debt follow-up, and governance"
    ),

    // System Boundary
    zone(295, 95, 1040, 1090, "Talaan System", "Web application, ledger verification, backup pipeline, and administration"),

    // Left User & System Roles Only (no technical service actors)
    actor(135, 390, ["Store Owner"], 16),
    actor(135, 815, ["System", "Administrator"], 16),
    actor(135, 1055, ["Scheduled", "Automation"], 16),

    // Column 1 (x=545): Primary use cases (large readable 16px bold text)
    ellipse(545, 190, 200, 36, ["Sign In & Verify Account"], 16),
    ellipse(545, 280, 200, 36, ["Scan & Stage Notebook Page"], 16),
    ellipse(545, 370, 200, 36, ["Review & Confirm Ledger"], 16),
    ellipse(545, 460, 210, 36, ["Track Utang & Record Payments"], 16),
    ellipse(545, 550, 200, 36, ["Send Taglish Reminders"], 16),
    ellipse(545, 640, 200, 36, ["Query Ledger Assistant"], 16),
    ellipse(545, 730, 205, 36, ["View Summary & Export CSV"], 16),

    ellipse(545, 825, 205, 36, ["Inspect Read-Only Ledgers"], 16),
    ellipse(545, 915, 205, 36, ["Review Security Audit Logs"], 16),
    ellipse(545, 1005, 205, 36, ["Download Encrypted Backup"], 16),

    ellipse(545, 1110, 210, 36, ["Run Scheduled Backups", "& Demo Cleanup"], 15),

    // Column 2 (x=1080): <<extend>> and <<include>> use cases
    ellipse(1080, 280, 195, 36, ["Queue Offline Scan"], 16),
    ellipse(1080, 370, 205, 36, ["Verify Centavo Arithmetic"], 16),
    ellipse(1080, 1005, 205, 36, ["Step-Up Password Check"], 16),

    // Store Owner Associations (start from x=195 so lines clear "Store Owner" text completely)
    line([[195, 355], [345, 190]], { noArrow: true, strokeWidth: 1.8 }),
    line([[195, 365], [345, 280]], { noArrow: true, strokeWidth: 1.8 }),
    line([[195, 375], [345, 370]], { noArrow: true, strokeWidth: 1.8 }),
    line([[195, 385], [335, 460]], { noArrow: true, strokeWidth: 1.8 }),
    line([[195, 395], [345, 550]], { noArrow: true, strokeWidth: 1.8 }),
    line([[195, 405], [345, 640]], { noArrow: true, strokeWidth: 1.8 }),
    line([[195, 415], [340, 730]], { noArrow: true, strokeWidth: 1.8 }),

    // System Administrator Associations
    line([[195, 810], [340, 825]], { noArrow: true, strokeWidth: 1.8 }),
    line([[195, 825], [340, 915]], { noArrow: true, strokeWidth: 1.8 }),
    line([[195, 840], [340, 1005]], { noArrow: true, strokeWidth: 1.8 }),

    // Scheduled Automation Association
    line([[195, 1060], [335, 1110]], { noArrow: true, strokeWidth: 1.8 }),

    // <<extend>> and <<include>> dashed arrows (14px bold labels)
    line([[885, 280], [745, 280]], {
      dashed: true,
      openArrow: true,
      strokeWidth: 1.8,
      label: "<<extend>>",
      labelX: 815,
      labelY: 266,
      labelSize: 14,
      boldLabel: true,
    }),
    line([[745, 370], [875, 370]], {
      dashed: true,
      openArrow: true,
      strokeWidth: 1.8,
      label: "<<include>>",
      labelX: 810,
      labelY: 356,
      labelSize: 14,
      boldLabel: true,
    }),
    line([[750, 1005], [875, 1005]], {
      dashed: true,
      openArrow: true,
      strokeWidth: 1.8,
      label: "<<include>>",
      labelX: 812,
      labelY: 991,
      labelSize: 14,
      boldLabel: true,
    }),
  ];
  return wrapSvg(W, H, parts.join("\n"));
}

/* 5. Cloud Deployment Architecture Diagram */
function buildCloudDeploymentArchitecture() {
  const W = 1660;
  const H = 1040;
  const parts = [
    header(
      W,
      "Talaan — Cloud Deployment Architecture Diagram",
      "Production and staging cloud topology across Vercel, Supabase, GitHub Actions, and external APIs"
    ),

    // Column 1: Client Edge & Source Control (x=35..315)
    zone(35, 95, 280, 900, "Client & Source Edge", "User browsers and Git repository"),
    box(55, 165, 240, 105, "Store Owner Browser", [
      "Mobile / Desktop Web App",
      "IndexedDB Offline Scan Queue",
      "Encrypted Session Cookies",
    ]),
    box(55, 305, 240, 105, "System Admin Browser", [
      "Read-Only Oversight Console",
      "Audit Log & Backup Viewer",
      "Step-Up Auth Verification",
    ]),
    box(55, 760, 240, 115, "GitHub Repository", [
      "Protected main & staging",
      "SQL Migrations & Source Code",
      "Vercel Git Webhook Trigger",
    ]),

    // Column 2 Top: Vercel Cloud (x=405..915, y=95..595)
    zone(405, 95, 510, 500, "Vercel Cloud Platform", "TLS 1.3 · Global Edge Network · Serverless Runtime"),
    box(430, 165, 460, 95, "Vercel CDN & Edge Proxy", [
      "Static Assets, CSP, HSTS & Same-Origin Guard",
      "Session Cookie Refresh & Route Access Control",
    ]),
    box(430, 290, 460, 155, "Next.js Serverless Runtime", [
      "Web App Rendering & Server Route Handlers",
      "Deterministic Centavo Ledger Engine & Hallucination Guard",
      "sharp Image Pre-Processor & Zod Validators",
      "AES-256-GCM PII, Photo & Backup Encryption",
    ]),
    box(430, 475, 460, 95, "Vercel Cron Scheduler", [
      "Daily Encrypted Backup Trigger (18:00 UTC)",
      "Daily Demo Tenant Cleanup Trigger (19:00 UTC)",
    ], { dashed: true }),

    // Column 2 Bottom: GitHub Actions (x=405..915, y=675..995)
    zone(405, 675, 510, 320, "GitHub Actions Cloud Runners", "Automated CI/CD & off-provider disaster recovery"),
    box(430, 745, 215, 195, "CI / CD Pipeline", [
      "Runs ESLint Checks",
      "Runs TypeScript Check",
      "Runs Vitest Suite",
      "Gates Staging & Main",
      "Triggers Vercel Deploy",
    ]),
    box(675, 745, 215, 195, "Off-Provider Backup", [
      "Daily 02:00 AM PHT",
      "Monthly Full + Daily Diff",
      "Self-Verifies Checksums",
      "Uploads 60-Day",
      "Encrypted Artifacts",
    ], { dashed: true }),

    // Column 3 Top: Supabase Cloud (x=1005..1625, y=95..595)
    zone(1005, 95, 620, 500, "Supabase Cloud Platform", "Managed identity, tenant-isolated database & private storage"),
    box(1035, 165, 560, 95, "Supabase Auth Service", [
      "Email/Password Auth, OTP Verification & Recovery Links",
      "JWT Issuance & Admin Role Metadata Claims",
    ]),
    box(1035, 290, 560, 155, "Managed PostgreSQL Database", [
      "Stores, Customers, Catalog Items, Pages, Entries & Audit Logs",
      "FORCE Row-Level Security (owner_id Isolation)",
      "Atomic Ledger Confirm RPC, Sliding Rate Limits & Triggers",
    ]),
    box(1035, 475, 560, 95, "Private Object Storage", [
      "Notebook Photos Bucket (AES-256-GCM .enc Blobs)",
      "System Backups Bucket (Service-Role Only · TLBK Archives)",
    ]),

    // Column 3 Bottom: External Cloud Services (x=1005..1625, y=675..995)
    zone(1005, 675, 620, 320, "External Cloud Services", "SSRF-allowlisted outbound HTTPS & TLS relays"),
    box(1035, 745, 560, 100, "Google Gemini API", [
      "gemini-3.1-flash-lite Primary · gemini-2.5-flash Automatic Failover",
      "Multimodal Notebook Extraction, Drafts & Assistant Synthesis",
    ]),
    box(1035, 875, 265, 95, "Brevo SMTP Relay", [
      "HTML E-Resibo Receipt Emails",
      "Transactional Auth Delivery",
    ]),
    box(1330, 875, 265, 95, "SMS API PH Gateway", [
      "Automated Taglish Reminders",
      "Rate-Limited SMS Dispatch",
    ]),

    // Client -> Vercel CDN
    line([[295, 212], [430, 212]], { label: "HTTPS", labelX: 362, labelY: 202, boldLabel: true }),
    line([[295, 357], [362, 357], [362, 232], [430, 232]]),

    // CDN -> Next.js -> Cron internal Vercel flow
    line([[660, 260], [660, 290]]),
    line([[660, 475], [660, 445]]),

    // GitHub Repo -> GitHub Actions CI & Deploy -> Vercel Cloud (exits left side so title/subtitle never touched)
    line([[295, 845], [430, 845]], { label: "Push / PR", labelX: 362, labelY: 834, boldLabel: true }),
    line([[430, 785], [362, 785], [362, 535], [405, 535]], {
      dashed: true,
      label: "Deploy",
      labelX: 352,
      labelY: 642,
      anchor: "end",
      boldLabel: true,
    }),

    // Vercel Next.js <-> Supabase Auth, Postgres & Storage (clear vertical corridor x=915..1005)
    line([[890, 315], [952, 315], [952, 212], [1035, 212]], { biDirectional: true, label: "Auth", labelX: 980, labelY: 202 }),
    line([[890, 367], [1035, 367]], { biDirectional: true, label: "SQL / RPC", labelX: 974, labelY: 355 }),
    line([[890, 420], [952, 420], [952, 520], [1035, 520]], { biDirectional: true, label: "S3 API", labelX: 980, labelY: 508 }),

    // Vercel Next.js -> External Cloud Services
    line([[890, 395], [932, 395], [932, 635], [984, 635], [984, 795], [1035, 795]], {
      label: "HTTPS",
      labelX: 906,
      labelY: 625,
      boldLabel: true,
    }),
    line([[984, 795], [984, 922], [1035, 922]]),
    line([[984, 860], [1462, 860], [1462, 875]]),

    // Off-Provider Backup Runner -> Supabase Storage
    line([[890, 815], [964, 815], [964, 550], [1035, 550]], {
      dashed: true,
      label: ["Verify /", "Backup"],
      labelX: 956,
      labelY: 696,
      anchor: "end",
    }),
  ];
  return wrapSvg(W, H, parts.join("\n"));
}

const diagrams = [
  { name: "network-topology-security-boundary", build: buildNetworkTopology },
  { name: "software-component-flow", build: buildComponentFlow },
  { name: "high-level-architecture", build: buildHighLevelArchitecture },
  { name: "enterprise-use-case", build: buildEnterpriseUseCase },
  { name: "cloud-deployment-architecture", build: buildCloudDeploymentArchitecture },
];

for (const { name, build } of diagrams) {
  const svg = build();
  const svgPath = path.join(OUT_DIR, `${name}.svg`);
  const pngPath = path.join(OUT_DIR, `${name}.png`);
  fs.writeFileSync(svgPath, svg, "utf8");
  const buf = await sharp(Buffer.from(svg), { density: 144 }).png({ compressionLevel: 9 }).toBuffer();
  fs.writeFileSync(pngPath, buf);
  const meta = await sharp(pngPath).metadata();
  console.log(`${name}.png -> ${meta.width}x${meta.height} (${buf.length} bytes)`);
}

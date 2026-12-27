// AFundZ working application logic + external API adapters.

const STORAGE_KEY = "afundz_app_v2";
const DAY_MS = 24 * 60 * 60 * 1000;

// Ganti URL di bawah ini dengan URL Cloudflare Worker kamu
const MUTASI_API_URL = "https://lively-credit-65aa.regan-rundi302.workers.dev";

// Mengubah file PDF atau foto mutasi menjadi base64 untuk dikirim ke Worker API
async function prepareMutasiPayload(file) {
  const buf = await file.arrayBuffer();
  let binary = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.byteLength; i++)
    binary += String.fromCharCode(bytes[i]);
  return {
    base64Data: btoa(binary),
    mimeType:
      file.type ||
      (file.name.toLowerCase().endsWith(".pdf")
        ? "application/pdf"
        : "image/jpeg"),
  };
}

// ============================================================================
// EXTERNAL SERVICE ADAPTERS (Swap these methods when connecting real APIs)
// ============================================================================
const AFZ_SERVICES = {
  // 1. Receipt OCR Scanner (Connect Tesseract.js or Gemini Vision endpoint)
  async scanReceiptFile(file) {
    await new Promise((r) => setTimeout(r, 400));
    const lower = file.name.toLowerCase();
    if (lower.includes("kopi") || lower.includes("kenangan")) {
      return {
        merchant: "KOPI KENANGAN",
        amount: 18000,
        date: todayDateStr(),
        time: "14:02",
        note: "Es Kopi Susu",
      };
    }
    const cleanName = file.name
      .replace(/\.[^.]+$/, "")
      .replace(/[-_]+/g, " ")
      .trim();
    return {
      merchant: cleanName ? cleanName.slice(0, 28) : "Struk Kantin",
      amount: 14000,
      date: todayDateStr(),
      time: nowTimeStr(),
      note: "Hasil scan struk",
    };
  },

  // 2. AI Itemized Receipt Parser for Split-Bill (Connect Vision LLM endpoint)
  async parseSplitReceipt(file) {
    await new Promise((r) => setTimeout(r, 450));
    return {
      items: [
        {
          id: "it-" + Date.now() + "-1",
          name: "Matcha Latte",
          price: 28000,
          owners: ["p-host"],
        },
        {
          id: "it-" + Date.now() + "-2",
          name: "Chicken Katsu Bowl",
          price: 38000,
          owners: ["p-raka"],
        },
        {
          id: "it-" + Date.now() + "-3",
          name: "Kentang Goreng (Share)",
          price: 24000,
          owners: ["p-host", "p-raka", "p-dina"],
        },
      ],
      tax: 9000,
    };
  },

  // 3A. BCA Mutasi AI Multimodal Parser (PDF / Screenshot via Cloudflare Worker + Gemini)
  async parseBcaMutasiFromFile(file) {
    const payload = await prepareMutasiPayload(file);
    const res = await fetch(MUTASI_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} dari Worker API`);
    const { transactions = [] } = await res.json();
    return transactions.map((tx) => ({
      date: tx.date || todayDateStr(),
      time: "12:00",
      merchant: tx.merchant || "Mutasi BCA",
      note: tx.note || "Arsip mutasi BCA",
      amount: Number(tx.amount) || 0,
      flow: tx.flow === "IN" ? "IN" : "OUT",
      source: "BCA",
    }));
  },

  // 3B. BCA Mutasi Plain-Text Fallback Parser (for pasted text or .csv)
  parseBcaMutasi(rawText) {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed = [];

    for (const line of lines) {
      const parts = line.split(/[|;\t]+/).map((p) => p.trim());
      if (parts.length >= 3) {
        const dateMatch = parts[0].match(/\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/);
        const amountNum = Number(
          (
            parts.find((p) => /\d{3,}/.test(p) && !p.includes("/")) || ""
          ).replace(/\D/g, ""),
        );
        const isCredit = /\bCR\b/i.test(line);
        const desc = parts[1] || "Mutasi BCA";
        if (amountNum > 0) {
          parsed.push({
            date: dateMatch ? dateMatch[0] : todayDateStr(),
            time: "12:00",
            merchant: desc.slice(0, 36),
            amount: amountNum,
            flow: isCredit ? "IN" : "OUT",
            source: "BCA",
            note: "Arsip mutasi BCA",
          });
        }
      }
    }
    return parsed;
  },

  // 4. Midtrans Sandbox Individual QRIS Generator (Connect POST /api/split/qris)
  async createIndividualQris(friendsWithTotals) {
    await new Promise((r) => setTimeout(r, 250));
    return friendsWithTotals.map((f) => ({
      ...f,
      qrisPayload: `00020101021226580014ID.CO.MIDTRANS.WWW0215AFUNDZ-${f.id}-${f.total}5802ID5906AFUNDZ6304`,
    }));
  },

  // 5. C.ai-Style AI Coach (Reads live budget + transaction notes; behavioral nudges only)
  async askCoach(question, character, ctx) {
    await new Promise((r) => setTimeout(r, 220));
    const q = question.toLowerCase();
    const safe = rupiah(ctx.safe);
    const limit = rupiah(ctx.limit);
    const spent = rupiah(ctx.spent);

    const notedTxs = ctx.transactions.filter((t) => t.note && t.note.trim());
    const latestNote = notedTxs.length
      ? `"${notedTxs[0].note}" (${notedTxs[0].merchant})`
      : "";
    const noteComment = latestNote
      ? ` Dari catatanmu, tadi kamu habis beli ${latestNote}.`
      : "";

    const isTight =
      ctx.safe < 15000 || q.includes("limit") || q.includes("jebol");
    const isGoal =
      q.includes("konser") || q.includes("target") || q.includes("nabung");

    if (character.id === "pelatih") {
      if (isGoal)
        return `Fokus target konser: terkumpul ${rupiah(ctx.goalSaved)} dari ${rupiah(ctx.goalTarget)}. Sisihkan receh harianmu sekarang.`;
      if (isTight)
        return `Peringatan disiplin! Sisa anggaran tinggal ${safe} dari ${limit}.${noteComment} Tahan pengeluaran non-esensial sampai besok.`;
      return `Laporan terkendali: terpakai ${spent}, sisa aman ${safe} dari limit ${limit}.${noteComment} Pertahankan ritme hematmu.`;
    }

    if (character.id === "senpai") {
      if (isGoal)
        return `Yo, tabungan konsermu udah jalan ${rupiah(ctx.goalSaved)} nih. Pelan-pelan asal konsisten pasti nyampe.`;
      if (isTight)
        return `Waduh, sisa budgetmu tinggal ${safe} dari ${limit}.${noteComment} Santai dulu jajan beratnya biar nggak tekor.`;
      return `Aman kok, baru keluar ${spent} dan masih sisa ${safe}.${noteComment} Bawa santai aja hari ini.`;
    }

    if (character.id !== "bestie") {
      return `[${character.name}] ${character.greeting} Sisa Safe-to-Spend kamu hari ini ${safe} dari limit ${limit}.${noteComment} Ingat pelan-pelan jaga kebiasaan jajan harianmu ya!`;
    }

    if (isGoal)
      return `Semangat! Tabungan konsermu udah ${rupiah(ctx.goalSaved)} dari ${rupiah(ctx.goalTarget)}. Dikit lagi tembus!`;
    if (isTight)
      return `Hati-hati ya Regan, sisa jatahmu tinggal ${safe} dari limit ${limit}.${noteComment} Tahan jajan dulu sampai besok yuk!`;
    return `Aman banget! Dari limit ${limit}, baru kepakai ${spent} dan sisa ${safe}.${noteComment} Masih aman buat jajan ringan!`;
  },

  // 6. Weekly 7-Day Mutasi Reminder (Web Notification + Capacitor LocalNotifications hook)
  async schedule7DayBcaReminder(enabled) {
    if (!enabled) return;
    const sevenDaysMs = 7 * DAY_MS;
    const triggerAt = new Date(Date.now() + sevenDaysMs);

    if (window.Capacitor?.Plugins?.LocalNotifications) {
      const { LocalNotifications } = window.Capacitor.Plugins;
      await LocalNotifications.requestPermissions();
      await LocalNotifications.schedule({
        notifications: [
          {
            id: 707,
            title: "Waktunya Kirim Mutasi BCA!",
            body: "Sudah 7 hari nih—import mutasi rekeningmu ke AFundZ sebelum terhapus dari m-BCA.",
            schedule: { at: triggerAt, every: "week" },
          },
        ],
      });
      return;
    }

    if ("Notification" in window && Notification.permission === "default") {
      await Notification.requestPermission();
    }
  },
};

// ============================================================================
// HELPERS & DATES
// ============================================================================
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const NBSP = "\u00a0";
const rupiah = (n) =>
  "Rp" + NBSP + String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ".");
const short = (n) =>
  "Rp" + NBSP + String(Math.round(n / 100) / 10).replace(".", ",") + "k";
const digits = (text) => Number(String(text).replace(/\D/g, ""));

function todayDateStr() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function nowTimeStr() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

let toastTimer = null;
function showToast(msg) {
  const el = $("#toast-pill");
  el.textContent = msg;
  el.classList.add("is-shown");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-shown"), 2600);
}

// ============================================================================
// STATE & PERSISTENCE (With Daily Auto-Delete Chat & 7-Day BCA Timer)
// ============================================================================
const DEFAULT_CHARACTERS = [
  {
    id: "bestie",
    name: "Bestie Suportif",
    prompt:
      "Teman akrab Gen Z Jakarta yang suportif, hangat, dan bantu ngingetin batas jajan harian tanpa menggurui.",
    greeting:
      "Halo, Regan! Jajan hari ini masih terkendali. Mau cek sisa budget?",
  },
  {
    id: "pelatih",
    name: "Pelatih Disiplin",
    prompt:
      "Pelatih kebiasaan finansial harian yang tegas, singkat, dan fokus menjaga hardcap harian.",
    greeting:
      "Regan, siap laporan! Kita jaga pengeluaran hari ini tetap di bawah batas.",
  },
  {
    id: "senpai",
    name: "Chill Senpai",
    prompt:
      "Kakak tingkat santai yang kasih sudut pandang realistis soal uang jajan dan target tabungan.",
    greeting: "Yo, Regan. Santai aja, yuk cek sisa uang jajanmu hari ini.",
  },
];

const DEFAULT_STATE = {
  limit: 50000,
  spent: 18000,
  saved: 14000,
  goalSaved: 64000,
  goalTarget: 100000,
  goalDays: 18,
  role: "Student",
  flow: "OUT",
  splitMode: "ai",
  splitManualTotal: 75000,
  splitTax: 6500,
  activeQrisFriendId: "p-raka",
  lastBcaImport: Date.now() - 6 * DAY_MS,
  bcaReminderEnabled: true,
  splitPeople: [
    {
      id: "p-host",
      name: "Kamu (Host)",
      initials: "R",
      badge: "is-green",
      isHost: true,
      paid: true,
    },
    {
      id: "p-raka",
      name: "Raka",
      initials: "Rk",
      badge: "is-teal",
      isHost: false,
      paid: true,
    },
    {
      id: "p-dina",
      name: "Dina",
      initials: "D",
      badge: "is-gold",
      isHost: false,
      paid: false,
    },
  ],
  splitItems: [
    {
      id: "item-1",
      name: "Es Kopi Susu × 2",
      price: 36000,
      owners: ["p-host", "p-raka"],
    },
    {
      id: "item-2",
      name: "Roti Bakar Cokelat",
      price: 24000,
      owners: ["p-raka", "p-dina"],
    },
    { id: "item-3", name: "Air Mineral", price: 15000, owners: ["p-dina"] },
  ],
  transactions: [
    {
      id: "tx-1",
      merchant: "Kopi Kenangan Rawamangun",
      amount: 18000,
      flow: "OUT",
      source: "BCA",
      date: todayDateStr(),
      time: "14:04",
      note: "Es kopi susu sebelum les",
    },
    {
      id: "tx-2",
      merchant: "Kantin Sekolah",
      amount: 15000,
      flow: "OUT",
      source: "OCR",
      date: "26/12/2026",
      time: "12:10",
      note: "Nasi ayam geprek + es teh",
    },
    {
      id: "tx-3",
      merchant: "Fotokopi Depan Sekolah",
      amount: 6000,
      flow: "OUT",
      source: "MANUAL",
      date: "25/12/2026",
      time: "15:20",
      note: "Print modul fisika",
    },
    {
      id: "tx-4",
      merchant: "Uang Saku Mingguan",
      amount: 250000,
      flow: "IN",
      source: "BCA",
      date: "22/12/2026",
      time: "06:30",
      note: "Transfer uang saku mingguan",
    },
  ],
  characters: structuredClone(DEFAULT_CHARACTERS),
  activeCharacterId: "bestie",
  chatDate: todayDateStr(),
  messages: [
    {
      who: "ai",
      text: "Halo, Regan! Jajan hari ini baru Rp\u00a018.000 (Es kopi susu sebelum les) di Kopi Kenangan Rawamangun. Santai, masih aman.",
    },
  ],
  limitLogs: [
    { label: "Rabu lewat limit", detail: "Rp\u00a056.000" },
    { label: "Limit naik 14 Des", detail: "Rp\u00a045.000 ke Rp\u00a050.000" },
  ],
  nextLimit: 0,
  pending: null,
  pendingMerge: null,
  editingTxId: null,
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const loaded = raw
      ? { ...structuredClone(DEFAULT_STATE), ...JSON.parse(raw) }
      : structuredClone(DEFAULT_STATE);
    loaded.pending = null;
    loaded.pendingMerge = null;
    loaded.editingTxId = null;

    const today = todayDateStr();
    if (loaded.chatDate !== today) {
      const char =
        (loaded.characters || DEFAULT_CHARACTERS).find(
          (c) => c.id === loaded.activeCharacterId,
        ) || DEFAULT_CHARACTERS[0];
      loaded.chatDate = today;
      loaded.messages = [{ who: "ai", text: char.greeting }];
    }
    return loaded;
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState() {
  const { pending, pendingMerge, editingTxId, ...serializable } = state;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
}

const state = loadState();
const safeToSpend = () => Math.max(0, state.limit - state.spent);

// ============================================================================
// 01 HOME: NUMBERS, MOOD, STREAK & GOAL
// ============================================================================
const MOODS = {
  HAPPY: { line: "Jajanmu aman. Pertahankan!", pill: "ON TRACK" },
  NEUTRAL: { line: "Sisa menipis. Pelan-pelan.", pill: "MENIPIS" },
  SAD: { line: "Limit jebol. Atur lagi, yuk.", pill: "LEWAT" },
};

function setMood(mood) {
  $("#pane-pulse").dataset.mood = mood;
  $(".mood-line").textContent = MOODS[mood].line;
  $(".mood-pill").textContent = MOODS[mood].pill;
}

function refreshNumbers() {
  const todayOk = state.spent <= state.limit;
  const okCount = 5 + (todayOk ? 1 : 0);
  const pct = Math.min(
    100,
    Math.round((state.goalSaved / state.goalTarget) * 100),
  );
  const dailyNeed = Math.max(
    0,
    Math.ceil(
      (state.goalTarget - state.goalSaved) / Math.max(1, state.goalDays),
    ),
  );

  const text = {
    "safe-short": short(safeToSpend()),
    "limit-short": short(state.limit),
    limit: rupiah(state.limit),
    spent: rupiah(state.spent),
    saved: "+" + rupiah(state.saved),
    "streak-ratio": `${okCount}/7 aman`,
    "streak-num": `${okCount}/7`,
    "goal-days": String(state.goalDays),
    "goal-saved": rupiah(state.goalSaved),
    "goal-target": rupiah(state.goalTarget),
    "goal-pct": pct + "%",
    "goal-daily": rupiah(dailyNeed),
  };

  $$("[data-show]").forEach((el) => {
    el.textContent = text[el.dataset.show];
  });
  $("#goal-fill").style.width = pct + "%";
  $("#goal-track").setAttribute("aria-valuenow", pct);
  $("#today-streak").classList.toggle("day-over", !todayOk);

  const isParent = state.role === "Parent";
  $("#wali-lock-title").textContent = isParent ? "Unlocked" : "Locked";
  $("#wali-lock-sub").textContent = isParent ? "Mode Parent" : "Mode Student";

  setMood(
    !todayOk || safeToSpend() === 0
      ? "SAD"
      : safeToSpend() < 15000
        ? "NEUTRAL"
        : "HAPPY",
  );
}

$(".vibe-banner").addEventListener("click", () => {
  const names = Object.keys(MOODS);
  setMood(
    names[(names.indexOf($("#pane-pulse").dataset.mood) + 1) % names.length],
  );
});

$("#goal-boost").addEventListener("click", () => {
  if (state.goalSaved >= state.goalTarget) {
    showToast("Target konser sudah 100% tercapai!");
    return;
  }
  state.goalSaved = Math.min(state.goalTarget, state.goalSaved + 5000);
  state.saved += 5000;
  saveState();
  refreshNumbers();
  showToast("+Rp 5.000 masuk ke tabungan konser");
});

// ============================================================================
// NAVIGATION & PILL SWITCHES
// ============================================================================
function openPane(id) {
  $$(".pane").forEach((pane) => {
    pane.classList.toggle("is-open", pane.id === id);
    pane.inert = pane.id !== id;
  });
  $$(".dock-tab").forEach((tab, i) => {
    const active = tab.dataset.goto === id;
    if (active) {
      tab.setAttribute("aria-current", "page");
      $(".dock-rail").style.setProperty("--tab", i);
    } else {
      tab.removeAttribute("aria-current");
    }
  });
  if (id === "pane-patungan") $("#pane-patungan").dataset.stage = "setup";
}

$$("[data-goto]").forEach((el) =>
  el.addEventListener("click", () => openPane(el.dataset.goto)),
);

const onPick = {
  role(value) {
    state.role = value;
    saveState();
    refreshNumbers();
  },
  flow(value) {
    state.flow = value;
  },
  feed(value) {
    $$("#feed-list li").forEach((row) => {
      row.hidden = value === "auto" && row.dataset.source === "MANUAL";
    });
  },
  split(value) {
    state.splitMode = value;
    $("#ai-items-box").hidden = value !== "ai";
    $("#manual-split-box").hidden = value !== "manual";
    $(".split-note").textContent =
      value === "manual"
        ? "Dibagi rata dari total manual"
        : "Itemized + pajak proporsional otomatis";
    renderSplit();
  },
};

function pick(name, value) {
  const box = $(`[data-switch="${name}"]`);
  if (!box) return;
  $$("button", box).forEach((button, i, all) => {
    const active = button.dataset.value === value;
    button.setAttribute("aria-pressed", active);
    if (active) {
      box.style.setProperty("--at", i);
      box.style.setProperty("--of", all.length);
    }
  });
  onPick[name](value);
}

$$(".pill-switch").forEach((box) =>
  box.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button) pick(box.dataset.switch, button.dataset.value);
  }),
);

// ============================================================================
// 06 HITL & FEATURE DRAWERS
// ============================================================================
let openedFrom = null;
function openGate(id) {
  openedFrom = document.activeElement;
  $(".gate-curtain").classList.add("is-open");
  $$(".strip-top, .pane-stage, .dock-rail").forEach((el) => {
    el.inert = true;
  });
  const gate = $("#" + id);
  gate.inert = false;
  gate.classList.add("is-open");
  gate.focus({ preventScroll: true });
}

function closeGate() {
  $(".gate-curtain").classList.remove("is-open");
  $$(".gate-drawer").forEach((gate) => {
    gate.classList.remove("is-open");
    gate.inert = true;
  });
  $$(".strip-top, .pane-stage, .dock-rail").forEach((el) => {
    el.inert = false;
  });
  state.pending = null;
  if (openedFrom) openedFrom.focus({ preventScroll: true });
}

$$("[data-close]").forEach((el) => el.addEventListener("click", closeGate));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeGate();
});

// ============================================================================
// 02 TRACKER: NOTES, DETAIL DRAWER, OCR UPLOAD & BCA MUTASI VAULT + 7-DAY REMINDER
// ============================================================================
function updateBcaReminderUI() {
  const daysElapsed = Math.max(
    0,
    Math.floor((Date.now() - state.lastBcaImport) / DAY_MS),
  );
  const daysLeft = Math.max(0, 7 - daysElapsed);
  const isOverdue = daysElapsed >= 7;
  const isDueSoon = daysElapsed >= 5;

  $("#tracker-bca-status").textContent = isOverdue
    ? `Lewat ${daysElapsed} hari! Segera kirim mutasi BCA`
    : `Update BCA: ${daysElapsed} hari lalu (sisa ${daysLeft} hari)`;
  $("#toggle-bca-notif").textContent =
    `Notif 7 Hari: ${state.bcaReminderEnabled ? "ON" : "OFF"}`;

  const banner = $("#home-bca-banner");
  banner.hidden = !isDueSoon;
  banner.classList.toggle("is-overdue", isOverdue);

  if (isOverdue) {
    $("#home-bca-badge").textContent = "JATUH TEMPO 7 HARI";
    $("#home-bca-days").textContent = `${daysElapsed} hari lalu`;
    $("#home-bca-title").textContent = "Kirim Mutasi BCA Sekarang!";
    $("#home-bca-desc").textContent =
      "Mutasi lama di m-BCA mulai hilang setelah 7 hari. Upload sekarang supaya arsipmu tetap lengkap.";
  } else if (isDueSoon) {
    $("#home-bca-badge").textContent = "PENGINGAT 7 HARI";
    $("#home-bca-days").textContent = `Sisa ${daysLeft} hari`;
    $("#home-bca-title").textContent = "Waktunya Simpan Mutasi BCA";
    $("#home-bca-desc").textContent =
      `Tinggal ${daysLeft} hari sebelum mutasi mingguanmu terhapus otomatis di m-BCA.`;
  }
}

$("#home-bca-action").addEventListener("click", () => {
  openPane("pane-struk");
  $("#bca-raw-text").value = "";
  openGate("gate-bca");
});

$("#toggle-bca-notif").addEventListener("click", async () => {
  state.bcaReminderEnabled = !state.bcaReminderEnabled;
  saveState();
  updateBcaReminderUI();
  if (state.bcaReminderEnabled) {
    await AFZ_SERVICES.schedule7DayBcaReminder(true);
    showToast("Pengingat otomatis tiap 7 hari aktif");
  } else {
    showToast("Pengingat 7 hari dimatikan");
  }
});

$("#sim-7days-btn").addEventListener("click", () => {
  state.lastBcaImport = Date.now() - 7 * DAY_MS;
  saveState();
  updateBcaReminderUI();
  openPane("pane-pulse");
  showToast("Simulasi 7 hari: pengingat muncul di Home!");
});

function renderFeed() {
  const list = $("#feed-list");
  list.innerHTML = "";
  state.transactions.forEach((tx) => {
    const li = document.createElement("li");
    li.dataset.source = tx.source;
    li.dataset.txId = tx.id;
    li.innerHTML = `
      <p class="tx-merchant"></p>
      <p class="tx-note-preview quiet" ${tx.note ? "" : "hidden"}></p>
      <div class="spread">
        <span class="feed-source"><span class="status-pill"></span><time class="type-label quiet"></time></span>
        <strong class="feed-amount ${tx.flow === "IN" ? "is-in" : "is-out"}"></strong>
      </div>`;
    $(".tx-merchant", li).textContent = tx.merchant;
    if (tx.note) $(".tx-note-preview", li).textContent = tx.note;
    $(".status-pill", li).textContent = tx.source;
    $("time", li).textContent = `${tx.date} • ${tx.time}`;
    $(".feed-amount", li).textContent =
      (tx.flow === "IN" ? "+" : "-") + rupiah(tx.amount);
    list.append(li);
  });
  $("#feed-count").textContent = `${state.transactions.length} catatan`;
}

$("#feed-list").addEventListener("click", (event) => {
  const li = event.target.closest("li[data-tx-id]");
  if (!li) return;
  const tx = state.transactions.find((t) => t.id === li.dataset.txId);
  if (!tx) return;
  state.editingTxId = tx.id;
  $("#tx-detail-header").textContent =
    `${tx.merchant} • ${(tx.flow === "IN" ? "+" : "-") + rupiah(tx.amount)}`;
  $("#tx-note-input").value = tx.note || "";
  $("#tx-date-input").value = tx.date || todayDateStr();
  $("#tx-time-input").value = tx.time || nowTimeStr();
  openGate("gate-tx");
});

$("#gate-tx").addEventListener("submit", (event) => {
  event.preventDefault();
  const tx = state.transactions.find((t) => t.id === state.editingTxId);
  if (tx) {
    tx.note = $("#tx-note-input").value.trim();
    tx.date = $("#tx-date-input").value.trim() || tx.date;
    tx.time = $("#tx-time-input").value.trim() || tx.time;
    saveState();
    renderFeed();
    showToast("Catatan transaksi diperbarui");
  }
  closeGate();
});

function addTransaction(
  merchant,
  amount,
  flow,
  source = "MANUAL",
  note = "",
  date = todayDateStr(),
  time = nowTimeStr(),
) {
  state.transactions.unshift({
    id: "tx-" + Date.now() + Math.random().toString(36).slice(2, 5),
    merchant,
    amount,
    flow,
    source,
    date,
    time,
    note,
  });
  if (date === todayDateStr()) {
    if (flow === "OUT") state.spent += amount;
    else state.saved += amount;
  }
  saveState();
  renderFeed();
  pick("feed", "all");
  refreshNumbers();
}

function importParsedBcaRows(rows) {
  let added = 0;
  let skipped = 0;

  rows.forEach((row) => {
    const exists = state.transactions.some(
      (tx) =>
        tx.date === row.date &&
        tx.amount === row.amount &&
        tx.merchant.toLowerCase().slice(0, 10) ===
          row.merchant.toLowerCase().slice(0, 10),
    );
    if (exists) {
      skipped += 1;
    } else {
      addTransaction(
        row.merchant,
        row.amount,
        row.flow,
        "BCA",
        row.note,
        row.date,
        row.time,
      );
      added += 1;
    }
  });

  state.lastBcaImport = Date.now();
  saveState();
  updateBcaReminderUI();
  if (state.bcaReminderEnabled) AFZ_SERVICES.schedule7DayBcaReminder(true);
  closeGate();
  showToast(`BCA: ${added} baru disimpan, ${skipped} duplikat dilewati`);
}

function findDuplicate(merchant, amount) {
  const norm = merchant.toLowerCase().replace(/[^a-z0-9]/g, "");
  return state.transactions.find((tx) => {
    const txNorm = tx.merchant.toLowerCase().replace(/[^a-z0-9]/g, "");
    return (
      tx.amount === amount &&
      (txNorm.includes(norm.slice(0, 8)) || norm.includes(txNorm.slice(0, 8)))
    );
  });
}

function openMergeGate(existingTx, incoming, score = 0.92) {
  state.pendingMerge = { existingId: existingTx.id, incoming };
  $("#merge-api-name").textContent = existingTx.merchant;
  $("#merge-api-amt").textContent = rupiah(existingTx.amount);
  $("#merge-api-time").textContent = existingTx.time;
  $("#merge-ocr-name").textContent = incoming.merchant;
  $("#merge-ocr-amt").textContent = rupiah(incoming.amount);
  $("#merge-ocr-time").textContent = incoming.time;
  $("#merge-score-text").textContent = `MatchScore: ${score.toFixed(2)}`;
  $("#merge-score-bar").style.width = Math.round(score * 100) + "%";
  openGate("gate-01");
}

$("#approve-merge").addEventListener("click", () => {
  if (state.pendingMerge) {
    const target = state.transactions.find(
      (t) => t.id === state.pendingMerge.existingId,
    );
    if (target) {
      target.source = "API+OCR";
      if (!target.note && state.pendingMerge.incoming.note)
        target.note = state.pendingMerge.incoming.note;
    }
    state.pendingMerge = null;
    saveState();
    renderFeed();
    showToast("Struk digabung! Saldo cuma dipotong 1×");
  }
  closeGate();
});

$("#ocr-trigger").addEventListener("click", () => $("#ocr-file").click());
$("#ocr-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  $("#ocr-status").textContent = "Membaca struk...";
  const parsed = await AFZ_SERVICES.scanReceiptFile(file);
  $("#ocr-status").textContent =
    `Terbaca: ${parsed.merchant} (${rupiah(parsed.amount)})`;
  event.target.value = "";

  const dup = findDuplicate(parsed.merchant, parsed.amount);
  if (dup) {
    openMergeGate(dup, parsed, 0.92);
  } else {
    $("#entry-merchant").value = parsed.merchant;
    $("#entry-amount").value = rupiah(parsed.amount);
    $("#entry-note").value = parsed.note || "";
    pick("flow", "OUT");
    showToast("Nominal & catatan terisi di form bawah");
  }
});

$("#open-bca-import").addEventListener("click", () => {
  $("#bca-raw-text").value = "";
  openGate("gate-bca");
});

$("#pick-bca-file").addEventListener("click", () =>
  $("#bca-file-input").click(),
);
$("#bca-file-input").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";

  // Plain text / CSV files populate the textarea for review
  if (file.type === "text/plain" || file.name.toLowerCase().endsWith(".csv")) {
    $("#bca-raw-text").value = await file.text();
    return;
  }

  // PDFs & screenshots go directly to the Cloudflare Worker + Gemini AI parser
  try {
    showToast("AI sedang membaca mutasi BCA...");
    const rows = await AFZ_SERVICES.parseBcaMutasiFromFile(file);
    importParsedBcaRows(rows);
  } catch (err) {
    showToast("Gagal membaca mutasi: " + err.message);
  }
});

$("#fill-bca-sample").addEventListener("click", () => {
  $("#bca-raw-text").value = [
    `${todayDateStr()} | KOPI KENANGAN RAWAMANGUN | 18000 | DB`,
    `24/12/2026 | GRAMEDIA MATRAMAN | 42000 | DB`,
    `20/12/2026 | UANG SAKU TAMBAHAN | 100000 | CR`,
  ].join("\n");
});

$("#gate-bca").addEventListener("submit", (event) => {
  event.preventDefault();
  const raw = $("#bca-raw-text").value.trim();
  if (!raw) return;

  const rows = AFZ_SERVICES.parseBcaMutasi(raw);
  importParsedBcaRows(rows);
});

function askOverride(amount, onApprove) {
  $("#over-total").textContent = rupiah(state.spent + amount);
  $("#over-by").textContent = rupiah(state.spent + amount - state.limit);
  $("#over-new").textContent = rupiah(amount);
  $("#reason-input").value = "";
  $(".reason-field").classList.remove("is-missing");
  $("#reason-hint").textContent = "Wajib diisi";
  openGate("gate-03");
  state.pending = onApprove;
}

$("#test-hardcap").addEventListener("click", () => {
  const testAmount = Math.max(45000, safeToSpend() + 13000);
  askOverride(testAmount, () => {
    addTransaction(
      "Darurat (Uji Hardcap)",
      testAmount,
      "OUT",
      "MANUAL",
      "Simulasi darurat",
    );
    showToast("Override darurat dicatat");
  });
});

$("#gate-03").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!$("#reason-input").value.trim()) {
    $(".reason-field").classList.add("is-missing");
    $("#reason-hint").textContent = "Tulis alasannya dulu";
    $("#reason-input").focus({ preventScroll: true });
    return;
  }
  const approved = state.pending;
  closeGate();
  if (approved) approved();
});

$("#manual-entry").addEventListener("submit", (event) => {
  event.preventDefault();
  const merchant = $("#entry-merchant").value.trim();
  const amount = digits($("#entry-amount").value);
  const note = $("#entry-note").value.trim();
  const flow = state.flow;
  if (!merchant) {
    $("#entry-merchant").focus();
    return;
  }
  if (!amount) {
    $("#entry-amount").focus();
    return;
  }

  const save = () => {
    addTransaction(merchant, amount, flow, "MANUAL", note);
    $("#manual-entry").reset();
    showToast("Catatan tersimpan");
  };
  if (flow === "OUT" && state.spent + amount > state.limit)
    askOverride(amount, save);
  else save();
});

["#entry-amount", "#limit-input", "#split-tax-input"].forEach((selector) =>
  $(selector).addEventListener("input", (event) => {
    const n = digits(event.target.value);
    event.target.value = n ? rupiah(n) : "";
  }),
);

// ============================================================================
// 03 ITEMIZED SPLIT QRIS (SHARED ITEMS, PROPORTIONAL TAX, INDIVIDUAL QRIS)
// ============================================================================
const BADGE_CYCLE = ["is-green", "is-teal", "is-gold"];

function calculateSplitBreakdown() {
  const people = state.splitPeople;

  if (state.splitMode === "manual") {
    const shareEach = Math.round(state.splitManualTotal / people.length);
    return {
      grandTotal: state.splitManualTotal,
      rows: people.map((p) => ({
        ...p,
        subtotal: shareEach,
        taxShare: 0,
        total: shareEach,
      })),
    };
  }

  const subtotals = Object.fromEntries(people.map((p) => [p.id, 0]));
  let itemsTotal = 0;

  state.splitItems.forEach((item) => {
    itemsTotal += item.price;
    const validOwners = item.owners.filter((id) => subtotals[id] !== undefined);
    const activeOwners = validOwners.length ? validOwners : [people[0].id];
    const each = item.price / activeOwners.length;
    activeOwners.forEach((id) => {
      subtotals[id] += each;
    });
  });

  let allocatedTax = 0;
  const rows = people.map((p, idx) => {
    const sub = Math.round(subtotals[p.id]);
    let taxShare = 0;
    if (itemsTotal > 0 && state.splitTax > 0) {
      if (idx === people.length - 1) {
        taxShare = Math.max(0, state.splitTax - allocatedTax);
      } else {
        taxShare = Math.round((subtotals[p.id] / itemsTotal) * state.splitTax);
        allocatedTax += taxShare;
      }
    }
    return { ...p, subtotal: sub, taxShare, total: sub + taxShare };
  });

  return { grandTotal: itemsTotal + state.splitTax, rows };
}

function renderUniqueQrisSvg(seedString) {
  let hash = 2166136261;
  for (let i = 0; i < seedString.length; i++) {
    hash ^= seedString.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const size = 21;
  let rects = "";
  const isFinder = (r, c) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFinder(r, c)) continue;
      hash ^= hash << 13;
      hash ^= hash >>> 17;
      hash ^= hash << 5;
      if ((hash >>> 0) % 2 === 0) {
        rects += `<rect x="${c}" y="${r}" width="1" height="1"/>`;
      }
    }
  }
  const finder = (x, y) =>
    `<path fill-rule="evenodd" d="M${x} ${y}h7v7h-7Zm1 1v5h5v-5Zm1 1h3v3h-3Z"/>`;

  return `<svg viewBox="0 0 ${size} ${size}" fill="#18221D" shape-rendering="crispEdges" aria-hidden="true">
    ${finder(0, 0)}${finder(size - 7, 0)}${finder(0, size - 7)}${rects}
  </svg>`;
}

function renderSplit() {
  const { grandTotal, rows } = calculateSplitBreakdown();
  const friendsOnly = rows.filter((r) => !r.isHost);
  const paidFriends = friendsOnly.filter((r) => r.paid).length;
  const paidPct = friendsOnly.length
    ? Math.round((paidFriends / friendsOnly.length) * 100)
    : 100;

  $("#split-total-display").textContent = rupiah(grandTotal);
  $("#split-count-label").textContent =
    `Host dihitung tanpa QRIS • ${friendsOnly.length} teman ditagih`;
  $("#qris-pct-title").textContent = `${paidPct}% Lunas`;
  $("#qris-paid-summary").textContent =
    `${paidFriends} dari ${friendsOnly.length} teman sudah bayar QRIS`;
  $("#qris-progress-fill").style.width = paidPct + "%";

  const list = $("#split-people-list");
  list.innerHTML = "";
  rows.forEach((person) => {
    const row = document.createElement("div");
    row.className = "folder-person";
    const badgeClass = person.isHost
      ? "is-teal"
      : person.paid
        ? "is-green"
        : "is-amber";
    const badgeText = person.isHost
      ? "Host (Tanpa QR)"
      : person.paid
        ? "Lunas"
        : "Menunggu";
    row.innerHTML = `
      <svg class="folder-shape" viewBox="0 0 328 88" preserveAspectRatio="none" aria-hidden="true"><path d="M.75 20A19.250 19.250 0 0 1 20 .75H128c12 0 10 7.250 24 7.250H308a19.250 19.250 0 0 1 19.250 20V68A19.250 19.250 0 0 1 308 87.250H20A19.250 19.250 0 0 1 .75 68Z"/></svg>
      <span class="avatar ${person.badge}">${person.initials}</span>
      <span class="who">${person.name}</span>
      <strong class="share">${rupiah(person.total)}</strong>
      <span class="status-pill ${badgeClass} only-active">${badgeText}</span>`;
    list.append(row);
  });

  const editor = $("#receipt-items-editor");
  editor.innerHTML = "";
  state.splitItems.forEach((item) => {
    const row = document.createElement("div");
    row.className = "receipt-item-row";
    const chipsHtml = state.splitPeople
      .map((p) => {
        const active = item.owners.includes(p.id);
        return `<button type="button" class="owner-chip" data-item-id="${item.id}" data-person-id="${p.id}" aria-pressed="${active}" title="${p.name}">${p.initials}</button>`;
      })
      .join("");
    row.innerHTML = `
      <div class="item-meta">
        <strong>${item.name}</strong>
        <span class="type-label quiet">${rupiah(item.price)}</span>
      </div>
      <div class="item-owners">${chipsHtml}</div>`;
    editor.append(row);
  });

  if (friendsOnly.length) {
    if (!friendsOnly.some((f) => f.id === state.activeQrisFriendId)) {
      state.activeQrisFriendId = friendsOnly[0].id;
    }
    const tabsWrap = $("#qris-friend-tabs");
    tabsWrap.innerHTML = "";
    friendsOnly.forEach((f) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "qris-friend-tab";
      btn.setAttribute("aria-pressed", f.id === state.activeQrisFriendId);
      btn.textContent = `${f.name} (${f.paid ? "Lunas" : short(f.total)})`;
      btn.addEventListener("click", () => {
        state.activeQrisFriendId = f.id;
        renderSplit();
      });
      tabsWrap.append(btn);
    });

    const selectedFriend =
      friendsOnly.find((f) => f.id === state.activeQrisFriendId) ||
      friendsOnly[0];
    $("#qris-target-name").textContent = `QRIS ${selectedFriend.name}`;
    $("#qris-target-amt").textContent = rupiah(selectedFriend.total);
    $("#qris-order-tag").textContent = selectedFriend.paid
      ? "Sudah Lunas"
      : `Midtrans • ${selectedFriend.name}`;
    $("#dynamic-qris-wrap").innerHTML = renderUniqueQrisSvg(
      `${selectedFriend.id}-${selectedFriend.name}-${selectedFriend.total}`,
    );

    const nextUnpaid = friendsOnly.find((f) => !f.paid);
    $("#remind-btn").textContent = nextUnpaid
      ? `Simulasi ${nextUnpaid.name} Bayar`
      : "Semua Teman Lunas";
    $("#remind-btn").disabled = !nextUnpaid;
  }
}

$("#receipt-items-editor").addEventListener("click", (event) => {
  const chip = event.target.closest(".owner-chip");
  if (!chip) return;
  const item = state.splitItems.find((i) => i.id === chip.dataset.itemId);
  if (!item) return;
  const pid = chip.dataset.personId;
  if (item.owners.includes(pid)) {
    if (item.owners.length === 1) {
      showToast("Minimal 1 orang harus dipilih per item");
      return;
    }
    item.owners = item.owners.filter((id) => id !== pid);
  } else {
    item.owners.push(pid);
  }
  saveState();
  renderSplit();
});

$("#split-tax-input").addEventListener("input", (event) => {
  state.splitTax = digits(event.target.value);
  saveState();
  renderSplit();
});

$("#split-total-input").addEventListener("input", (event) => {
  const n = digits(event.target.value);
  event.target.value = n ? rupiah(n) : "";
  if (n >= 1000) {
    state.splitManualTotal = n;
    saveState();
    renderSplit();
  }
});

$("#scan-split-btn").addEventListener("click", () =>
  $("#split-ocr-file").click(),
);
$("#split-ocr-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  showToast("AI sedang memisahkan item & pajak...");
  const parsed = await AFZ_SERVICES.parseSplitReceipt(file);
  const validIds = new Set(state.splitPeople.map((p) => p.id));
  state.splitItems = parsed.items.map((it) => ({
    ...it,
    owners: it.owners.filter((id) => validIds.has(id)).length
      ? it.owners.filter((id) => validIds.has(id))
      : ["p-host"],
  }));
  state.splitTax = parsed.tax;
  $("#split-tax-input").value = rupiah(parsed.tax);
  event.target.value = "";
  saveState();
  renderSplit();
  showToast("Item struk berhasil dipisahkan!");
});

$("#toggle-friend-form").addEventListener("click", () => {
  const form = $("#friend-form");
  form.hidden = !form.hidden;
  if (!form.hidden) $("#friend-name-input").focus();
});

$("#friend-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("#friend-name-input").value.trim();
  if (!name) return;
  const initials = name.slice(0, 2);
  const badge = BADGE_CYCLE[state.splitPeople.length % BADGE_CYCLE.length];
  state.splitPeople.push({
    id: "p-" + Date.now(),
    name,
    initials,
    badge,
    isHost: false,
    paid: false,
  });
  $("#friend-name-input").value = "";
  $("#friend-form").hidden = true;
  saveState();
  renderSplit();
  showToast(`${name} ditambahkan ke patungan`);
});

$("#review-split-btn").addEventListener("click", () => {
  const { grandTotal, rows } = calculateSplitBreakdown();
  $("#gate-02-title").textContent = `Buat QRIS untuk ${rows.length - 1} teman?`;
  $("#gate-02-total").textContent = rupiah(grandTotal);
  $("#gate-02-sub").textContent =
    state.splitMode === "ai"
      ? `Termasuk pajak ${rupiah(state.splitTax)}`
      : "Pembagian rata manual";

  const breakdown = $("#gate-02-list");
  breakdown.innerHTML = "";
  rows.forEach((p) => {
    const row = document.createElement("div");
    row.className = "spread";
    row.innerHTML = `<span>${p.name} ${p.isHost ? "(Tanpa QR)" : ""}</span><span>${rupiah(p.total)}</span>`;
    breakdown.append(row);
  });
  openGate("gate-02");
});

$("#approve-qris").addEventListener("click", async () => {
  const { rows } = calculateSplitBreakdown();
  await AFZ_SERVICES.createIndividualQris(rows.filter((r) => !r.isHost));
  closeGate();
  $("#pane-patungan").dataset.stage = "active";
  $("#pane-patungan .deck-area").scrollTop = 0;
  renderSplit();
  showToast("QRIS unik tiap teman siap dipindai");
});

$("#remind-btn").addEventListener("click", () => {
  const next = state.splitPeople.find((p) => !p.isHost && !p.paid);
  if (!next) return;
  next.paid = true;
  state.activeQrisFriendId = next.id;
  saveState();
  renderSplit();
  showToast(`QRIS ${next.name} lunas!`);
});

// ============================================================================
// 04 C.AI-STYLE AI COACH (CUSTOM CHARACTERS, SHARE PROMPT & DAILY RESET)
// ============================================================================
function getActiveCharacter() {
  return (
    state.characters.find((c) => c.id === state.activeCharacterId) ||
    state.characters[0]
  );
}

function renderPersonas() {
  const strip = $("#persona-strip");
  strip.innerHTML = "";
  state.characters.forEach((char) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "persona-chip";
    btn.setAttribute("aria-pressed", char.id === state.activeCharacterId);
    btn.textContent = char.name;
    btn.addEventListener("click", () => {
      state.activeCharacterId = char.id;
      state.messages = [{ who: "ai", text: char.greeting }];
      saveState();
      renderPersonas();
      renderChat();
    });
    strip.append(btn);
  });
}

function renderChat() {
  const box = $("#chat-messages");
  box.innerHTML = "";
  state.messages.forEach((m) => {
    const p = document.createElement("p");
    p.className = m.who === "user" ? "bubble-user" : "bubble-ai";
    p.textContent = m.text;
    box.append(p);
  });
}

$("#open-char-creator").addEventListener("click", () => {
  $("#gate-char").reset();
  openGate("gate-char");
});

$("#gate-char").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("#char-name-input").value.trim();
  const prompt = $("#char-prompt-input").value.trim();
  const greeting = $("#char-greet-input").value.trim();
  if (!name || !prompt || !greeting) return;

  const newChar = { id: "char-" + Date.now(), name, prompt, greeting };
  state.characters.push(newChar);
  state.activeCharacterId = newChar.id;
  state.messages = [{ who: "ai", text: greeting }];
  saveState();
  renderPersonas();
  renderChat();
  closeGate();
  showToast(`Karakter "${name}" aktif!`);
});

$("#share-prompt-btn").addEventListener("click", async () => {
  const char = getActiveCharacter();
  const shareText = `AFundZ Character: ${char.name}\nPrompt: ${char.prompt}\nGreeting: ${char.greeting}`;
  try {
    await navigator.clipboard.writeText(shareText);
    showToast(`Prompt "${char.name}" disalin ke clipboard!`);
  } catch {
    showToast(`Prompt siap dibagikan: ${char.name}`);
  }
});

$("#marketplace-placeholder").addEventListener("click", () => {
  showToast("Marketplace prompt karakter gratis segera hadir!");
});

$("#reset-chat-btn").addEventListener("click", () => {
  const char = getActiveCharacter();
  state.chatDate = todayDateStr();
  state.messages = [{ who: "ai", text: char.greeting }];
  saveState();
  renderChat();
  showToast("Chat hari ini di-reset");
});

$("#ask-bar").addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = $("#ask-input").value.trim();
  if (!question) return;
  $("#ask-input").value = "";

  if (state.chatDate !== todayDateStr()) {
    state.chatDate = todayDateStr();
    state.messages = [];
  }

  state.messages.push({ who: "user", text: question });
  renderChat();
  $("#chat-feed").scrollTop = $("#chat-feed").scrollHeight;

  const reply = await AFZ_SERVICES.askCoach(question, getActiveCharacter(), {
    safe: safeToSpend(),
    limit: state.limit,
    spent: state.spent,
    goalSaved: state.goalSaved,
    goalTarget: state.goalTarget,
    transactions: state.transactions,
  });

  state.messages.push({ who: "ai", text: reply });
  saveState();
  renderChat();
  $("#chat-feed").scrollTop = $("#chat-feed").scrollHeight;
});

// ============================================================================
// 05 PARENT CONTROLS & AUDIT LOG
// ============================================================================
function renderLimitLog() {
  const box = $("#limit-log");
  box.innerHTML = "";
  state.limitLogs.forEach((item) => {
    const row = document.createElement("div");
    row.className = "spread";
    row.innerHTML = `<dt class="quiet"></dt><dd></dd>`;
    $("dt", row).textContent = item.label;
    $("dd", row).textContent = item.detail;
    box.append(row);
  });
}

$("#limit-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const next = digits($("#limit-input").value);
  const problem =
    next === state.limit
      ? "Ganti angkanya dulu, misalnya Rp 60.000."
      : next < 1000
        ? "Isi minimal Rp 1.000."
        : "";
  $("#limit-hint").textContent = problem;
  if (problem) {
    $("#limit-input").focus();
    return;
  }

  state.nextLimit = next;
  const isParent = state.role === "Parent";
  $("#limit-next").textContent = rupiah(next);
  $("#role-check").textContent = isParent ? "Peran cocok" : "Masih Student";
  $("#role-check").className =
    "status-pill " + (isParent ? "is-green" : "is-alert");
  $("#approve-limit").disabled = !isParent;
  openGate("gate-04");
});

$("#approve-limit").addEventListener("click", () => {
  const prev = state.limit;
  state.limit = state.nextLimit;
  state.limitLogs.unshift({
    label: "Limit diubah hari ini",
    detail: `${rupiah(prev)} ke ${rupiah(state.limit)}`,
  });
  $("#limit-input").value = rupiah(state.limit);
  saveState();
  renderLimitLog();
  refreshNumbers();
  closeGate();
  showToast("Limit harian baru dikunci");
});

// ============================================================================
// INITIALIZE ON LOAD
// ============================================================================
$$(".pill-switch").forEach((box) => {
  const initial =
    box.dataset.switch === "role"
      ? state.role
      : box.dataset.switch === "split"
        ? state.splitMode
        : $('[aria-pressed="true"]', box).dataset.value;
  pick(box.dataset.switch, initial);
});
$("#limit-input").value = rupiah(state.limit);
$("#split-tax-input").value = rupiah(state.splitTax);
renderFeed();
renderSplit();
renderPersonas();
renderChat();
renderLimitLog();
refreshNumbers();
updateBcaReminderUI();

import { db, auth, firebaseReady } from "./firebase.js";

import {
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp,
  runTransaction,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const $ = s => document.querySelector(s);
const ADMIN_UID = "eafNPIQL4RRd3XpsuWERt7I2Hdf1";
const MAX_PDF_SIZE_MB = 15;
const MAX_AVATAR_SIZE_MB = 3;
const DB_NAME = "forasti_pdf_vault";
const STORE_NAME = "pdfs";

const CORE_CATEGORIES = [
  "جواز السفر أو الهوية",
  "شهادة الميلاد",
  "الشهادات وكشوف العلامات",
  "الشهادة الكرتونية",
  "خطاب الدافع والسيرة الذاتية",
  "شهادة عدم محكومية"
];

let currentUser = null;
let isLoggingOut = false;
let isRequestingCard = false;
let latestProfileData = {};
let latestDocs = [];
let pendingReplaceDocId = null;

function toast(message) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 3200);
}

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}

function safeUrl(url = "") {
  const trimmed = String(url || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch (_) {}
  return "";
}

function showMessage(selector, message, success = false) {
  const el = $(selector);
  if (!el) return;
  el.textContent = message;
  el.style.color = success ? "#16834a" : "#c0392b";
}

function switchDashTab(tab) {
  document.querySelectorAll("[data-dash-tab]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.dashTab === tab);
  });
  $("#panel-profile")?.classList.toggle("hidden", tab !== "profile");
  $("#panel-documents")?.classList.toggle("hidden", tab !== "documents");
  $("#panel-membership")?.classList.toggle("hidden", tab !== "membership");
  $("#panel-consultations")?.classList.toggle("hidden", tab !== "consultations");
  $("#panel-notes")?.classList.toggle("hidden", tab !== "notes");
}

function formatFileSize(bytes = 0) {
  if (!bytes) return "";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(2)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function resolveStudentFullYear(data = {}, user = null) {
  const raw = String(data.studentYear || "").trim();
  if (/^\d{4}$/.test(raw)) return raw;
  if (/^\d{2}$/.test(raw)) return `20${raw}`;
  if (data.createdAt?.toDate) {
    return String(data.createdAt.toDate().getFullYear());
  }
  if (user?.metadata?.creationTime) {
    const d = new Date(user.metadata.creationTime);
    if (!Number.isNaN(d.getTime())) return String(d.getFullYear());
  }
  return String(new Date().getFullYear());
}

function resolveJoinDate(data = {}, user = null) {
  let d = null;
  if (data.createdAt?.toDate) {
    d = data.createdAt.toDate();
  } else if (user?.metadata?.creationTime) {
    const parsed = new Date(user.metadata.creationTime);
    if (!Number.isNaN(parsed.getTime())) d = parsed;
  }
  if (!d) d = new Date();
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatStudentCode(seq = 1, yearInput = "") {
  const safeSeq = Math.max(1, Number(seq) || 1);
  const raw = String(yearInput || "").trim();
  let yyyy = String(new Date().getFullYear());
  if (/^\d{4}$/.test(raw)) yyyy = raw;
  else if (/^\d{2}$/.test(raw)) yyyy = `20${raw}`;
  return `FRS-${yyyy}-${String(safeSeq).padStart(4, "0")}`;
}

function getVerifyLink(code) {
  try {
    return new URL(`index.html?member=${encodeURIComponent(code)}`, window.location.href).href;
  } catch (_) {
    return `${window.location.origin}/index.html?member=${encodeURIComponent(code)}`;
  }
}

/* ---------- تفعيل خلفية كرت العضوية الجاهزة card-bg.png تلقائياً ---------- */
function initCardBgDetection() {
  const bgImg = $("#cardBgImage");
  const frame = $("#membershipCardFrame");
  if (!bgImg || !frame) return;

  const markReady = () => {
    bgImg.classList.remove("hidden");
    frame.classList.add("has-bg-img");
  };
  const markFallback = () => {
    bgImg.classList.add("hidden");
    frame.classList.remove("has-bg-img");
  };

  bgImg.addEventListener("load", markReady);
  bgImg.addEventListener("error", markFallback);

  if (bgImg.complete) {
    if (bgImg.naturalWidth > 0) markReady();
    else markFallback();
  }
}

/* ---------- IndexedDB ---------- */
function openVault() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putVaultItem(key, payload) {
  try {
    const vault = await openVault();
    const tx = vault.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put({ key, ...payload });
    await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    return true;
  } catch (_) { return false; }
}

async function getVaultItem(key) {
  try {
    const vault = await openVault();
    const tx = vault.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(key);
    return await new Promise((res, rej) => { req.onsuccess = () => res(req.result || null); req.onerror = () => rej(req.error); });
  } catch (_) { return null; }
}

async function deleteVaultItem(key) {
  try {
    const vault = await openVault();
    const tx = vault.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(key);
  } catch (_) {}
}

/* ---------- الصورة الشخصية ---------- */
async function loadAvatar(user, nameText) {
  const img = $("#studentAvatarImg");
  const fallback = $("#studentAvatarFallback");
  if (fallback) fallback.textContent = ((nameText || user.email || "ف").trim().charAt(0) || "ف").toUpperCase();
  const rec = await getVaultItem(`avatar_${user.uid}`);
  let dataUrl = rec?.dataUrl || "";
  if (!dataUrl) {
    try { dataUrl = localStorage.getItem(`forasti_avatar_${user.uid}`) || ""; } catch (_) {}
  }
  if (dataUrl && img) {
    img.src = dataUrl;
    img.classList.remove("hidden");
    fallback?.classList.add("hidden");
  } else {
    img?.classList.add("hidden");
    fallback?.classList.remove("hidden");
  }
}

async function handleAvatarChange(event) {
  if (!currentUser) return;
  const file = event.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) return toast("يرجى اختيار صورة صالحة.");
  if (file.size > MAX_AVATAR_SIZE_MB * 1024 * 1024) return toast("حجم الصورة يجب أن يكون أقل من 3 MB.");

  try {
    const dataUrl = await readFileAsDataUrl(file);
    await putVaultItem(`avatar_${currentUser.uid}`, { mimeType: file.type, dataUrl });
    try { localStorage.setItem(`forasti_avatar_${currentUser.uid}`, dataUrl); } catch (_) {}
    await loadAvatar(currentUser, latestProfileData.name || currentUser.email);
    toast("تم تحديث الصورة الشخصية.");
  } catch (err) {
    console.error(err);
    toast("تعذر حفظ الصورة الشخصية.");
  } finally {
    event.target.value = "";
  }
}

/* ---------- QR حقيقي قابل للمسح ---------- */
function renderQrSvg(text) {
  const box = $("#membershipQrBox");
  if (!box) return;

  if (typeof window.qrcode === "function") {
    try {
      const qr = window.qrcode(0, "M");
      qr.addData(text);
      qr.make();
      box.innerHTML = qr.createSvgTag({ scalable: true, margin: 1 });
      return;
    } catch (err) {
      console.warn("QR library fallback:", err);
    }
  }

  box.innerHTML = `<span style="font-size:9px;font-weight:800;color:#071629;text-align:center;">FORASTI<br>QR</span>`;
}

/* ---------- تصدير كرت العضوية كصورة PNG عالية الدقة ---------- */
function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

async function downloadMembershipCardPng() {
  const W = 1586;
  const H = 1000;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return toast("المتصفح لا يدعم تصدير الصور.");

  const name = ($("#cardStudentName")?.textContent || "STUDENT NAME").trim().toUpperCase();
  const code = ($("#cardStudentId")?.textContent || formatStudentCode(latestProfileData.studentSeq || 1, latestProfileData.studentYear)).trim();
  const statusText = ($("#cardVerifyStatus")?.textContent || "ACTIVE").trim();
  const sinceDate = ($("#cardSinceDate")?.textContent || resolveJoinDate(latestProfileData, currentUser)).trim();
  const verifyUrl = getVerifyLink(code);

  try {
    if (document.fonts?.ready) await document.fonts.ready;
  } catch (_) {}

  // قص الكرت بحواف دائرية
  ctx.save();
  drawRoundedRectPath(ctx, 0, 0, W, H, 56);
  ctx.clip();

  const bgImg = $("#cardBgImage");
  const hasCustomBg = Boolean(bgImg && bgImg.complete && bgImg.naturalWidth > 0 && !bgImg.classList.contains("hidden"));

  if (hasCustomBg) {
    // رسم صورة الخلفية الاحترافية بملء الكرت (cover)
    const imgRatio = bgImg.naturalWidth / bgImg.naturalHeight;
    const cardRatio = W / H;
    let sx = 0, sy = 0, sw = bgImg.naturalWidth, sh = bgImg.naturalHeight;
    if (imgRatio > cardRatio) {
      sw = bgImg.naturalHeight * cardRatio;
      sx = (bgImg.naturalWidth - sw) / 2;
    } else {
      sh = bgImg.naturalWidth / cardRatio;
      sy = (bgImg.naturalHeight - sh) / 2;
    }
    ctx.drawImage(bgImg, sx, sy, sw, sh, 0, 0, W, H);
  } else {
    // خلفية كحلية وذهبية فخمة في حال لم تُرفع card-bg.png بعد
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, "#040f1e");
    bgGrad.addColorStop(0.52, "#081c36");
    bgGrad.addColorStop(1, "#0e2c52");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // وهج ذهبي خفيف
    const glow1 = ctx.createRadialGradient(W * 0.22, H * 0.46, 20, W * 0.22, H * 0.46, 420);
    glow1.addColorStop(0, "rgba(212,175,98,0.24)");
    glow1.addColorStop(1, "rgba(212,175,98,0)");
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, W, H);

    const glow2 = ctx.createRadialGradient(W * 0.88, H * 0.9, 20, W * 0.88, H * 0.9, 440);
    glow2.addColorStop(0, "rgba(212,175,98,0.32)");
    glow2.addColorStop(1, "rgba(212,175,98,0)");
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, W, H);

    // شريط زاوية علوي يسار
    ctx.save();
    ctx.translate(60, 10);
    ctx.rotate(-28 * Math.PI / 180);
    const ribTop = ctx.createLinearGradient(-220, 0, 260, 0);
    ribTop.addColorStop(0, "#f8df9c");
    ribTop.addColorStop(0.6, "#c89436");
    ribTop.addColorStop(1, "#7d5616");
    ctx.fillStyle = ribTop;
    ctx.fillRect(-240, -60, 500, 165);
    ctx.restore();

    // شريط زاوية سفلي يمين
    ctx.save();
    ctx.translate(W - 140, H - 10);
    ctx.rotate(-16 * Math.PI / 180);
    const ribBot = ctx.createLinearGradient(-420, 0, 320, 0);
    ribBot.addColorStop(0, "#986b1e");
    ribBot.addColorStop(0.55, "#f7df9b");
    ribBot.addColorStop(1, "#c59132");
    ctx.fillStyle = ribBot;
    ctx.fillRect(-440, -55, 760, 160);
    ctx.restore();

    // شعار FORASTI العلوي يمين
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 72px Cairo, sans-serif";
    ctx.fillText("FORASTI", W * 0.835, H * 0.145);

    const divTop = ctx.createLinearGradient(0, H * 0.08, 0, H * 0.21);
    divTop.addColorStop(0, "rgba(232,195,115,0)");
    divTop.addColorStop(0.5, "#e8c373");
    divTop.addColorStop(1, "rgba(232,195,115,0)");
    ctx.strokeStyle = divTop;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W * 0.858, H * 0.08);
    ctx.lineTo(W * 0.858, H * 0.21);
    ctx.stroke();

    // دائرة الشعار الصغير
    ctx.beginPath();
    ctx.arc(W * 0.915, H * 0.145, 64, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(5,17,32,0.85)";
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "#e8c373";
    ctx.stroke();

    // دائرة الشعار الكبير يسار
    ctx.beginPath();
    ctx.arc(W * 0.21, H * 0.40, 215, 0, Math.PI * 2);
    const embGrad = ctx.createRadialGradient(W * 0.21, H * 0.40, 20, W * 0.21, H * 0.40, 215);
    embGrad.addColorStop(0, "rgba(212,175,98,0.22)");
    embGrad.addColorStop(1, "rgba(5,17,32,0.9)");
    ctx.fillStyle = embGrad;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#e8c373";
    ctx.stroke();

    // قبعة تخرج وسهم ذهبي مبسط داخل الشعار الكبير
    ctx.strokeStyle = "#f5da96";
    ctx.fillStyle = "rgba(212,175,98,0.22)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(W * 0.21, H * 0.26);
    ctx.lineTo(W * 0.295, H * 0.33);
    ctx.lineTo(W * 0.21, H * 0.40);
    ctx.lineTo(W * 0.125, H * 0.33);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(W * 0.125, H * 0.52);
    ctx.quadraticCurveTo(W * 0.21, H * 0.46, W * 0.30, H * 0.37);
    ctx.strokeStyle = "#e8c373";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  // --- النصوص المتغيرة (بنفس أماكن التصميم المرجعي) ---
  ctx.direction = "ltr";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  // اسم الطالب (يتصغر تلقائياً لو الاسم طويل)
  const maxNameWidth = W * 0.51;
  let nameFontSize = 58;
  ctx.font = `900 ${nameFontSize}px Cairo, sans-serif`;
  while (ctx.measureText(name).width > maxNameWidth && nameFontSize > 30) {
    nameFontSize -= 2;
    ctx.font = `900 ${nameFontSize}px Cairo, sans-serif`;
  }
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 14;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(name, W * 0.945, H * 0.425);
  ctx.shadowBlur = 0;

  // الخط الذهبي الفاصل
  const lineGrad = ctx.createLinearGradient(W * 0.43, 0, W * 0.945, 0);
  lineGrad.addColorStop(0, "rgba(232,195,115,0.18)");
  lineGrad.addColorStop(0.75, "#f5da96");
  lineGrad.addColorStop(1, "#fff3cf");
  ctx.fillStyle = lineGrad;
  ctx.fillRect(W * 0.43, H * 0.475, W * 0.515, 4);

  // صفة العضوية
  ctx.fillStyle = "#ebc777";
  ctx.font = "700 40px Cairo, sans-serif";
  ctx.fillText("FORASTI member", W * 0.945, H * 0.528);

  // --- صف البيانات السفلي: ID | STATUS | SINCE ---
  const cols = [
    { x: W * 0.175, label: "ID", value: code, isStatus: false },
    { x: W * 0.405, label: "STATUS", value: statusText, isStatus: true },
    { x: W * 0.610, label: "SINCE", value: sinceDate, isStatus: false }
  ];

  cols.forEach(col => {
    ctx.textAlign = "center";
    ctx.fillStyle = "#b8cde2";
    ctx.font = "600 28px Cairo, sans-serif";
    ctx.fillText(col.label, col.x, H * 0.785);

    ctx.font = "900 40px Cairo, sans-serif";
    if (col.isStatus) {
      const textW = ctx.measureText(col.value).width;
      const dotR = 13;
      const gap = 14;
      const totalW = dotR * 2 + gap + textW;
      const startX = col.x - totalW / 2;

      ctx.beginPath();
      ctx.arc(startX + dotR, H * 0.855, dotR, 0, Math.PI * 2);
      ctx.fillStyle = "#f2c65a";
      ctx.fill();

      ctx.textAlign = "left";
      ctx.fillStyle = "#f2c65a";
      ctx.fillText(col.value, startX + dotR * 2 + gap, H * 0.855);
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.fillText(col.value, col.x, H * 0.855);
    }
  });

  // الفواصل العمودية الذهبية بين الخانات
  [W * 0.305, W * 0.505].forEach(divX => {
    const vGrad = ctx.createLinearGradient(0, H * 0.74, 0, H * 0.90);
    vGrad.addColorStop(0, "rgba(232,195,115,0)");
    vGrad.addColorStop(0.5, "#e8c373");
    vGrad.addColorStop(1, "rgba(232,195,115,0)");
    ctx.strokeStyle = vGrad;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(divX, H * 0.74);
    ctx.lineTo(divX, H * 0.90);
    ctx.stroke();
  });

  // --- مربع QR حقيقي وحاد في الزاوية السفلية اليمنى ---
  const qrBoxSize = 276;
  const qrBoxX = W - W * 0.055 - qrBoxSize;
  const qrBoxY = H - H * 0.095 - qrBoxSize;

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 24;
  drawRoundedRectPath(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 32);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#e8c373";
  ctx.stroke();
  ctx.restore();

  if (typeof window.qrcode === "function") {
    try {
      const qr = window.qrcode(0, "M");
      qr.addData(verifyUrl);
      qr.make();
      const count = qr.getModuleCount();
      const pad = 22;
      const cell = (qrBoxSize - pad * 2) / count;
      ctx.fillStyle = "#071629";
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect(
              qrBoxX + pad + c * cell,
              qrBoxY + pad + r * cell,
              Math.ceil(cell),
              Math.ceil(cell)
            );
          }
        }
      }
    } catch (err) {
      console.warn("Canvas QR error:", err);
    }
  }

  // إطار ذهبي خارجي خفيف حول الكرت
  drawRoundedRectPath(ctx, 2, 2, W - 4, H - 4, 54);
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(226,192,114,0.75)";
  ctx.stroke();
  ctx.restore();

  try {
    const dataUrl = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `FORASTI-Card-${code}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast("تم تحميل كرت العضوية بجودة عالية.");
  } catch (err) {
    console.error(err);
    toast("تعذر حفظ الصورة. جرّب زر الطباعة.");
  }
}

/* ---------- طلب وتتبع كرت العضوية ---------- */
function setMembershipStepUI(status = "غير مطلوب") {
  const steps = ["قيد المراجعة", "قيد التنفيذ", "مكتمل"];
  const activeIndex = steps.indexOf(status);
  const isApproved = status === "مكتمل";

  document.querySelectorAll("[data-card-step]").forEach((el, idx) => {
    el.classList.toggle("done", activeIndex >= idx && activeIndex !== -1);
    el.classList.toggle("current", el.dataset.cardStep === status);
  });

  const badge = $("#cardRequestStatusBadge");
  const btn = $("#requestMembershipBtn");
  const noteInput = $("#membershipRequestNote");
  const cardStatusText = $("#cardVerifyStatus");
  const cardBox = $("#membershipCardFrame");
  const actionsRow = $("#membershipActionsRow");
  const waitingNote = $("#cardWaitingNote");

  if (badge) {
    badge.textContent = status;
    badge.classList.toggle("done", isApproved);
  }
  if (cardStatusText) {
    cardStatusText.textContent = isApproved ? "ACTIVE" : status === "غير مطلوب" ? "PENDING" : status;
  }

  if (btn) {
    if (isApproved) {
      btn.textContent = "تم اعتماد الكرت ✓";
      btn.disabled = true;
    } else if (status === "قيد التنفيذ" || status === "قيد المراجعة") {
      btn.textContent = "تم إرسال الطلب (قيد المتابعة)";
      btn.disabled = true;
    } else {
      btn.textContent = "طلب كرت العضوية";
      btn.disabled = false;
    }
  }

  if (noteInput) {
    noteInput.disabled = status !== "غير مطلوب";
  }

  if (cardBox) {
    cardBox.classList.toggle("hidden", !isApproved);
  }
  if (actionsRow) {
    actionsRow.classList.toggle("hidden", !isApproved);
  }
  if (waitingNote) {
    waitingNote.classList.toggle("hidden", isApproved);
    if (!isApproved) {
      if (status === "قيد المراجعة") {
        waitingNote.textContent = "طلبك قيد المراجعة حالياً من قِبل إدارة فرصتي، وسيظهر الكرت هنا فور اعتماده.";
      } else if (status === "قيد التنفيذ") {
        waitingNote.textContent = "جارٍ تجهيز كرت العضوية الخاص بك حالياً، وسيظهر هنا بمجرد اكتماله.";
      } else {
        waitingNote.textContent = "اضغط على (طلب كرت العضوية) بالأعلى، وسيظهر الكرت الرقمي وأزرار التحميل هنا فور اعتماد الإدارة لطلبك.";
      }
    }
  }
}

function watchMembershipRequest(user) {
  const qReq = query(collection(db, "membership_requests"), where("uid", "==", user.uid));
  onSnapshot(qReq, snap => {
    if (snap.empty) {
      setMembershipStepUI("غير مطلوب");
      return;
    }
    const items = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updatedAt?.seconds || b.createdAt?.seconds || 0) - (a.updatedAt?.seconds || a.createdAt?.seconds || 0));
    setMembershipStepUI(items[0].status || "قيد المراجعة");
  }, err => {
    console.warn("Membership listener warning:", err);
  });
}

async function requestMembershipCard() {
  if (!currentUser || isRequestingCard) return;
  const btn = $("#requestMembershipBtn");
  isRequestingCard = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "جارٍ إرسال الطلب...";
  }

  const note = ($("#membershipRequestNote")?.value || "").trim();
  const code = $("#cardStudentId")?.textContent?.trim()
    || formatStudentCode(latestProfileData.studentSeq || 1, latestProfileData.studentYear);
  const name = latestProfileData.name || currentUser.displayName || currentUser.email?.split("@")[0] || "طالب فرصتي";

  try {
    await addDoc(collection(db, "membership_requests"), {
      uid: currentUser.uid,
      studentName: name,
      email: currentUser.email || "",
      studentCode: code,
      note,
      status: "قيد المراجعة",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    if ($("#membershipRequestNote")) $("#membershipRequestNote").value = "";
    toast("تم إرسال طلب كرت العضوية للإدارة.");
  } catch (err) {
    console.error(err);
    toast("تعذر إرسال الطلب، تحقق من الاتصال أو صلاحيات Firestore.");
    if (btn) {
      btn.disabled = false;
      btn.textContent = "طلب كرت العضوية";
    }
  } finally {
    isRequestingCard = false;
  }
}

/* ---------- معاينة / تحميل / استبدال المستندات ---------- */
async function previewPdf(docId, externalUrl = "") {
  if (!currentUser) return;
  const rec = await getVaultItem(`${currentUser.uid}_${docId}`);
  if (rec?.buffer) {
    const blob = new Blob([rec.buffer], { type: rec.mimeType || "application/pdf" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return;
  }
  const cleanLink = safeUrl(externalUrl);
  if (cleanLink) return window.open(cleanLink, "_blank", "noopener,noreferrer");
  toast("لا تتوفر نسخة محلية أو رابط صالح لهذا الملف.");
}

async function downloadPdf(docId, fallbackTitle = "document.pdf", externalUrl = "") {
  if (!currentUser) return;
  const rec = await getVaultItem(`${currentUser.uid}_${docId}`);
  if (rec?.buffer) {
    const blob = new Blob([rec.buffer], { type: rec.mimeType || "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = rec.fileName || `${fallbackTitle}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast("جارٍ تنزيل الملف...");
    return;
  }
  const cleanLink = safeUrl(externalUrl);
  if (cleanLink) return window.open(cleanLink, "_blank", "noopener,noreferrer");
  toast("النسخة المحلية غير متوفرة على هذا الجهاز.");
}

async function replacePdfFile(event) {
  const file = event.target.files?.[0];
  const docId = pendingReplaceDocId;
  pendingReplaceDocId = null;
  event.target.value = "";
  if (!currentUser || !docId || !file) return;

  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf) return toast("يُسمح فقط بملفات PDF.");
  if (file.size > MAX_PDF_SIZE_MB * 1024 * 1024) return toast("حجم الملف كبير جداً.");

  try {
    const buffer = await file.arrayBuffer();
    await putVaultItem(`${currentUser.uid}_${docId}`, { fileName: file.name, mimeType: "application/pdf", buffer });
    await updateDoc(doc(db, "users", currentUser.uid, "documents", docId), { fileName: file.name, fileSize: file.size });
    toast("تم استبدال الملف.");
    await loadStudentDocuments(currentUser);
  } catch (err) {
    console.error(err);
    toast("تعذر استبدال الملف. حاول مرة أخرى.");
  }
}

/* ---------- حجز رقم تسلسلي فريد للطالب ---------- */
async function ensureStudentSequence(user, existingData = {}) {
  if (Number.isInteger(existingData.studentSeq) && existingData.studentSeq >= 1) {
    return existingData.studentSeq;
  }
  const counterRef = doc(db, "counters", "students");
  const userRef = doc(db, "users", user.uid);
  const yearFour = resolveStudentFullYear(existingData, user);

  try {
    const seq = await runTransaction(db, async tx => {
      const userSnap = await tx.get(userRef);
      const uData = userSnap.exists() ? userSnap.data() : {};
      if (Number.isInteger(uData.studentSeq) && uData.studentSeq >= 1) {
        return uData.studentSeq;
      }
      const counterSnap = await tx.get(counterRef);
      const nextSeq = (counterSnap.exists() ? Number(counterSnap.data().lastSeq || 0) : 0) + 1;
      tx.set(counterRef, { lastSeq: nextSeq }, { merge: true });
      tx.set(userRef, {
        uid: user.uid,
        email: user.email || "",
        studentSeq: nextSeq,
        studentYear: uData.studentYear || yearFour
      }, { merge: true });
      return nextSeq;
    });
    return seq;
  } catch (err) {
    console.warn("Sequence fallback:", err);
    return 1;
  }
}

/* ---------- الجاهزية والملف الشخصي ---------- */
function updateReadinessUI(profileData = {}, docs = []) {
  const profileFields = [profileData.name, profileData.whatsapp, profileData.country, profileData.education, profileData.major];
  const filledProfile = profileFields.filter(v => String(v || "").trim().length > 0).length;
  const presentCategories = new Set(docs.map(d => d.category));
  const coreDone = CORE_CATEGORIES.filter(cat => presentCategories.has(cat)).length;

  document.querySelectorAll("#coreDocsStepper .journey-step").forEach(el => {
    el.classList.toggle("done", presentCategories.has(el.dataset.step));
  });
  if ($("#coreDocsCounter")) $("#coreDocsCounter").textContent = `${coreDone}/${CORE_CATEGORIES.length}`;

  const otherCount = docs.filter(d => !CORE_CATEGORIES.includes(d.category)).length;
  if ($("#otherDocsCounter")) $("#otherDocsCounter").textContent = `${otherCount} مرفوع`;

  const pct = Math.round(((filledProfile + coreDone) / (profileFields.length + CORE_CATEGORIES.length)) * 100);
  if ($("#completionPercent")) $("#completionPercent").textContent = `${pct}%`;
  if ($("#completionBarFill")) $("#completionBarFill").style.width = `${pct}%`;
  if ($("#completionLabel")) $("#completionLabel").textContent = pct === 100 ? "ممتاز! ملفك مكتمل للتقديم" : "جاهزية الملف الدراسي";
}

function syncProfileHeaderUI(user, data = {}) {
  const studentCode = formatStudentCode(data.studentSeq || 1, data.studentYear);
  const name = data.name || user.displayName || user.email?.split("@")[0] || "طالب فرصتي";

  if ($("#studentCodeBadge")) $("#studentCodeBadge").textContent = studentCode;
  if ($("#studentGreeting")) $("#studentGreeting").textContent = `مرحباً بك، ${name}`;
  if ($("#studentMeta")) $("#studentMeta").textContent = `${data.country || "غزة"} • ${user.email || ""}`;
  if ($("#cardStudentName")) $("#cardStudentName").textContent = name;
  if ($("#cardStudentId")) $("#cardStudentId").textContent = studentCode;
  if ($("#cardSinceDate")) $("#cardSinceDate").textContent = resolveJoinDate(data, user);

  renderQrSvg(getVerifyLink(studentCode));
}

async function loadStudentProfile(user) {
  const snap = await getDoc(doc(db, "users", user.uid));
  const data = snap.exists() ? snap.data() : {};
  const studentSeq = await ensureStudentSequence(user, data);
  const studentYear = resolveStudentFullYear(data, user);
  latestProfileData = { ...data, studentSeq, studentYear };

  syncProfileHeaderUI(user, latestProfileData);
  await loadAvatar(user, latestProfileData.name || user.displayName || user.email);

  if ($("#profileName")) $("#profileName").value = data.name || "";
  if ($("#profileEmail")) $("#profileEmail").value = user.email || "";
  if ($("#profileWhatsapp")) $("#profileWhatsapp").value = data.whatsapp || "";
  if ($("#profileCountry")) $("#profileCountry").value = data.country || "";
  if ($("#profileEducation")) $("#profileEducation").value = data.education || "";
  if ($("#profileMajor")) $("#profileMajor").value = data.major || "";

  if ($("#adminNotesBox")) {
    $("#adminNotesBox").innerHTML = data.adminNotes
      ? `<div class="doc-row"><div><strong>ملاحظة الإدارة</strong><small>${esc(data.adminNotes)}</small></div></div>`
      : `<p class="muted">لا توجد ملاحظات إضافية حالياً.</p>`;
  }
  updateReadinessUI(latestProfileData, latestDocs);
}

/* ---------- المستندات ---------- */
function renderDocRow(item, hasLocalPdf, labelOverride = "") {
  const sizeText = item.fileSize ? ` (${formatFileSize(item.fileSize)})` : "";
  const link = safeUrl(item.externalUrl || "");
  return `
    <div class="doc-row">
      <div class="doc-meta">
        <strong>${esc(labelOverride || item.title || item.category)}</strong>
        <small>${esc(item.category)} ${item.fileName ? `• ${esc(item.fileName)}${esc(sizeText)}` : ""}</small>
      </div>
      <div class="doc-controls">
        <button class="icon-btn preview-doc-btn" type="button" title="معاينة" data-id="${esc(item.id)}" data-url="${esc(link)}">👁</button>
        <span class="status-pill ${hasLocalPdf || link ? "done" : ""}">${hasLocalPdf || link ? "مرفوع" : "بانتظار الرفع"}</span>
        <button class="icon-btn" type="button" title="خيارات" data-menu-toggle="${esc(item.id)}">⋮</button>
        <div class="doc-popover" id="doc-menu-${esc(item.id)}">
          <button class="doc-pop-item download-doc-btn" type="button" data-id="${esc(item.id)}" data-title="${esc(item.title || "document")}" data-url="${esc(link)}">⬇ تحميل</button>
          <button class="doc-pop-item replace-doc-btn" type="button" data-id="${esc(item.id)}">↻ استبدال الملف</button>
          <button class="doc-pop-item rename-doc-btn" type="button" data-id="${esc(item.id)}" data-title="${esc(item.title || "")}">✏ إعادة تسمية</button>
          ${link ? `<a class="doc-pop-item" href="${esc(link)}" target="_blank" rel="noopener noreferrer">🔗 فتح الرابط</a>` : ""}
          <button class="doc-pop-item danger del-doc-btn" type="button" data-id="${esc(item.id)}">🗑 حذف</button>
        </div>
      </div>
    </div>
  `;
}

async function loadStudentDocuments(user) {
  try {
    const snap = await getDocs(collection(db, "users", user.uid, "documents"));
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    latestDocs = items;
    updateReadinessUI(latestProfileData, latestDocs);

    const checks = await Promise.all(items.map(it => getVaultItem(`${user.uid}_${it.id}`)));
    const localMap = new Map(items.map((it, i) => [it.id, Boolean(checks[i]?.buffer)]));

    const coreLabels = [
      { cat: "جواز السفر أو الهوية", label: "جواز السفر / الهوية" },
      { cat: "شهادة الميلاد", label: "شهادة الميلاد" },
      { cat: "الشهادات وكشوف العلامات", label: "الشهادة الثانوية / الدرجات" },
      { cat: "الشهادة الكرتونية", label: "الشهادة الكرتونية" },
      { cat: "خطاب الدافع والسيرة الذاتية", label: "السيرة الذاتية (CV)" },
      { cat: "شهادة عدم محكومية", label: "شهادة عدم محكومية" }
    ];

    $("#coreDocsList").innerHTML = coreLabels.map(({ cat, label }) => {
      const found = items.find(d => d.category === cat);
      if (found) return renderDocRow(found, localMap.get(found.id), found.title || label);
      return `
        <div class="doc-row">
          <div class="doc-meta"><strong>${label}</strong><small>غير مرفوع بعد</small></div>
          <div class="doc-controls">
            <span class="status-pill">مطلوب</span>
            <button class="btn btn-outline quick-core-upload" type="button" data-cat="${esc(cat)}" data-title="${esc(label)}">+ رفع</button>
          </div>
        </div>
      `;
    }).join("");

    const others = items.filter(d => !CORE_CATEGORIES.includes(d.category));
    $("#otherDocsList").innerHTML = others.length
      ? others.map(d => renderDocRow(d, localMap.get(d.id))).join("")
      : `<p class="muted">لا توجد ملفات أخرى بعد.</p>`;
  } catch (err) {
    console.error(err);
    if ($("#coreDocsList")) $("#coreDocsList").innerHTML = `<p class="muted">تعذر تحميل المستندات.</p>`;
  }
}

async function saveDocRecord({ category, title, file, externalUrl = "", note = "" }) {
  if (!currentUser) return false;
  const rawUrl = String(externalUrl || "").trim();
  const cleanUrl = rawUrl ? safeUrl(rawUrl) : "";

  if (rawUrl && !cleanUrl) {
    showMessage("#docMessage", "الرابط يجب أن يبدأ بـ https:// أو http://.");
    return false;
  }
  if (!file && !cleanUrl) {
    showMessage("#docMessage", "اختر ملف PDF أو ضع رابط Google Drive.");
    return false;
  }
  if (file) {
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isPdf) {
      showMessage("#docMessage", "يُسمح فقط بملفات PDF.");
      return false;
    }
    if (file.size > MAX_PDF_SIZE_MB * 1024 * 1024) {
      showMessage("#docMessage", "حجم الملف يتجاوز 15 MB.");
      return false;
    }
  }

  try {
    const refDoc = await addDoc(collection(db, "users", currentUser.uid, "documents"), {
      uid: currentUser.uid,
      category,
      title,
      fileName: file ? file.name : "",
      fileSize: file ? file.size : 0,
      externalUrl: cleanUrl,
      note,
      createdAt: serverTimestamp()
    });
    if (file) {
      const buffer = await file.arrayBuffer();
      await putVaultItem(`${currentUser.uid}_${refDoc.id}`, { fileName: file.name, mimeType: "application/pdf", buffer });
    }
    showMessage("#docMessage", "تم حفظ المستند بنجاح.", true);
    toast("تم حفظ المستند.");
    await loadStudentDocuments(currentUser);
    return true;
  } catch (err) {
    console.error(err);
    showMessage("#docMessage", "تعذر حفظ المستند. تحقق من الاتصال.");
    toast("تعذر حفظ المستند.");
    return false;
  }
}

/* ---------- الاستشارات ---------- */
async function loadStudentConsultations(user) {
  try {
    const qMine = query(collection(db, "consultations"), where("uid", "==", user.uid));
    const snap = await getDocs(qMine);
    const mine = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    $("#consultationsList").innerHTML = mine.length
      ? mine.map(c => `<div class="doc-row"><div class="doc-meta"><strong>${esc(c.type || "استشارة")}</strong><small>${esc(c.details || "")}</small>${c.adminReply ? `<small style="color:#1767b2;font-weight:700;">رد الإدارة: ${esc(c.adminReply)}</small>` : ""}</div><span class="status-pill ${c.status === "مكتمل" ? "done" : ""}">${esc(c.status || "قيد المراجعة")}</span></div>`).join("")
      : `<p class="muted">لا توجد طلبات استشارة بعد.</p>`;
  } catch (err) {
    console.error(err);
    if ($("#consultationsList")) $("#consultationsList").innerHTML = `<p class="muted">تعذر تحميل الاستشارات.</p>`;
  }
}

function closeAllMenus() { document.querySelectorAll(".doc-popover.open").forEach(m => m.classList.remove("open")); }
document.addEventListener("click", e => { if (!e.target.closest(".doc-controls")) closeAllMenus(); });
document.querySelectorAll("[data-dash-tab]").forEach(b => b.addEventListener("click", () => switchDashTab(b.dataset.dashTab)));
$("#avatarUploadBtn")?.addEventListener("click", () => $("#avatarFileInput")?.click());
$("#avatarFileInput")?.addEventListener("change", handleAvatarChange);
$("#replaceDocFileInput")?.addEventListener("change", replacePdfFile);
$("#requestMembershipBtn")?.addEventListener("click", requestMembershipCard);
$("#downloadCardPngBtn")?.addEventListener("click", downloadMembershipCardPng);

$("#copyVerifyLinkBtn")?.addEventListener("click", async () => {
  const code = formatStudentCode(latestProfileData.studentSeq || 1, latestProfileData.studentYear);
  const link = getVerifyLink(code);
  try {
    await navigator.clipboard.writeText(link);
    toast("تم نسخ رابط التحقق.");
  } catch (_) {
    toast("تعذر النسخ التلقائي.");
  }
});
$("#printCardBtn")?.addEventListener("click", () => window.print());

$("#addOtherBtn")?.addEventListener("click", async () => {
  const cat = $("#otherCategory")?.value || "مستند آخر";
  const title = ($("#otherTitle")?.value || "").trim() || cat;
  const ok = await saveDocRecord({
    category: cat,
    title,
    file: $("#otherFile")?.files?.[0] || null,
    externalUrl: ($("#otherUrl")?.value || "").trim()
  });
  if (ok) {
    if ($("#otherTitle")) $("#otherTitle").value = "";
    if ($("#otherFile")) $("#otherFile").value = "";
    if ($("#otherUrl")) $("#otherUrl").value = "";
  }
});

const handleDocClick = async e => {
  const quickCore = e.target.closest(".quick-core-upload");
  if (quickCore) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/pdf,.pdf";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      await saveDocRecord({ category: quickCore.dataset.cat, title: quickCore.dataset.title, file: f });
    };
    input.click();
    return;
  }

  const toggle = e.target.closest("[data-menu-toggle]");
  if (toggle) {
    const pop = $(`#doc-menu-${toggle.dataset.menuToggle}`);
    const open = pop?.classList.contains("open");
    closeAllMenus();
    if (pop && !open) pop.classList.add("open");
    return;
  }

  const preview = e.target.closest(".preview-doc-btn");
  if (preview) { closeAllMenus(); return previewPdf(preview.dataset.id, preview.dataset.url); }

  const dl = e.target.closest(".download-doc-btn");
  if (dl) { closeAllMenus(); return downloadPdf(dl.dataset.id, dl.dataset.title, dl.dataset.url); }

  const rep = e.target.closest(".replace-doc-btn");
  if (rep) { closeAllMenus(); pendingReplaceDocId = rep.dataset.id; return $("#replaceDocFileInput")?.click(); }

  const ren = e.target.closest(".rename-doc-btn");
  if (ren) {
    closeAllMenus();
    const next = prompt("الاسم الجديد:", ren.dataset.title || "");
    if (!next?.trim()) return;
    try {
      await updateDoc(doc(db, "users", currentUser.uid, "documents", ren.dataset.id), { title: next.trim() });
      toast("تمت إعادة التسمية.");
      return loadStudentDocuments(currentUser);
    } catch (err) {
      console.error(err);
      toast("تعذر إعادة التسمية.");
    }
    return;
  }

  const del = e.target.closest(".del-doc-btn");
  if (del) {
    closeAllMenus();
    if (!confirm("هل أنت متأكد من حذف هذا المستند نهائياً؟")) return;
    try {
      await deleteVaultItem(`${currentUser.uid}_${del.dataset.id}`);
      await deleteDoc(doc(db, "users", currentUser.uid, "documents", del.dataset.id));
      toast("تم الحذف.");
      return loadStudentDocuments(currentUser);
    } catch (err) {
      console.error(err);
      toast("تعذر حذف المستند.");
    }
  }
};

$("#coreDocsList")?.addEventListener("click", handleDocClick);
$("#otherDocsList")?.addEventListener("click", handleDocClick);

$("#profileForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  if (!currentUser) return;
  const payload = {
    uid: currentUser.uid,
    name: $("#profileName").value.trim(),
    email: currentUser.email || "",
    whatsapp: $("#profileWhatsapp").value.trim(),
    country: $("#profileCountry").value.trim(),
    education: $("#profileEducation").value,
    major: $("#profileMajor").value.trim()
  };
  try {
    await setDoc(doc(db, "users", currentUser.uid), payload, { merge: true });
    latestProfileData = { ...latestProfileData, ...payload };
    syncProfileHeaderUI(currentUser, latestProfileData);
    await loadAvatar(currentUser, latestProfileData.name || currentUser.email);
    updateReadinessUI(latestProfileData, latestDocs);
    showMessage("#profileMessage", "تم حفظ التغييرات.", true);
    toast("تم الحفظ.");
  } catch (err) {
    console.error(err);
    showMessage("#profileMessage", "تعذر حفظ التغييرات. حاول مرة أخرى.");
    toast("تعذر حفظ التغييرات.");
  }
});

$("#logoutBtn")?.addEventListener("click", async () => {
  isLoggingOut = true;
  try { await signOut(auth); } finally { window.location.replace("index.html"); }
});

initCardBgDetection();

if (!firebaseReady) {
  window.location.replace("index.html");
} else {
  onAuthStateChanged(auth, async user => {
    if (isLoggingOut) return;
    if (!user) return window.location.replace("index.html");
    if (user.uid === ADMIN_UID) return window.location.replace("admin.html");
    currentUser = user;
    await loadStudentProfile(user);
    watchMembershipRequest(user);
    await Promise.all([loadStudentDocuments(user), loadStudentConsultations(user)]);
  });
}

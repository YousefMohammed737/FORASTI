import { db, auth, firebaseReady } from "./firebase.js";

import {
  collection,
  getDocs,
  doc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const $ = s => document.querySelector(s);
const ADMIN_UID = "eafNPIQL4RRd3XpsuWERt7I2Hdf1";

const CORE_CATEGORIES = [
  "جواز السفر أو الهوية",
  "شهادة الميلاد",
  "الشهادات وكشوف العلامات",
  "الشهادة الكرتونية",
  "خطاب الدافع والسيرة الذاتية",
  "شهادة عدم محكومية"
];

let studentsCache = [];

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

function showMsg(selector, message, success = false) {
  const el = $(selector);
  if (!el) return;
  el.textContent = message;
  el.style.color = success ? "#16834a" : "#c0392b";
}

function resolveStudentFullYear(st = {}) {
  const raw = String(st.studentYear || "").trim();
  if (/^\d{4}$/.test(raw)) return raw;
  if (/^\d{2}$/.test(raw)) return `20${raw}`;
  if (st.createdAt?.toDate) {
    return String(st.createdAt.toDate().getFullYear());
  }
  return String(new Date().getFullYear());
}

function formatStudentCode(seq = 1, yearInput = "") {
  const safeSeq = Math.max(1, Number(seq) || 1);
  const raw = String(yearInput || "").trim();
  let yyyy = String(new Date().getFullYear());
  if (/^\d{4}$/.test(raw)) yyyy = raw;
  else if (/^\d{2}$/.test(raw)) yyyy = `20${raw}`;
  return `FRS-${yyyy}-${String(safeSeq).padStart(4, "0")}`;
}

function formatFileSize(bytes = 0) {
  if (!bytes) return "";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(2)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function switchAdminTab(tab) {
  document.querySelectorAll("[data-admin-tab]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.adminTab === tab);
  });
  ["students", "membership", "consultations", "scholarships", "banners"].forEach(name => {
    $(`#panel-${name}`)?.classList.toggle("hidden", tab !== name);
  });
  if (tab !== "students") {
    $("#adminStudentInspector")?.classList.add("hidden");
  }
}

/* ---------- 1. تحميل وعرض الطلاب ---------- */
function renderStudentsList() {
  const box = $("#studentsList");
  if (!box) return;

  const term = ($("#studentSearchInput")?.value || "").trim().toLowerCase();
  const filtered = studentsCache.filter(st => {
    const code = formatStudentCode(st.studentSeq || 1, resolveStudentFullYear(st));
    return !term || [st.name, st.email, st.whatsapp, st.country, code].join(" ").toLowerCase().includes(term);
  });

  if (!filtered.length) {
    box.innerHTML = `<p class="muted">${studentsCache.length ? "لا توجد نتائج مطابقة للبحث." : "لا يوجد طلاب مسجلون بعد."}</p>`;
    return;
  }

  box.innerHTML = filtered.map(st => {
    const code = formatStudentCode(st.studentSeq || 1, resolveStudentFullYear(st));
    return `
      <div class="dash-item" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <div>
          <strong>${esc(st.name || "طالب بدون اسم")} <span class="status-pill" dir="ltr">${esc(code)}</span></strong>
          <small>${esc(st.email || "")} ${st.whatsapp ? `| واتساب: ${esc(st.whatsapp)}` : ""}</small>
          <small>${esc(st.country || "غير محدد")} • ${esc(st.education || "غير محدد")} • ${esc(st.major || "غير محدد")}</small>
        </div>
        <button class="btn btn-primary inspect-student-btn" type="button" data-uid="${esc(st.uid)}">عرض الملف والمستندات</button>
      </div>
    `;
  }).join("");
}

async function loadStudents() {
  const box = $("#studentsList");
  if (!box) return;

  try {
    const snap = await getDocs(collection(db, "users"));
    studentsCache = snap.docs
      .map(d => ({ id: d.id, uid: d.id, ...d.data() }))
      .filter(u => u.uid !== ADMIN_UID)
      .sort((a, b) => (a.studentSeq || 999999) - (b.studentSeq || 999999));

    if ($("#statStudents")) $("#statStudents").textContent = studentsCache.length;
    renderStudentsList();
  } catch (err) {
    console.error(err);
    box.innerHTML = `<p class="muted">تعذر تحميل الطلاب. تحقق من صلاحيات Firestore.</p>`;
  }
}

/* ---------- عرض تفاصيل ومستندات طالب محدد ---------- */
function ensureInspectorContainer() {
  let panel = $("#adminStudentInspector");
  if (panel) return panel;
  panel = document.createElement("section");
  panel.id = "adminStudentInspector";
  panel.className = "dash-card hidden";
  $("#panel-students")?.after(panel);
  return panel;
}

async function inspectStudent(uid) {
  const st = studentsCache.find(u => u.uid === uid);
  if (!st) return;

  const panel = ensureInspectorContainer();
  panel.classList.remove("hidden");
  panel.innerHTML = `<p class="muted">جارٍ تحميل بيانات ومستندات الطالب...</p>`;
  panel.scrollIntoView({ behavior: "smooth", block: "nearest" });

  const code = formatStudentCode(st.studentSeq || 1, resolveStudentFullYear(st));

  let docs = [];
  try {
    const docSnap = await getDocs(collection(db, "users", uid, "documents"));
    docs = docSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.error(err);
  }

  const coreDocs = docs.filter(d => CORE_CATEGORIES.includes(d.category));
  const otherDocs = docs.filter(d => !CORE_CATEGORIES.includes(d.category));

  const renderDocList = list => list.length
    ? list.map(d => {
        const cleanLink = safeUrl(d.externalUrl || "");
        return `
          <div class="dash-item" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <div>
              <strong>📄 ${esc(d.title || d.category)}</strong>
              <small>${esc(d.category)} ${d.fileName ? `• ${esc(d.fileName)} (${esc(formatFileSize(d.fileSize))})` : ""}</small>
              ${d.note ? `<small>ملاحظة: ${esc(d.note)}</small>` : ""}
            </div>
            <div>
              ${cleanLink
                ? `<a class="btn btn-outline" href="${esc(cleanLink)}" target="_blank" rel="noopener noreferrer">فتح الملف ↗</a>`
                : `<span class="status-pill">مرفوع محلياً على جهاز الطالب</span>`}
            </div>
          </div>
        `;
      }).join("")
    : `<p class="muted">لا توجد مستندات في هذا القسم.</p>`;

  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
      <div>
        <h3>ملف الطالب: ${esc(st.name || "طالب")}</h3>
        <small class="muted">المعرّف: <strong dir="ltr">${esc(code)}</strong> • ${esc(st.email || "")}</small>
      </div>
      <button class="btn btn-outline" type="button" id="closeInspectorBtn">إغلاق</button>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
      <div class="dash-item"><strong>واتساب</strong><small>${esc(st.whatsapp || "—")}</small></div>
      <div class="dash-item"><strong>الدولة</strong><small>${esc(st.country || "—")}</small></div>
      <div class="dash-item"><strong>المرحلة</strong><small>${esc(st.education || "—")}</small></div>
      <div class="dash-item"><strong>التخصص</strong><small>${esc(st.major || "—")}</small></div>
    </div>

    <div style="display:grid;gap:8px;">
      <label style="font-weight:800;">ملاحظات وتوجيهات الإدارة للطالب</label>
      <textarea id="adminStudentNotesInput" rows="3" placeholder="اكتب ملاحظة أو توجيه للطالب...">${esc(st.adminNotes || "")}</textarea>
      <div><button class="btn btn-gold" type="button" id="saveAdminNotesBtn">حفظ ملاحظة الإدارة</button></div>
    </div>

    <div style="display:grid;gap:12px;">
      <div>
        <h4>المستندات الأساسية (${coreDocs.length} / ${CORE_CATEGORIES.length})</h4>
        <div class="dash-list">${renderDocList(coreDocs)}</div>
      </div>
      <div>
        <h4>ملفات أخرى (${otherDocs.length})</h4>
        <div class="dash-list">${renderDocList(otherDocs)}</div>
      </div>
    </div>
  `;

  $("#closeInspectorBtn")?.addEventListener("click", () => panel.classList.add("hidden"));
  $("#saveAdminNotesBtn")?.addEventListener("click", async () => {
    const notes = ($("#adminStudentNotesInput")?.value || "").trim();
    try {
      await setDoc(doc(db, "users", uid), { adminNotes: notes }, { merge: true });
      st.adminNotes = notes;
      toast("تم حفظ ملاحظة الإدارة.");
    } catch (err) {
      console.error(err);
      toast("تعذر حفظ الملاحظة.");
    }
  });
}

/* ---------- 2. طلبات كروت العضوية ---------- */
async function loadMembershipRequests() {
  const box = $("#membershipRequestsList");
  if (!box) return;

  try {
    const snap = await getDocs(collection(db, "membership_requests"));
    const items = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    if ($("#statMemberships")) $("#statMemberships").textContent = items.length;

    if (!items.length) {
      box.innerHTML = `<p class="muted">لا توجد طلبات كروت عضوية حالياً.</p>`;
      return;
    }

    box.innerHTML = items.map(req => {
      const st = req.status || "قيد المراجعة";
      const matchedUser = studentsCache.find(u => u.uid === req.uid);
      const displayCode = matchedUser
        ? formatStudentCode(matchedUser.studentSeq || 1, resolveStudentFullYear(matchedUser))
        : (req.studentCode || "—");

      return `
        <div class="dash-item" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <strong>${esc(req.studentName || "طالب")} <span class="status-pill ${st === "مكتمل" ? "done" : ""}">${esc(st)}</span></strong>
            <small>المعرّف: <span dir="ltr">${esc(displayCode)}</span> • ${esc(req.email || "")}</small>
            ${req.note ? `<small>ملاحظة الطالب: ${esc(req.note)}</small>` : ""}
          </div>
          <div class="admin-actions-row">
            <button class="btn btn-outline card-status-btn" type="button" data-id="${esc(req.id)}" data-status="قيد المراجعة">قيد المراجعة</button>
            <button class="btn btn-outline card-status-btn" type="button" data-id="${esc(req.id)}" data-status="قيد التنفيذ">قيد التنفيذ</button>
            <button class="btn btn-gold card-status-btn" type="button" data-id="${esc(req.id)}" data-status="مكتمل">مكتمل ✓</button>
            <button class="btn btn-outline del-card-req-btn" type="button" data-id="${esc(req.id)}" style="color:#c0392b;">حذف</button>
          </div>
        </div>
      `;
    }).join("");
  } catch (err) {
    console.error(err);
    box.innerHTML = `<p class="muted">تعذر تحميل طلبات كروت العضوية.</p>`;
  }
}

/* ---------- 3. طلبات الاستشارات ---------- */
async function loadConsultations() {
  const box = $("#consultationsAdminList");
  if (!box) return;

  try {
    const snap = await getDocs(collection(db, "consultations"));
    const items = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    if ($("#statConsultations")) $("#statConsultations").textContent = items.length;

    if (!items.length) {
      box.innerHTML = `<p class="muted">لا توجد طلبات استشارات حالياً.</p>`;
      return;
    }

    box.innerHTML = items.map(c => {
      const st = c.status || "قيد المراجعة";
      const waDigits = String(c.studentWhatsapp || "").replace(/\D/g, "");
      const waLink = waDigits ? `https://wa.me/${waDigits}` : "";
      return `
        <div class="dash-item" style="gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
            <div>
              <strong>${esc(c.studentName || "زائر")} — ${esc(c.type || "استشارة")} <span class="status-pill ${st === "مكتمل" ? "done" : ""}">${esc(st)}</span></strong>
              <small>واتساب: ${esc(c.studentWhatsapp || "—")} ${c.studentEmail ? `• ${esc(c.studentEmail)}` : ""}</small>
              <small>${esc(c.education || "—")} • ${esc(c.major || "—")} ${c.preferredTime ? `• الموعد المفضل: ${esc(c.preferredTime)}` : ""}</small>
              <small style="color:#071629;margin-top:4px;">التفاصيل: ${esc(c.details || "—")}</small>
            </div>
            ${waLink ? `<a class="btn btn-outline" href="${esc(waLink)}" target="_blank" rel="noopener noreferrer">مراسلة واتساب ↗</a>` : ""}
          </div>

          <div style="display:grid;gap:8px;">
            <textarea class="consult-reply-input" data-id="${esc(c.id)}" rows="2" placeholder="اكتب رد الإدارة ليظهر للطالب في لوحته...">${esc(c.adminReply || "")}</textarea>
            <div class="admin-actions-row">
              <button class="btn btn-primary save-consult-reply-btn" type="button" data-id="${esc(c.id)}">حفظ الرد</button>
              <button class="btn btn-outline consult-status-btn" type="button" data-id="${esc(c.id)}" data-status="قيد المراجعة">قيد المراجعة</button>
              <button class="btn btn-outline consult-status-btn" type="button" data-id="${esc(c.id)}" data-status="تم التواصل">تم التواصل</button>
              <button class="btn btn-gold consult-status-btn" type="button" data-id="${esc(c.id)}" data-status="مكتمل">مكتمل ✓</button>
              <button class="btn btn-outline del-consult-btn" type="button" data-id="${esc(c.id)}" style="color:#c0392b;">حذف</button>
            </div>
          </div>
        </div>
      `;
    }).join("");
  } catch (err) {
    console.error(err);
    box.innerHTML = `<p class="muted">تعذر تحميل طلبات الاستشارات.</p>`;
  }
}

/* ---------- 4. إدارة المنح الدراسية ---------- */
async function loadScholarshipsAdmin() {
  const box = $("#scholarshipsAdminList");
  if (!box) return;

  try {
    const snap = await getDocs(collection(db, "scholarships"));
    const items = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    if ($("#statScholarships")) $("#statScholarships").textContent = items.length;

    if (!items.length) {
      box.innerHTML = `<p class="muted">لا توجد منح منشورة بعد. استخدم النموذج أعلاه لإضافة أول منحة.</p>`;
      return;
    }

    box.innerHTML = items.map(s => {
      const link = safeUrl(s.applyUrl || "");
      return `
        <div class="dash-item" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <strong>${esc(s.title || "منحة")} <span class="status-pill done">${esc(s.funding || "")}</span></strong>
            <small>${esc(s.country || "—")} • ${esc(s.university || "—")} • ${esc(Array.isArray(s.degree) ? s.degree.join("، ") : (s.degree || "—"))}</small>
            <small>آخر موعد: ${esc(s.deadline || "غير محدد")}</small>
          </div>
          <div class="admin-actions-row">
            ${link ? `<a class="btn btn-outline" href="${esc(link)}" target="_blank" rel="noopener noreferrer">الرابط ↗</a>` : ""}
            <button class="btn btn-outline del-sch-btn" type="button" data-id="${esc(s.id)}" style="color:#c0392b;">حذف</button>
          </div>
        </div>
      `;
    }).join("");
  } catch (err) {
    console.error(err);
    box.innerHTML = `<p class="muted">تعذر تحميل المنح.</p>`;
  }
}

$("#addScholarshipForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  const title = ($("#schTitle")?.value || "").trim();
  const country = ($("#schCountry")?.value || "").trim();
  const university = ($("#schUniversity")?.value || "").trim();
  const degree = $("#schDegree")?.value || "بكالوريوس";
  const funding = $("#schFunding")?.value || "ممولة بالكامل";
  const deadline = ($("#schDeadline")?.value || "").trim();
  const applyUrl = safeUrl($("#schApplyUrl")?.value || "");
  const rawImage = ($("#schImageUrl")?.value || "").trim();
  const image = rawImage ? safeUrl(rawImage) : "";
  const description = ($("#schDescription")?.value || "").trim();
  const requirements = ($("#schRequirements")?.value || "").trim();

  if (!title || !country || !applyUrl) {
    return showMsg("#schFormMsg", "تأكد من إدخال اسم المنحة والدولة ورابط تقديم صحيح يبدأ بـ https://");
  }
  if (rawImage && !image) {
    return showMsg("#schFormMsg", "رابط الصورة يجب أن يبدأ بـ https:// أو http://");
  }

  try {
    await addDoc(collection(db, "scholarships"), {
      title,
      country,
      university,
      degree,
      funding,
      deadline,
      applyUrl,
      image,
      description,
      requirements,
      createdAt: serverTimestamp()
    });
    $("#addScholarshipForm").reset();
    showMsg("#schFormMsg", "تم نشر المنحة بنجاح.", true);
    toast("تمت إضافة المنحة ونشرها في الموقع.");
    await loadScholarshipsAdmin();
  } catch (err) {
    console.error(err);
    showMsg("#schFormMsg", "تعذر نشر المنحة. تحقق من الاتصال.");
  }
});

/* ---------- 5. إدارة البنرات الإعلانية ---------- */
async function loadBannersAdmin() {
  const box = $("#bannersAdminList");
  if (!box) return;

  try {
    const snap = await getDocs(collection(db, "banners"));
    const items = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999));

    if (!items.length) {
      box.innerHTML = `<p class="muted">لا توجد بنرات مضافة بعد.</p>`;
      return;
    }

    box.innerHTML = items.map(b => {
      const isActive = b.active !== false;
      const link = safeUrl(b.link || "");
      return `
        <div class="dash-item" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <strong>${esc(b.title || "بنر")} <span class="status-pill ${isActive ? "done" : ""}">${isActive ? "مفعّل" : "موقوف"}</span></strong>
            <small>الترتيب: ${esc(b.order ?? 1)} ${link ? `• الرابط: ${esc(link)}` : ""}</small>
          </div>
          <div class="admin-actions-row">
            <button class="btn btn-outline toggle-banner-btn" type="button" data-id="${esc(b.id)}" data-active="${isActive ? "1" : "0"}">${isActive ? "إيقاف" : "تفعيل"}</button>
            <button class="btn btn-outline del-banner-btn" type="button" data-id="${esc(b.id)}" style="color:#c0392b;">حذف</button>
          </div>
        </div>
      `;
    }).join("");
  } catch (err) {
    console.error(err);
    box.innerHTML = `<p class="muted">تعذر تحميل البنرات.</p>`;
  }
}

$("#addBannerForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  const title = ($("#bannerTitle")?.value || "").trim();
  const order = Math.max(1, Number($("#bannerOrder")?.value) || 1);
  const rawImg = ($("#bannerImageUrl")?.value || "").trim();
  const rawLink = ($("#bannerLinkUrl")?.value || "").trim();
  const image = rawImg ? safeUrl(rawImg) : "";
  const link = rawLink ? safeUrl(rawLink) : "";
  const active = Boolean($("#bannerActive")?.checked);

  if (!title) return showMsg("#bannerFormMsg", "اكتب عنوان البنر أولاً.");
  if (rawImg && !image) return showMsg("#bannerFormMsg", "رابط الصورة يجب أن يبدأ بـ https://");
  if (rawLink && !link) return showMsg("#bannerFormMsg", "رابط الانتقال يجب أن يبدأ بـ https://");

  try {
    await addDoc(collection(db, "banners"), {
      title,
      order,
      image,
      link,
      active,
      createdAt: serverTimestamp()
    });
    $("#addBannerForm").reset();
    if ($("#bannerOrder")) $("#bannerOrder").value = "1";
    if ($("#bannerActive")) $("#bannerActive").checked = true;
    showMsg("#bannerFormMsg", "تمت إضافة البنر بنجاح.", true);
    toast("تمت إضافة البنر الإعلاني.");
    await loadBannersAdmin();
  } catch (err) {
    console.error(err);
    showMsg("#bannerFormMsg", "تعذر إضافة البنر.");
  }
});

/* ---------- أحداث التبويبات والأزرار ---------- */
document.querySelectorAll("[data-admin-tab]").forEach(btn => {
  btn.addEventListener("click", () => switchAdminTab(btn.dataset.adminTab));
});

$("#studentSearchInput")?.addEventListener("input", renderStudentsList);

document.addEventListener("click", async e => {
  const inspectBtn = e.target.closest(".inspect-student-btn");
  if (inspectBtn) return inspectStudent(inspectBtn.dataset.uid);

  const statusBtn = e.target.closest(".card-status-btn");
  if (statusBtn) {
    try {
      await updateDoc(doc(db, "membership_requests", statusBtn.dataset.id), {
        status: statusBtn.dataset.status,
        updatedAt: serverTimestamp()
      });
      toast(`تم تحديث الحالة إلى: ${statusBtn.dataset.status}`);
      return loadMembershipRequests();
    } catch (err) {
      console.error(err);
      toast("تعذر تحديث الحالة.");
    }
    return;
  }

  const delCardBtn = e.target.closest(".del-card-req-btn");
  if (delCardBtn) {
    if (!confirm("هل تريد حذف طلب كرت العضوية؟")) return;
    try {
      await deleteDoc(doc(db, "membership_requests", delCardBtn.dataset.id));
      toast("تم حذف الطلب.");
      return loadMembershipRequests();
    } catch (err) {
      console.error(err);
      toast("تعذر حذف الطلب.");
    }
    return;
  }

  const saveReplyBtn = e.target.closest(".save-consult-reply-btn");
  if (saveReplyBtn) {
    const id = saveReplyBtn.dataset.id;
    const input = document.querySelector(`.consult-reply-input[data-id="${CSS.escape(id)}"]`);
    const adminReply = (input?.value || "").trim();
    try {
      await updateDoc(doc(db, "consultations", id), {
        adminReply,
        updatedAt: serverTimestamp()
      });
      toast("تم حفظ رد الإدارة.");
    } catch (err) {
      console.error(err);
      toast("تعذر حفظ الرد.");
    }
    return;
  }

  const consultStatusBtn = e.target.closest(".consult-status-btn");
  if (consultStatusBtn) {
    try {
      await updateDoc(doc(db, "consultations", consultStatusBtn.dataset.id), {
        status: consultStatusBtn.dataset.status,
        updatedAt: serverTimestamp()
      });
      toast(`تم تحديث حالة الاستشارة إلى: ${consultStatusBtn.dataset.status}`);
      return loadConsultations();
    } catch (err) {
      console.error(err);
      toast("تعذر تحديث حالة الاستشارة.");
    }
    return;
  }

  const delConsultBtn = e.target.closest(".del-consult-btn");
  if (delConsultBtn) {
    if (!confirm("هل تريد حذف طلب الاستشارة نهائياً؟")) return;
    try {
      await deleteDoc(doc(db, "consultations", delConsultBtn.dataset.id));
      toast("تم حذف الاستشارة.");
      return loadConsultations();
    } catch (err) {
      console.error(err);
      toast("تعذر حذف الاستشارة.");
    }
    return;
  }

  const delSchBtn = e.target.closest(".del-sch-btn");
  if (delSchBtn) {
    if (!confirm("هل تريد حذف هذه المنحة من الموقع؟")) return;
    try {
      await deleteDoc(doc(db, "scholarships", delSchBtn.dataset.id));
      toast("تم حذف المنحة.");
      return loadScholarshipsAdmin();
    } catch (err) {
      console.error(err);
      toast("تعذر حذف المنحة.");
    }
    return;
  }

  const toggleBannerBtn = e.target.closest(".toggle-banner-btn");
  if (toggleBannerBtn) {
    const currentlyActive = toggleBannerBtn.dataset.active === "1";
    try {
      await updateDoc(doc(db, "banners", toggleBannerBtn.dataset.id), {
        active: !currentlyActive
      });
      toast(currentlyActive ? "تم إيقاف البنر." : "تم تفعيل البنر.");
      return loadBannersAdmin();
    } catch (err) {
      console.error(err);
      toast("تعذر تحديث حالة البنر.");
    }
    return;
  }

  const delBannerBtn = e.target.closest(".del-banner-btn");
  if (delBannerBtn) {
    if (!confirm("هل تريد حذف هذا البنر نهائياً؟")) return;
    try {
      await deleteDoc(doc(db, "banners", delBannerBtn.dataset.id));
      toast("تم حذف البنر.");
      return loadBannersAdmin();
    } catch (err) {
      console.error(err);
      toast("تعذر حذف البنر.");
    }
  }
});

$("#logoutBtn")?.addEventListener("click", async () => {
  try { await signOut(auth); } finally { window.location.replace("index.html"); }
});

if (!firebaseReady) {
  window.location.replace("index.html");
} else {
  onAuthStateChanged(auth, async user => {
    if (!user) return window.location.replace("index.html");
    if (user.uid !== ADMIN_UID) return window.location.replace("dashboard.html");
    if ($("#adminMeta")) $("#adminMeta").textContent = `مسجّل الدخول كمدير (${user.email || ""})`;
    await loadStudents();
    await Promise.all([
      loadMembershipRequests(),
      loadConsultations(),
      loadScholarshipsAdmin(),
      loadBannersAdmin()
    ]);
  });
}

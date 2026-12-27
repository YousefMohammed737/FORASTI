import { db, auth, firebaseReady } from "./firebase.js";

import {
  collection,
  getDocs,
  addDoc,
  query,
  orderBy,
  limit,
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  onAuthStateChanged,
  signOut,
  updateProfile,
  setPersistence,
  browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const $ = s => document.querySelector(s);
const ADMIN_UID = "eafNPIQL4RRd3XpsuWERt7I2Hdf1";

const PAGE_TITLES = {
  home: "فرصتي | بوابتك إلى المنح الدراسية",
  scholarships: "المنح الدراسية | فرصتي",
  categories: "التصنيفات | فرصتي",
  consultations: "الاستشارات والتواصل | فرصتي",
  articles: "المقالات والنصائح | فرصتي",
  about: "من نحن | فرصتي"
};

let scholarships = [];
let banners = [];
let selectedCategory = "";
let currentUser = null;
let currentProfile = {};
let authCheckTimer = null;
let isSigningOut = false;
let activeBannerIndex = 0;
let bannerTimer = null;
let activeScholarshipId = null;

const demoScholarships = [
  {
    id: "demo1",
    title: "منحة الحكومة التركية",
    country: "تركيا",
    university: "جامعات تركية",
    degree: "بكالوريوس",
    funding: "ممولة بالكامل",
    deadline: "2027-02-20",
    description: "فرصة للطلاب الدوليين للدراسة في الجامعات التركية.",
    requirements: "شهادة الثانوية، كشف علامات، جواز سفر، رسالة دافع.",
    applyUrl: "https://www.turkiyeburslari.gov.tr/",
    image: ""
  },
  {
    id: "demo2",
    title: "منح إيراسموس موندوس",
    country: "دول الاتحاد الأوروبي",
    university: "جامعات أوروبية متعددة",
    degree: "ماجستير",
    funding: "ممولة بالكامل",
    deadline: "2027-01-15",
    description: "برامج ماجستير مشتركة في جامعات أوروبية.",
    requirements: "شهادة بكالوريوس، سيرة ذاتية، رسالة دافع، توصيات.",
    applyUrl: "https://erasmus-plus.ec.europa.eu/",
    image: ""
  },
  {
    id: "demo3",
    title: "منحة جامعة دولية للبحث",
    country: "متعدد",
    university: "جامعات متعددة",
    degree: "دكتوراه",
    funding: "تمويل جزئي",
    deadline: "2027-03-01",
    description: "فرص بحثية لطلبة الدكتوراه في مجالات متنوعة.",
    requirements: "شهادة ماجستير ومقترح بحثي.",
    applyUrl: "https://www.scholarshipportal.com/",
    image: ""
  }
];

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
    const parsed = new URL(trimmed, window.location.origin);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch (_) {}
  return "";
}

function safeCssUrl(url = "") {
  const clean = safeUrl(url);
  return clean ? clean.replace(/['"()\\]/g, ch => "%" + ch.charCodeAt(0).toString(16)) : "";
}

function showMessage(selector, message, success = false) {
  const el = $(selector);
  if (!el) return;
  el.textContent = message;
  el.style.color = success ? "#2ecc71" : "#ff8a80";
}

function openModal(id) {
  const el = $("#" + id);
  if (el) el.classList.remove("hidden");
}

function closeModal(id) {
  const el = $("#" + id);
  if (el) el.classList.add("hidden");
}

function closeAllModals() {
  document.querySelectorAll(".modal").forEach(m => m.classList.add("hidden"));
}

function closeStudentDropdown() {
  $("#studentAccountDropdown")?.classList.add("hidden");
}

function requireFirebase() {
  if (!firebaseReady) {
    toast("يجب إكمال إعداد Firebase أولاً.");
    return false;
  }
  return true;
}

function getDegrees(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value) return [value];
  return [];
}

function isValidEmailFormat(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/* ---------- نظام الصفحات المستقلة ---------- */
function getPageFromHash() {
  const raw = window.location.hash.replace(/^#/, "").trim();
  return Object.prototype.hasOwnProperty.call(PAGE_TITLES, raw) ? raw : "home";
}

function showPage(pageName, updateHistory = true) {
  const target = Object.prototype.hasOwnProperty.call(PAGE_TITLES, pageName) ? pageName : "home";

  document.querySelectorAll(".page-view[data-page]").forEach(view => {
    view.classList.toggle("hidden", view.dataset.page !== target);
  });

  document.querySelectorAll("#mainNav a[data-page-link]").forEach(link => {
    link.classList.toggle("nav-active", link.dataset.pageLink === target);
  });

  $("#mainNav")?.classList.remove("open");
  document.title = PAGE_TITLES[target];

  if (updateHistory) {
    const nextHash = `#${target}`;
    if (window.location.hash !== nextHash) {
      history.pushState({ page: target }, "", nextHash);
    }
  }

  window.scrollTo(0, 0);
}

document.addEventListener("click", event => {
  const closeBtn = event.target.closest("[data-close]");
  if (closeBtn) {
    closeModal(closeBtn.dataset.close);
    return;
  }
  if (event.target.classList.contains("modal")) {
    event.target.classList.add("hidden");
    return;
  }
  if (!event.target.closest(".student-menu-wrap")) {
    closeStudentDropdown();
  }

  const pageLink = event.target.closest("[data-page-link]");
  if (pageLink) {
    event.preventDefault();
    showPage(pageLink.dataset.pageLink, true);
  }
});

window.addEventListener("hashchange", () => showPage(getPageFromHash(), false));
window.addEventListener("popstate", () => showPage(getPageFromHash(), false));

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeAllModals();
    closeStudentDropdown();
  }
});

function syncConsultationUserFields(user) {
  const nameVal = currentProfile.name || user?.displayName || "";
  const phoneVal = currentProfile.whatsapp || "";
  if ($("#consultationStudentName") && !$("#consultationStudentName").value && nameVal) {
    $("#consultationStudentName").value = nameVal;
  }
  if ($("#consultationStudentPhone") && !$("#consultationStudentPhone").value && phoneVal) {
    $("#consultationStudentPhone").value = phoneVal;
  }
  if ($("#quickConsultName") && !$("#quickConsultName").value && nameVal) {
    $("#quickConsultName").value = nameVal;
  }
  if ($("#quickConsultPhone") && !$("#quickConsultPhone").value && phoneVal) {
    $("#quickConsultPhone").value = phoneVal;
  }
}

function updateAccountButtons(user) {
  const studentBtn = $("#studentAccountOpen");
  const adminBtn = $("#loginOpen");
  const dropdownDashLink = $("#studentAccountDropdown a");
  const isAdminUser = Boolean(user && user.uid === ADMIN_UID);

  if (studentBtn) {
    if (isAdminUser) {
      studentBtn.innerHTML = `<span class="student-account-icon" aria-hidden="true">🛡️</span><span>الإدارة ▾</span>`;
      studentBtn.setAttribute("aria-label", "خيارات حساب الإدارة");
    } else if (user) {
      const firstName = (currentProfile.name || user.displayName || "حسابي").split(" ")[0];
      studentBtn.innerHTML = `<span class="student-account-icon" aria-hidden="true">👤</span><span>${esc(firstName)} ▾</span>`;
      studentBtn.setAttribute("aria-label", "خيارات حساب الطالب");
    } else {
      studentBtn.innerHTML = `<span class="student-account-icon" aria-hidden="true">👤</span><span>حساب الطالب</span>`;
      studentBtn.setAttribute("aria-label", "تسجيل حساب الطالب");
      closeStudentDropdown();
    }
  }

  if (dropdownDashLink) {
    if (isAdminUser) {
      dropdownDashLink.href = "admin.html";
      dropdownDashLink.textContent = "لوحة الإدارة";
    } else {
      dropdownDashLink.href = "dashboard.html";
      dropdownDashLink.textContent = "لوحتي";
    }
  }

  if (adminBtn) {
    if (isAdminUser) {
      adminBtn.classList.remove("hidden");
      adminBtn.style.display = "inline-flex";
      adminBtn.textContent = "لوحة الإدارة";
    } else {
      adminBtn.classList.add("hidden");
      adminBtn.style.display = "";
    }
  }
}

function populateCountryFilter() {
  const select = $("#countryFilter");
  if (!select) return;
  const countries = [...new Set(
    scholarships.map(s => String(s.country || "").trim()).filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "ar"));
  select.innerHTML =
    `<option value="">كل الدول</option>` +
    countries.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
}

async function loadData() {
  if (!firebaseReady) {
    scholarships = demoScholarships;
    banners = [];
    populateCountryFilter();
    renderScholarships();
    renderBanners();
    if ($("#heroScholarshipCount")) $("#heroScholarshipCount").textContent = scholarships.length;
    return;
  }

  try {
    const [scholarshipSnap, bannerSnap] = await Promise.all([
      getDocs(query(collection(db, "scholarships"), orderBy("createdAt", "desc"), limit(60))),
      getDocs(query(collection(db, "banners"), orderBy("order", "asc")))
    ]);
    scholarships = scholarshipSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    banners = bannerSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (!scholarships.length) scholarships = demoScholarships;
  } catch (error) {
    console.error(error);
    scholarships = demoScholarships;
    banners = [];
  }

  populateCountryFilter();
  renderScholarships();
  renderBanners();
  if ($("#heroScholarshipCount")) {
    $("#heroScholarshipCount").textContent = scholarships.length;
  }
}

function renderScholarships() {
  const grid = $("#scholarshipGrid");
  if (!grid) return;

  const term = ($("#searchInput")?.value || "").trim().toLowerCase();
  const degree = $("#degreeFilter")?.value || "";
  const country = $("#countryFilter")?.value || "";
  const funding = $("#fundingFilter")?.value || "";

  const list = scholarships.filter(s => {
    const degrees = getDegrees(s.degree);
    const categoryMatch = !selectedCategory || s.funding === selectedCategory || degrees.includes(selectedCategory);
    const degreeMatch = !degree || degrees.includes(degree);
    const countryMatch = !country || String(s.country || "").trim() === country;
    const fundingMatch = !funding || String(s.funding || "").trim() === funding;
    const searchMatch = !term || [
      s.title, s.country, s.university, degrees.join(" "), s.description
    ].join(" ").toLowerCase().includes(term);
    return categoryMatch && degreeMatch && countryMatch && fundingMatch && searchMatch;
  });

  grid.innerHTML = list.map(s => {
    const imgCss = safeCssUrl(s.image);
    const applyHref = safeUrl(s.applyUrl) || "#";
    const isExternal = applyHref !== "#";
    return `
      <article class="scholarship-card">
        <div class="scholarship-image" style="${imgCss ? `background-image:url('${esc(imgCss)}')` : ""}">
          <span>${esc(s.funding || "فرصة تعليمية")}</span>
          <b>🎓</b>
        </div>
        <div class="scholarship-content">
          <div class="card-meta">
            <span>🌍 ${esc(s.country || "دولي")}</span>
            <span>${esc(getDegrees(s.degree).join("، "))}</span>
          </div>
          <h3>${esc(s.title)}</h3>
          <p>${esc(s.university || "جهة مانحة")}</p>
          <div class="card-deadline">
            <span>آخر موعد للتقديم</span>
            <strong>${esc(s.deadline || "راجع الموقع الرسمي")}</strong>
          </div>
          <a class="card-link" href="${esc(applyHref)}" ${isExternal ? 'target="_blank" rel="noopener noreferrer"' : ""}>
            تفاصيل وطريقة التقديم ←
          </a>
          <button type="button" class="details-button apply-scholarship-btn" data-id="${esc(s.id)}">
            تجهيز مستندات المنحة
          </button>
        </div>
      </article>
    `;
  }).join("");

  if ($("#emptyState")) {
    $("#emptyState").classList.toggle("hidden", list.length !== 0);
  }
}

function resetAllFilters() {
  selectedCategory = "";
  if ($("#searchInput")) $("#searchInput").value = "";
  if ($("#degreeFilter")) $("#degreeFilter").value = "";
  if ($("#countryFilter")) $("#countryFilter").value = "";
  if ($("#fundingFilter")) $("#fundingFilter").value = "";
  document.querySelectorAll(".chip").forEach(chip => {
    chip.classList.toggle("active", chip.dataset.category === "");
  });
  renderScholarships();
}

function showBannerSlide(index) {
  const slides = document.querySelectorAll("#bannerSlider .banner-slide");
  const dots = document.querySelectorAll("#bannerDots i");
  if (!slides.length) return;
  activeBannerIndex = ((index % slides.length) + slides.length) % slides.length;
  slides.forEach((slide, i) => slide.classList.toggle("hidden", i !== activeBannerIndex));
  dots.forEach((dot, i) => dot.classList.toggle("active", i === activeBannerIndex));
}

function startBannerAutoPlay(total) {
  clearInterval(bannerTimer);
  if (total <= 1) return;
  bannerTimer = setInterval(() => showBannerSlide(activeBannerIndex + 1), 4500);
}

function renderBanners() {
  const el = $("#bannerSlider");
  if (!el) return;
  clearInterval(bannerTimer);
  activeBannerIndex = 0;

  const activeBanners = banners.filter(b => b.active !== false);

  if (!activeBanners.length) {
    el.innerHTML = `
      <div class="banner-placeholder">
        <span>مساحة البنرات الإعلانية</span>
        <small>تظهر هنا الإعلانات والفرص المميزة التي تضيفها من لوحة الإدارة</small>
      </div>
    `;
    if ($("#bannerDots")) $("#bannerDots").innerHTML = "";
    return;
  }

  el.innerHTML = activeBanners.map((b, i) => {
    const imgCss = safeCssUrl(b.image);
    const linkHref = safeUrl(b.link);
    return `
      <a class="banner-slide ${i !== 0 ? "hidden" : ""}"
        href="${esc(linkHref || "#scholarships")}"
        ${linkHref ? 'target="_blank" rel="noopener noreferrer"' : 'data-page-link="scholarships"'}
        style="${imgCss ? `background-image:linear-gradient(180deg, rgba(7,22,41,0.18), rgba(7,22,41,0.72)), url('${esc(imgCss)}')` : "background:linear-gradient(125deg,#0d2948,#1767b2)"}">
        <span>${esc(b.title || "فرصة مميزة")}</span>
      </a>
    `;
  }).join("");

  if ($("#bannerDots")) {
    $("#bannerDots").innerHTML = activeBanners
      .map((_, i) => `<i class="${i === 0 ? "active" : ""}" data-banner-index="${i}" style="cursor:pointer;"></i>`)
      .join("");
  }

  startBannerAutoPlay(activeBanners.length);
}

function setAuthTab(tab) {
  document.querySelectorAll("[data-auth-tab]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.authTab === tab);
  });
  $("#studentLoginForm")?.classList.toggle("hidden", tab !== "login");
  $("#studentRegisterForm")?.classList.toggle("hidden", tab !== "register");
  showMessage("#studentLoginMessage", "");
  showMessage("#studentRegisterMessage", "");
}

async function loadUserProfile(user) {
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    currentProfile = snap.exists() ? snap.data() : {};
    updateAccountButtons(user);
    syncConsultationUserFields(user);
  } catch (err) {
    console.error(err);
  }
}

function handleVerifyEmailPreview() {
  const email = ($("#studentRegisterEmail")?.value || "").trim().toLowerCase();
  if (!email || !isValidEmailFormat(email) || email.endsWith("@gmial.com") || email.endsWith("@gamil.com")) {
    showMessage("#studentRegisterMessage", "اكتب بريداً إلكترونياً صحيحاً أولاً ليتم تجهيز رابط التحقق.");
    return;
  }
  $("#emailVerificationBox")?.classList.remove("hidden");
  showMessage("#studentRegisterMessage", "تم فحص البريد؛ عند الضغط على (إنشاء حسابي الآن) سنرسل رابط التحقق إلى بريدك.", true);
}

async function registerStudent(event) {
  event.preventDefault();
  if (!requireFirebase()) return;

  const name = $("#studentRegisterName").value.trim();
  const email = $("#studentRegisterEmail").value.trim().toLowerCase();
  const countryCode = $("#studentWhatsappCode").value;
  const whatsappNumber = $("#studentWhatsappNumber").value.trim();
  const password = $("#studentRegisterPassword").value;
  const confirmPassword = $("#studentRegisterConfirm").value;
  const confirmed = $("#confirmDataCheckbox")?.checked;

  if (!name || !email || !whatsappNumber || !password) {
    showMessage("#studentRegisterMessage", "يرجى تعبئة جميع الحقول.");
    return;
  }

  if (!isValidEmailFormat(email) || email.endsWith("@gmial.com") || email.endsWith("@gamil.com")) {
    showMessage("#studentRegisterMessage", "تحقق من كتابة البريد الإلكتروني بشكل صحيح (مثل example@gmail.com).");
    return;
  }

  if (password.length < 8) {
    showMessage("#studentRegisterMessage", "كلمة المرور يجب أن تكون 8 أحرف على الأقل.");
    return;
  }

  if (password !== confirmPassword) {
    showMessage("#studentRegisterMessage", "كلمتا المرور غير متطابقتين.");
    return;
  }

  if (!confirmed) {
    showMessage("#studentRegisterMessage", "يرجى تأكيد أن بياناتك وبريدك الإلكتروني صحيحة قبل إنشاء الحساب.");
    return;
  }

  const whatsapp = countryCode + whatsappNumber.replace(/\D/g, "");

  try {
    await setPersistence(auth, browserLocalPersistence);
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: name });

    await setDoc(doc(db, "users", cred.user.uid), {
      uid: cred.user.uid,
      name,
      email,
      whatsapp,
      country: "",
      studentYear: String(new Date().getFullYear()),
      education: "",
      major: "",
      adminNotes: "",
      createdAt: serverTimestamp()
    }, { merge: true });

    try {
      await sendEmailVerification(cred.user);
    } catch (verifyErr) {
      console.warn("Verification email notice:", verifyErr);
    }

    $("#studentRegisterForm").reset();
    $("#emailVerificationBox")?.classList.add("hidden");
    closeModal("studentAuthModal");
    toast("تم إنشاء حسابك وإرسال رابط تحقق إلى بريدك الإلكتروني...");
    window.location.href = "dashboard.html";
  } catch (error) {
    console.error(error);
    let msg = "تعذر إنشاء الحساب.";
    if (error.code === "auth/email-already-in-use") msg = "هذا البريد مسجل مسبقاً. سجل الدخول بدلاً من إنشاء حساب جديد.";
    else if (error.code === "auth/invalid-email") msg = "البريد الإلكتروني غير صحيح.";
    else if (error.code === "auth/weak-password") msg = "كلمة المرور ضعيفة.";
    showMessage("#studentRegisterMessage", msg);
  }
}

async function handleForgotPassword() {
  if (!requireFirebase()) return;
  const email = ($("#studentLoginEmail")?.value || "").trim().toLowerCase();
  if (!email || !isValidEmailFormat(email)) {
    showMessage("#studentLoginMessage", "اكتب بريدك الإلكتروني في خانة البريد أولاً لإرسال رابط استعادة كلمة المرور.");
    return;
  }

  try {
    await sendPasswordResetEmail(auth, email);
    showMessage("#studentLoginMessage", "تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني (تحقق من الوارد والرسائل غير المرغوب فيها).", true);
    toast("تم إرسال رابط استعادة كلمة المرور إلى بريدك.");
  } catch (error) {
    console.error(error);
    showMessage("#studentLoginMessage", "تعذر إرسال رابط الاستعادة. تأكد من صحة البريد الإلكتروني.");
  }
}

async function loginStudent(event) {
  event.preventDefault();
  if (!requireFirebase()) return;

  const email = $("#studentLoginEmail").value.trim();
  const password = $("#studentLoginPassword").value;

  try {
    await setPersistence(auth, browserLocalPersistence);
    const cred = await signInWithEmailAndPassword(auth, email, password);

    if (cred.user.uid === ADMIN_UID) {
      $("#studentLoginForm").reset();
      closeModal("studentAuthModal");
      window.location.href = "admin.html";
      return;
    }

    await setDoc(doc(db, "users", cred.user.uid), {
      uid: cred.user.uid,
      name: cred.user.displayName || email.split("@")[0],
      email: cred.user.email || email
    }, { merge: true });

    $("#studentLoginForm").reset();
    closeModal("studentAuthModal");
    toast("تم تسجيل الدخول بنجاح...");
    window.location.href = "dashboard.html";
  } catch (error) {
    console.error(error);
    showMessage("#studentLoginMessage", "تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور.");
  }
}

async function sendConsultationData(payload, msgSelector, resetFormEl, modalToClose = "") {
  if (!requireFirebase()) return;

  const activeUser = currentUser || auth.currentUser;
  const studentName = payload.studentName || currentProfile.name || activeUser?.displayName || "";
  const studentPhone = payload.studentPhone || currentProfile.whatsapp || "";

  if (!studentName || !studentPhone || !payload.type || !payload.education || !payload.major || !payload.details) {
    showMessage(msgSelector, "يرجى تعبئة جميع الحقول المطلوبة.");
    return;
  }

  const submitBtn = resetFormEl?.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;

  try {
    await addDoc(collection(db, "consultations"), {
      uid: activeUser ? activeUser.uid : "guest",
      studentName,
      studentEmail: activeUser?.email || "",
      studentWhatsapp: studentPhone,
      type: payload.type,
      education: payload.education,
      major: payload.major,
      preferredTime: payload.preferredTime || "",
      details: payload.details,
      status: "قيد المراجعة",
      createdAt: serverTimestamp()
    });

    resetFormEl?.reset();
    syncConsultationUserFields(activeUser);
    showMessage(msgSelector, "تم إرسال طلب الاستشارة بنجاح وسنتواصل معك قريباً.", true);
    toast("تم إرسال طلب الاستشارة بنجاح.");
    if (modalToClose) {
      setTimeout(() => closeModal(modalToClose), 900);
    }
  } catch (error) {
    console.error(error);
    showMessage(msgSelector, "تعذر إرسال الطلب. تحقق من الاتصال أو قواعد Firestore.");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

async function submitConsultation(event) {
  event.preventDefault();
  await sendConsultationData(
    {
      studentName: ($("#consultationStudentName")?.value || "").trim(),
      studentPhone: ($("#consultationStudentPhone")?.value || "").trim(),
      type: ($("#consultationType")?.value || "").trim(),
      education: ($("#consultationEducation")?.value || "").trim(),
      major: ($("#consultationMajor")?.value || "").trim(),
      preferredTime: ($("#consultationPreferredTime")?.value || "").trim(),
      details: ($("#consultationDetails")?.value || "").trim()
    },
    "#consultationMessage",
    $("#consultationForm")
  );
}

async function submitQuickConsultation(event) {
  event.preventDefault();
  await sendConsultationData(
    {
      studentName: ($("#quickConsultName")?.value || "").trim(),
      studentPhone: ($("#quickConsultPhone")?.value || "").trim(),
      type: ($("#quickConsultType")?.value || "").trim(),
      education: ($("#quickConsultEducation")?.value || "").trim(),
      major: ($("#quickConsultMajor")?.value || "").trim(),
      preferredTime: ($("#quickConsultTime")?.value || "").trim(),
      details: ($("#quickConsultDetails")?.value || "").trim()
    },
    "#quickConsultMessage",
    $("#quickConsultationForm"),
    "consultationModal"
  );
}

async function openScholarshipApplication(scholarshipId) {
  const scholarship = scholarships.find(s => s.id === scholarshipId);
  if (!scholarship) return;

  const activeUser = currentUser || auth.currentUser;
  if (!activeUser) {
    toast("سجل الدخول إلى حساب الطالب أولاً.");
    setAuthTab("login");
    openModal("studentAuthModal");
    return;
  }

  activeScholarshipId = scholarship.id;
  showMessage("#applyDocumentsMessage", "");

  if ($("#applyScholarshipTitle")) {
    $("#applyScholarshipTitle").textContent = scholarship.title;
  }

  const requirements = String(scholarship.requirements || "")
    .split(/[,،\n]/)
    .map(item => item.trim())
    .filter(Boolean);

  if ($("#applyRequiredDocuments")) {
    $("#applyRequiredDocuments").innerHTML = `
      <strong style="display:block;text-align:right;margin-bottom:6px;color:#102b4e;">المستندات المطلوبة لهذه المنحة:</strong>
      <ul style="margin:0 0 14px;padding-right:18px;text-align:right;font-size:13px;color:#42566b;">
        ${requirements.length
          ? requirements.map(item => `<li>${esc(item)}</li>`).join("")
          : "<li>راجع شروط المنحة في موقعها الرسمي.</li>"}
      </ul>
    `;
  }

  const savedBox = $("#applySavedDocuments");
  if (savedBox) {
    savedBox.innerHTML = `<p style="font-size:12.5px;color:#718096;">جارٍ تحميل مستنداتك المحفوظة...</p>`;
  }

  openModal("scholarshipApplyModal");

  if (!firebaseReady || !savedBox) return;

  try {
    const [docsSnap, savedSnap] = await Promise.all([
      getDocs(collection(db, "users", activeUser.uid, "documents")),
      getDoc(doc(db, "users", activeUser.uid, "scholarship_checklists", scholarship.id))
    ]);

    const userDocs = docsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const checkedIds = new Set(savedSnap.exists() ? (savedSnap.data().selectedDocIds || []) : []);

    if (!userDocs.length) {
      savedBox.innerHTML = `
        <div style="background:#f8fbfe;border:1px solid #dce5ee;border-radius:10px;padding:12px;text-align:right;font-size:12.5px;margin-bottom:10px;">
          لم ترفع مستندات في ملفك بعد.
          <a href="dashboard.html" style="color:#1767b2;font-weight:800;text-decoration:underline;">انتقل لملفي الدراسي لرفع مستنداتك ←</a>
        </div>
      `;
      return;
    }

    savedBox.innerHTML = `
      <strong style="display:block;text-align:right;margin-bottom:8px;color:#102b4e;">حدد مستنداتك الجاهزة من ملفك:</strong>
      <div style="display:grid;gap:6px;margin-bottom:12px;text-align:right;">
        ${userDocs.map(d => `
          <label style="display:flex;align-items:center;gap:8px;background:#f8fbfe;border:1px solid #dce5ee;border-radius:9px;padding:8px 10px;cursor:pointer;">
            <input type="checkbox" class="apply-doc-check" value="${esc(d.id)}" ${checkedIds.has(d.id) ? "checked" : ""} style="width:16px;height:16px;min-height:16px;">
            <span style="font-size:12.5px;color:#172b42;">${esc(d.title || d.category)}</span>
          </label>
        `).join("")}
      </div>
    `;
  } catch (err) {
    console.error(err);
    savedBox.innerHTML = `<p style="font-size:12.5px;color:#c0392b;">تعذر تحميل مستنداتك المحفوظة.</p>`;
  }
}

async function saveScholarshipChecklist() {
  const activeUser = currentUser || auth.currentUser;
  if (!requireFirebase() || !activeUser || !activeScholarshipId) return;

  const selectedDocIds = [...document.querySelectorAll(".apply-doc-check:checked")].map(el => el.value);

  try {
    await setDoc(doc(db, "users", activeUser.uid, "scholarship_checklists", activeScholarshipId), {
      scholarshipId: activeScholarshipId,
      selectedDocIds,
      updatedAt: serverTimestamp()
    }, { merge: true });
    showMessage("#applyDocumentsMessage", "تم حفظ اختياراتك لهذه المنحة بنجاح.", true);
    toast("تم حفظ اختيارات المستندات.");
  } catch (err) {
    console.error(err);
    showMessage("#applyDocumentsMessage", "تعذر حفظ الاختيارات. حاول مرة أخرى.");
  }
}

$("#searchForm")?.addEventListener("submit", e => { e.preventDefault(); renderScholarships(); });
$("#degreeFilter")?.addEventListener("change", renderScholarships);
$("#countryFilter")?.addEventListener("change", renderScholarships);
$("#fundingFilter")?.addEventListener("change", renderScholarships);
$("#searchInput")?.addEventListener("input", renderScholarships);
$("#resetSearch")?.addEventListener("click", resetAllFilters);
$("#emptyResetSearch")?.addEventListener("click", resetAllFilters);
$("#showAllScholarshipsBtn")?.addEventListener("click", resetAllFilters);

$("#bannerDots")?.addEventListener("click", event => {
  const dot = event.target.closest("i[data-banner-index]");
  if (!dot) return;
  showBannerSlide(Number(dot.dataset.bannerIndex));
  startBannerAutoPlay(document.querySelectorAll("#bannerSlider .banner-slide").length);
});

$("#categoryChips")?.addEventListener("click", event => {
  const btn = event.target.closest("button[data-category]");
  if (!btn) return;
  selectedCategory = btn.dataset.category;
  document.querySelectorAll(".chip").forEach(chip => chip.classList.toggle("active", chip === btn));
  renderScholarships();
});

document.querySelectorAll(".category-card").forEach(card => {
  card.addEventListener("click", event => {
    event.preventDefault();
    selectedCategory = card.dataset.degree;
    if ($("#degreeFilter")) $("#degreeFilter").value = selectedCategory;
    document.querySelectorAll(".chip").forEach(chip => {
      chip.classList.toggle("active", chip.dataset.category === selectedCategory);
    });
    renderScholarships();
    showPage("scholarships", true);
  });
});

$("#menuToggle")?.addEventListener("click", () => $("#mainNav")?.classList.toggle("open"));

$("#loginOpen")?.addEventListener("click", () => {
  const activeUser = currentUser || auth.currentUser;
  if (activeUser && activeUser.uid === ADMIN_UID) {
    window.location.href = "admin.html";
  }
});

$("#studentAccountOpen")?.addEventListener("click", event => {
  event.stopPropagation();
  const activeUser = currentUser || auth.currentUser;
  if (activeUser) {
    $("#studentAccountDropdown")?.classList.toggle("hidden");
  } else {
    setAuthTab("login");
    openModal("studentAuthModal");
  }
});

$("#homeStudentLogoutBtn")?.addEventListener("click", async () => {
  if (isSigningOut) return;
  isSigningOut = true;
  closeStudentDropdown();
  try {
    if (firebaseReady) await signOut(auth);
  } catch (err) {
    console.error(err);
  } finally {
    currentUser = null;
    currentProfile = {};
    updateAccountButtons(null);
    isSigningOut = false;
    toast("تم تسجيل الخروج بنجاح.");
  }
});

$("#consultationOpen")?.addEventListener("click", () => {
  showMessage("#quickConsultMessage", "");
  syncConsultationUserFields(currentUser || auth.currentUser);
  openModal("consultationModal");
});

$("#loginForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!requireFirebase()) return;
  try {
    await setPersistence(auth, browserLocalPersistence);
    const cred = await signInWithEmailAndPassword(
      auth,
      $("#adminEmail").value,
      $("#adminPassword").value
    );
    if (cred.user.uid !== ADMIN_UID) {
      showMessage("#loginMessage", "هذا الحساب ليس حساب مدير الموقع.");
      return;
    }
    window.location.href = "admin.html";
  } catch (error) {
    console.error(error);
    showMessage("#loginMessage", "تحقق من البريد الإلكتروني وكلمة المرور.");
  }
});

document.querySelectorAll("[data-auth-tab]").forEach(button => {
  button.addEventListener("click", () => setAuthTab(button.dataset.authTab));
});

$("#verifyEmailActionBtn")?.addEventListener("click", handleVerifyEmailPreview);
$("#forgotPasswordBtn")?.addEventListener("click", handleForgotPassword);
$("#studentRegisterForm")?.addEventListener("submit", registerStudent);
$("#studentLoginForm")?.addEventListener("submit", loginStudent);
$("#consultationForm")?.addEventListener("submit", submitConsultation);
$("#quickConsultationForm")?.addEventListener("submit", submitQuickConsultation);
$("#saveScholarshipDocumentsBtn")?.addEventListener("click", saveScholarshipChecklist);

$("#scholarshipGrid")?.addEventListener("click", event => {
  const button = event.target.closest(".apply-scholarship-btn");
  if (!button) return;
  openScholarshipApplication(button.dataset.id);
});

if ($("#year")) $("#year").textContent = new Date().getFullYear();

updateAccountButtons(null);
showPage(getPageFromHash(), false);

if (firebaseReady) {
  onAuthStateChanged(auth, async user => {
    if (isSigningOut) return;
    clearTimeout(authCheckTimer);
    if (user) {
      currentUser = user;
      updateAccountButtons(currentUser);
      await loadUserProfile(currentUser);
    } else {
      authCheckTimer = setTimeout(() => {
        if (!auth.currentUser && !isSigningOut) {
          currentUser = null;
          currentProfile = {};
          updateAccountButtons(null);
        }
      }, 750);
    }
  });
}

loadData();

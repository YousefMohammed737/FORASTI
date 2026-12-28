(function () {
  if (document.getElementById("forastiAiBtn")) return;

  const style = document.createElement("style");
  style.textContent = `
    .fai-btn {
      position: fixed; right: 18px; bottom: 20px; z-index: 110;
      height: 48px; padding: 0 16px; border-radius: 999px;
      border: 1.5px solid rgba(247, 223, 153, 0.75);
      background: linear-gradient(135deg, #0b1b36, #183f7a);
      color: #f7df99; font-family: "Cairo", sans-serif; font-size: 13px; font-weight: 800;
      display: inline-flex; align-items: center; gap: 8px; cursor: pointer;
      box-shadow: 0 12px 28px rgba(11, 27, 54, 0.32); transition: transform .2s;
    }
    .fai-btn:hover { transform: translateY(-2px); }
    .fai-panel {
      position: fixed; right: 18px; bottom: 78px; z-index: 150;
      width: min(375px, calc(100vw - 24px)); height: min(530px, 72vh);
      background: #ffffff; border-radius: 22px; overflow: hidden;
      border: 1.5px solid rgba(214, 164, 62, 0.45);
      box-shadow: 0 24px 56px rgba(9, 23, 46, 0.28);
      display: none; flex-direction: column; font-family: "Cairo", sans-serif; direction: rtl;
    }
    .fai-panel.open { display: flex; }
    .fai-head {
      background: linear-gradient(135deg, #0b1b36, #183d78); color: #fff;
      padding: 13px 16px; display: flex; align-items: center; justify-content: space-between;
      border-bottom: 1px solid rgba(247, 223, 153, 0.3);
    }
    .fai-head strong { display: block; font-size: 14.5px; color: #f7df99; line-height: 1.2; }
    .fai-head small { font-size: 11px; color: #cde0f8; }
    .fai-close {
      width: 30px; height: 30px; border-radius: 50%; border: 0;
      background: rgba(255,255,255,0.14); color: #fff; font-size: 18px; cursor: pointer;
    }
    .fai-body {
      flex: 1; overflow-y: auto; padding: 14px; background: #f6f9ff;
      display: flex; flex-direction: column; gap: 10px;
    }
    .fai-msg {
      max-width: 90%; padding: 10px 13px; border-radius: 15px;
      font-size: 13px; line-height: 1.65; word-break: break-word;
    }
    .fai-msg.bot {
      align-self: flex-start; background: #fff; color: #0b1b36;
      border: 1px solid #e2eaf6; border-top-right-radius: 4px;
    }
    .fai-msg.user {
      align-self: flex-end; background: linear-gradient(135deg, #0b1b36, #1d4ed8);
      color: #fff; border-top-left-radius: 4px;
    }
    .fai-badge {
      display: inline-block; margin-bottom: 6px; padding: 2px 8px; border-radius: 999px;
      background: #fff6dc; border: 1px solid #ebd18a; color: #8c600d;
      font-size: 10.5px; font-weight: 800;
    }
    .fai-ltr {
      direction: ltr; text-align: left; background: #f4f8ff; border: 1px solid #dbe6f5;
      border-radius: 10px; padding: 8px 10px; margin-top: 6px; font-size: 12px; line-height: 1.6;
    }
    .fai-chips, .fai-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 7px; }
    .fai-chip {
      border: 1px solid #d5e2f3; background: #fff; color: #16376b;
      border-radius: 999px; padding: 5px 11px; font-family: inherit;
      font-size: 11.5px; font-weight: 700; cursor: pointer;
    }
    .fai-chip:hover { border-color: #d6a43e; background: #fffdf5; }
    .fai-action {
      border: 0; border-radius: 9px; padding: 6px 11px; cursor: pointer;
      background: linear-gradient(135deg, #0b1b36, #1a3d78); color: #f7df99;
      font-family: inherit; font-size: 11.5px; font-weight: 800;
    }
    .fai-action.gold { background: linear-gradient(135deg, #fbe8ae, #d6a43e); color: #0b1b36; }
    .fai-form {
      display: flex; gap: 7px; padding: 10px; background: #fff;
      border-top: 1px solid #e5edf7;
    }
    .fai-form input {
      flex: 1; min-width: 0; height: 40px; padding: 0 12px; border-radius: 11px;
      border: 1.5px solid #dbe4f0; background: #f9fbff; font-family: inherit; font-size: 13px; outline: none;
    }
    .fai-form input:focus { border-color: #d6a43e; background: #fff; }
    .fai-send {
      height: 40px; padding: 0 14px; border-radius: 11px; border: 0;
      background: linear-gradient(135deg, #fbe8ae, #d6a43e); color: #0b1b36;
      font-family: inherit; font-size: 13px; font-weight: 800; cursor: pointer;
    }
    .fai-send:disabled { opacity: 0.6; cursor: wait; }
    @media (max-width: 640px) {
      .fai-btn { right: 12px; bottom: 74px; height: 42px; padding: 0 13px; font-size: 12px; }
      .fai-panel { right: 12px; bottom: 124px; height: min(460px, 64vh); }
    }
  `;
  document.head.appendChild(style);

  const btn = document.createElement("button");
  btn.id = "forastiAiBtn";
  btn.type = "button";
  btn.className = "fai-btn";
  btn.innerHTML = '<span>✨</span><span>مساعد فُرصتي</span>';

  const panel = document.createElement("div");
  panel.className = "fai-panel";
  panel.innerHTML = `
    <div class="fai-head">
      <div>
        <strong>✨ مساعد فُرصتي الذكي</strong>
        <small>مساعدك الفوري للتقديم على المنح</small>
      </div>
      <button type="button" class="fai-close" aria-label="إغلاق">×</button>
    </div>
    <div class="fai-body" id="faiBody">
      <div class="fai-msg bot">أهلاً بك في <strong>فُرصتي</strong>! اكتب معدلك وتخصصك أو أي سؤال عن المنح وسأساعدك فوراً.</div>
      <div class="fai-chips" id="faiChips">
        <button type="button" class="fai-chip">رشّح لي منحة حسب معدلي</button>
        <button type="button" class="fai-chip">أفضل منح أوروبا</button>
        <button type="button" class="fai-chip">ساعدني بكتابة رسالة دافع</button>
        <button type="button" class="fai-chip">ما الأوراق المطلوبة للمنح؟</button>
        <button type="button" class="fai-chip">أفضل منح بسنة لغة تحضيرية</button>
      </div>
    </div>
    <form class="fai-form" id="faiForm">
      <input type="text" id="faiInput" placeholder="اسأل عن المنح أو رسالة الدافع..." maxlength="600" autocomplete="off" required>
      <button type="submit" class="fai-send" id="faiSend">إرسال</button>
    </form>
  `;

  document.body.appendChild(btn);
  document.body.appendChild(panel);

  const bodyEl = panel.querySelector("#faiBody");
  const formEl = panel.querySelector("#faiForm");
  const inputEl = panel.querySelector("#faiInput");
  const sendBtn = panel.querySelector("#faiSend");
  const history = [];

  function formatSafe(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\n/g, "<br>");
  }

  function norm(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/[\u064B-\u065F\u0640]/g, "")
      .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
      .replace(/٫/g, ".");
  }

  function renderChips(list) {
    if (!list || !list.length) return "";
    return '<div class="fai-chips">' +
      list.map((c) => '<button type="button" class="fai-chip">' + formatSafe(c) + "</button>").join("") +
      "</div>";
  }

  function renderActions(list) {
    if (!list || !list.length) return "";
    return '<div class="fai-actions">' +
      list.map((a) =>
        '<button type="button" class="fai-action ' + (a.gold ? "gold" : "") + '" data-fai-go="' + a.go + '">' +
        formatSafe(a.label) + "</button>"
      ).join("") +
      "</div>";
  }

  function addMsg(role, text) {
    const div = document.createElement("div");
    div.className = "fai-msg " + (role === "user" ? "user" : "bot");
    div.innerHTML = formatSafe(text);
    bodyEl.appendChild(div);
    bodyEl.scrollTop = bodyEl.scrollHeight;
    return div;
  }

  function localReply(raw) {
    const q = norm(raw);
    const hasUnder70 = /اقل من\s*70/.test(q);
    const pctMatch = q.match(/(\d{2}(?:\.\d+)?)\s*%/);
    const bareMatch = q.match(/(?:معدلي|معدل|نسبتي|جايب|درجتي)?\s*(\d{2}(?:\.\d+)?)(?:\s|$)/);
    const rawNum = hasUnder70 ? 65 : (pctMatch ? Number(pctMatch[1]) : (bareMatch ? Number(bareMatch[1]) : null));
    const gpa = rawNum !== null && rawNum >= 50 && rawNum <= 100 ? rawNum : null;
    const isGpaIntent = gpa !== null || /معدل|رشح|ترشيح|توجيهي|ثانويه|نسبت/.test(q);

    // 1. ترشيح حسب المعدل
    if (isGpaIntent) {
      if (gpa === null) {
        return {
          html:
            "اختر معدلك الآن أو اكتب <strong>(معدلك + مرحلتك + تخصصك)</strong> لأرشّح لك أنسب المسارات فوراً:",
          chips: ["90% فأعلى", "80% – 89%", "70% – 79%", "أقل من 70%"],
          actions: [{ label: "تصفح المنح", go: "scholarships", gold: true }]
        };
      }
      const degree = /دكتوراه/.test(q) ? "دكتوراه" : /ماجستير/.test(q) ? "ماجستير" : /دبلوم/.test(q) ? "دبلوم" : "بكالوريوس";
      const label = hasUnder70 ? "أقل من 70%" : gpa + "%";
      let body = "";
      if (gpa >= 90) {
        body =
          "معدلك (<strong>" + label + "</strong>) ممتاز ويؤهّلك للمنافسة على أبرز المنح الممولة لمسار <strong>" + degree + "</strong>:<br>" +
          "• <strong>المنحة التركية (Türkiye Scholarships)</strong> — تشمل عادةً الرسوم وسنة اللغة.<br>" +
          "• <strong>منحة المجر (Stipendium Hungaricum)</strong> — ممولة بالكامل.<br>" +
          "• <strong>منح قطر (جامعة قطر / حمد بن خليفة)</strong> ومنح <strong>أوروبا</strong> التنافسية (مثل DAAD للماجستير/الدكتوراه).<br>" +
          "نصيحة: قدّم على 3 إلى 5 فرص وخصّص رسالة الدافع لكل جامعة.";
      } else if (gpa >= 80) {
        body =
          "معدلك (<strong>" + label + "</strong>) قوي وجيد جداً لمسار <strong>" + degree + "</strong>:<br>" +
          "• <strong>المنحة التركية</strong> (مناسبة عادةً لمعظم التخصصات غير الطبية التي تطلب معدلات أعلى).<br>" +
          "• <strong>منح إيطاليا الإقليمية (DSU)</strong> — دعم للرسوم والسكن حسب الوضع المادي.<br>" +
          "• <strong>منحة المجر (Stipendium Hungaricum)</strong> و<strong>منح ماليزيا (MIS)</strong> والجامعات الحكومية في أوروبا الوسطى/الشرقية.<br>" +
          "نصيحة: دعم ملفك بمشروع أو دورات ورسالة دافع مخصّصة يرفع فرص قبولك بوضوح.";
      } else if (gpa >= 70) {
        body =
          "معدلك (<strong>" + label + "</strong>) يفتح لك فرصاً عملية جيدة لمسار <strong>" + degree + "</strong>:<br>" +
          "• <strong>برامج سنة اللغة التحضيرية</strong> والمنح الحكومية أو الجامعية المرنة (مثل بعض برامج تركيا وماليزيا).<br>" +
          "• <strong>المنح الجزئية والإعفاءات</strong> في الجامعات الإيطالية (DSU) وبعض جامعات أوروبا.<br>" +
          "• ركّز على تقوية اللغة الإنجليزية وإبراز مهاراتك العملية والأعمال التطوعية في الـ CV.";
      } else {
        body =
          "مع معدل (<strong>" + label + "</strong>)، الأنسب حالياً تقوية ملفك بخطوات ذكية:<br>" +
          "• التقديم على <strong>برامج الدبلوم أو التدريب أو السنة التحضيرية</strong>.<br>" +
          "• إضافة شهادات دورات عملية ومشاريع وأنشطة تطوعية واضحة.<br>" +
          "• رفع مستوى اللغة الإنجليزية عبر شهادة معتمدة لتعزيز فرص القبول.";
      }
      return {
        html: body + "<br><small>تحقّق دائماً من الشروط والمواعيد الرسمية داخل صفحة كل منحة.</small>",
        chips: ["ما الأوراق المطلوبة للمنح؟", "ساعدني بكتابة رسالة دافع", "أفضل منح أوروبا"],
        actions: [
          { label: "تصفح المنح", go: "scholarships", gold: true },
          { label: "احجز استشارة", go: "consultations" }
        ]
      };
    }

    // 2. رسالة الدافع SOP
    if (/دافع|sop|motivation|رساله.*منح|خطاب.*دافع|خطاب نيه/.test(q)) {
      if (/انجليز|english|\ben\b/.test(q)) {
        return {
          html:
            "<strong>قالب جاهز لرسالة الدافع بالإنجليزية (عدّل ما بين الأقواس):</strong>" +
            '<div class="fai-ltr">Dear Admissions Committee,<br><br>' +
            "I am writing to apply for the (Program Name) at (University Name). With a background in (Your Field/Major), I am passionate about developing practical solutions in (Specific Topic).<br><br>" +
            "During my studies, I worked on (Project / Course / Volunteer Work), which strengthened my skills in (2 Key Skills).<br><br>" +
            "Studying at (University Name) will allow me to learn from experts and grow academically. After graduation, I plan to contribute to (Your Goal / Community Impact).<br><br>" +
            "Sincerely,<br>(Your Full Name)</div>",
          chips: ["كيف أجهّز CV احترافي؟", "ما الأوراق المطلوبة للمنح؟"],
          actions: [{ label: "مراجعة رسالتك مع الفريق", go: "consultations", gold: true }]
        };
      }
      return {
        html:
          "<strong>هيكل رسالة دافع (SOP) ناجحة من 4 فقرات (500–700 كلمة):</strong><br>" +
          "1. <strong>المقدمة:</strong> قصتك ودافعك الحقيقي لاختيار التخصص.<br>" +
          "2. <strong>الإنجازات:</strong> مشروع أو دورة أو تطوع يثبت شغفك.<br>" +
          "3. <strong>لماذا الجامعة والدولة؟</strong> اذكر ميزة محددة في البرنامج.<br>" +
          "4. <strong>خطة ما بعد التخرج:</strong> الأثر الذي ستصنعه في مجالك ومجتمعك.<br>" +
          "تجنّب النسخ الجاهز، فاللجان تلاحظ النصوص المكررة بسرعة.",
        chips: ["قالب رسالة دافع بالإنجليزية", "أسئلة مقابلة المنحة"],
        actions: [{ label: "اطلب مراجعة SOP", go: "consultations", gold: true }]
      };
    }

    // 3. الأوراق والمستندات
    if (/اوراق|مستندات|وثائق|توصيه|جواز|كشف.*درج|ترجم/.test(q)) {
      return {
        html:
          "<strong>الأوراق المطلوبة في معظم المنح الدولية (بصيغة PDF واضحة):</strong><br>" +
          "• جواز سفر ساري المفعول أو هوية وطنية.<br>" +
          "• شهادة الميلاد + صورة شخصية بخلفية بيضاء.<br>" +
          "• الشهادات وكشوف العلامات (والشهادة الكرتونية إن طُلبت) مترجمة ومصدّقة.<br>" +
          "• سيرة ذاتية أكاديمية (CV) ورسالة دافع (SOP).<br>" +
          "• رسالتا توصية من أساتذة أو جهات عمل.<br>" +
          "• شهادات لغة/دورات وتطوع (وشهادة عدم محكومية إن طُلبت).",
        chips: ["كيف أجهّز CV احترافي؟", "ساعدني بكتابة رسالة دافع"],
        actions: [
          { label: "احفظ أوراقك في لوحتك", go: "dashboard", gold: true },
          { label: "الأدلة الكاملة", go: "articles" }
        ]
      };
    }

    // 4. منح بسنة لغة تحضيرية
    if (/لغه|تحضير|ايلتس|ielts|toefl|توفل/.test(q)) {
      return {
        html:
          "<strong>مسارات منح تتضمن غالباً سنة لغة تحضيرية أو مرونة لغوية:</strong><br>" +
          "• <strong>المنحة التركية:</strong> تشمل سنة لغة تركية تحضيرية للطلاب المقبولين.<br>" +
          "• <strong>منحة المجر (Stipendium Hungaricum):</strong> بعض المسارات تتضمن سنة تحضيرية.<br>" +
          "• <strong>إيطاليا (DSU) وغيرها:</strong> تتنوع بين برامج بالإنجليزية أو لغة الدولة.<br>" +
          "ملاحظة: شروط IELTS/TOEFL تختلف بين كل جامعة ومنحة، راجع الصفحة الرسمية دائماً.",
        chips: ["رشّح لي منحة حسب معدلي", "أفضل منح أوروبا"],
        actions: [{ label: "تصفح المنح", go: "scholarships", gold: true }]
      };
    }

    // 5. أوروبا والدول
    if (/اوروب|المانيا|ايطاليا|المجر|هنغاريا|تركيا|قطر|ماليزيا|رومانيا|سلوفاكيا|بريطانيا|دوله|الدول/.test(q)) {
      return {
        html:
          "<strong>أبرز الوجهات والمنح الدراسية في أوروبا والعالم:</strong><br>" +
          "• <strong>ألمانيا:</strong> منح DAAD للماجستير/البحث وجامعات حكومية برسوم رمزية.<br>" +
          "• <strong>إيطاليا:</strong> منح الأقاليم (DSU) التي تغطي الرسوم وقد تشمل السكن ودعماً معيشياً.<br>" +
          "• <strong>المجر (هنغاريا):</strong> Stipendium Hungaricum الممولة بالكامل سنوياً.<br>" +
          "• <strong>تركيا / قطر / ماليزيا:</strong> المنحة التركية، منح جامعة قطر وحمد بن خليفة، ومنحة MIS.<br>" +
          "اختر الدولة المناسبة من قسم المنح لمتابعة الروابط الرسمية والتخصصات.",
        chips: ["رشّح لي منحة حسب معدلي", "أفضل منح بسنة لغة تحضيرية"],
        actions: [{ label: "استعرض منح الدول", go: "scholarships", gold: true }]
      };
    }

    // 6. CV
    if (/سيره|\bcv\b|resume|سي في/.test(q)) {
      return {
        html:
          "<strong>أساسيات سيرة ذاتية أكاديمية (CV) قوية للمنح:</strong><br>" +
          "• صفحة إلى صفحتين فقط بصيغة PDF وتصميم بسيط سهل القراءة.<br>" +
          "• الترتيب: البيانات الأساسية ← التعليم والمعدل ← المشاريع والتطوع ← الدورات والمهارات ← اللغات.<br>" +
          "• اكتب إنجازات ملموسة بالأرقام وتجنّب الحشو والتكرار.",
        chips: ["ساعدني بكتابة رسالة دافع", "أسئلة مقابلة المنحة"],
        actions: [{ label: "راجع ملفك معنا", go: "consultations", gold: true }]
      };
    }

    // 7. المقابلة
    if (/مقابل|انترفيو|interview|لجنه/.test(q)) {
      return {
        html:
          "<strong>أهم 5 أسئلة في مقابلة المنحة:</strong><br>" +
          "1. عرّف عن نفسك في 60 ثانية بوضوح.<br>" +
          "2. لماذا اخترت هذا التخصص تحديداً؟<br>" +
          "3. لماذا هذه الجامعة وهذه الدولة؟<br>" +
          "4. ما خطتك خلال السنوات الخمس القادمة؟<br>" +
          "5. كيف ستنفع مجتمعك بعد التخرج؟",
        chips: ["ما الأوراق المطلوبة للمنح؟", "حجز استشارة مع الفريق"],
        actions: [{ label: "الأدلة والمقالات", go: "articles", gold: true }]
      };
    }

    // 8. الاستشارات وحساب الطالب وبطاقة العضوية
    if (/استشار|تواصل|واتس|فريق|عضويه|بطاقه|كرت|حساب/.test(q)) {
      return {
        html:
          "يمكنك متابعة ملفك وحفظ أوراقك واستخراج بطاقة عضويتك من <strong>حساب الطالب</strong>، أو حجز <strong>استشارة مباشرة مع فريق فُرصتي</strong> لمراجعة سيرتك ورسالة الدافع وترشيح المنح المناسبة.",
        chips: ["رشّح لي منحة حسب معدلي", "ما الأوراق المطلوبة للمنح؟"],
        actions: [
          { label: "احجز استشارة الآن", go: "consultations", gold: true },
          { label: "لوحة الطالب وبطاقتي", go: "dashboard" }
        ]
      };
    }

    // 9. تحيات وشكر وردود عامة
    if (/^(مرحبا|اهلا|سلام|السلام|هلا|هاي|صباح|مساء)/.test(q)) {
      return {
        html: "أهلاً وسهلاً بك في <strong>فُرصتي</strong>! كيف أساعدك اليوم؟ اختر موضوعاً أو اكتب معدلك وتخصصك.",
        chips: ["رشّح لي منحة حسب معدلي", "أفضل منح أوروبا", "ساعدني بكتابة رسالة دافع", "ما الأوراق المطلوبة للمنح؟"],
        actions: []
      };
    }
    if (/شكرا|يسلمو|يعطيك|ممتاز/.test(q)) {
      return {
        html: "على الرحب والسعة! بالتوفيق في رحلتك نحو المنحة الدراسية. إذا احتجت أي شيء آخر أنا هنا.",
        chips: ["رشّح لي منحة حسب معدلي", "حجز استشارة مع الفريق"],
        actions: [{ label: "تصفح المنح", go: "scholarships", gold: true }]
      };
    }

    return {
      html:
        "المساعد المتقدم يشهد ضغطاً مؤقتاً حالياً، لكن يمكنك استخدام <strong>المرشد السريع</strong> فوراً أو إعادة إرسال سؤالك بعد ثوانٍ للحصول على رد تفصيلي:",
      chips: ["رشّح لي منحة حسب معدلي", "أفضل منح أوروبا", "ساعدني بكتابة رسالة دافع", "قالب رسالة دافع بالإنجليزية", "ما الأوراق المطلوبة للمنح؟"],
      actions: [
        { label: "تصفح المنح", go: "scholarships", gold: true },
        { label: "احجز استشارة", go: "consultations" }
      ]
    };
  }

  function showFallback(bubble, question) {
    const fb = localReply(question);
    bubble.innerHTML =
      '<span class="fai-badge">⚡ وضع الرد السريع الذكي</span><br>' +
      fb.html +
      renderActions(fb.actions) +
      renderChips(fb.chips);
  }

  async function askAI(question) {
    const clean = question.trim();
    if (!clean) return;
    panel.querySelector("#faiChips")?.remove();
    addMsg("user", clean);

    const requestHistory = history.concat([{ role: "user", text: clean }]).slice(-8);
    inputEl.value = "";
    sendBtn.disabled = true;
    const typing = addMsg("bot", "جارٍ التفكير وكتابة الرد...");

    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;

    try {
      const res = await fetch("/.netlify/functions/forasti-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: requestHistory }),
        signal: ctrl ? ctrl.signal : undefined
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.reply) {
        showFallback(typing, clean);
      } else {
        typing.innerHTML = formatSafe(data.reply);
        history.push({ role: "user", text: clean });
        history.push({ role: "model", text: data.reply });
        if (history.length > 8) history.splice(0, history.length - 8);
      }
    } catch {
      showFallback(typing, clean);
    } finally {
      if (timer) clearTimeout(timer);
      sendBtn.disabled = false;
      bodyEl.scrollTop = bodyEl.scrollHeight;
    }
  }

  bodyEl.addEventListener("click", (e) => {
    const chip = e.target.closest(".fai-chip");
    if (chip && !sendBtn.disabled) {
      askAI(chip.textContent);
      return;
    }
    const action = e.target.closest("[data-fai-go]");
    if (action) {
      const target = action.getAttribute("data-fai-go");
      panel.classList.remove("open");
      if (target === "dashboard") {
        location.href = "dashboard.html";
      } else if (typeof window.openForastiPage === "function") {
        window.openForastiPage(target, true);
      } else {
        location.href = "index.html#" + target;
      }
    }
  });

  btn.addEventListener("click", () => {
    panel.classList.toggle("open");
    if (panel.classList.contains("open")) inputEl.focus();
  });
  panel.querySelector(".fai-close").addEventListener("click", () => panel.classList.remove("open"));
  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    askAI(inputEl.value);
  });
})();

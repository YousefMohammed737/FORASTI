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
      width: min(375px, calc(100vw - 24px)); height: min(520px, 72vh);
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
      max-width: 88%; padding: 10px 13px; border-radius: 15px;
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
    .fai-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
    .fai-chip {
      border: 1px solid #d5e2f3; background: #fff; color: #16376b;
      border-radius: 999px; padding: 5px 11px; font-family: inherit;
      font-size: 11.5px; font-weight: 700; cursor: pointer;
    }
    .fai-chip:hover { border-color: #d6a43e; background: #fffdf5; }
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

  function addMsg(role, text) {
    const div = document.createElement("div");
    div.className = "fai-msg " + (role === "user" ? "user" : "bot");
    div.innerHTML = formatSafe(text);
    bodyEl.appendChild(div);
    bodyEl.scrollTop = bodyEl.scrollHeight;
    return div;
  }

  async function askAI(question) {
    const clean = question.trim();
    if (!clean) return;
    panel.querySelector("#faiChips")?.remove();
    addMsg("user", clean);
    history.push({ role: "user", text: clean });

    inputEl.value = "";
    sendBtn.disabled = true;
    const typing = addMsg("bot", "جارٍ التفكير وكتابة الرد...");

    try {
      const res = await fetch("/.netlify/functions/forasti-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.reply) {
        typing.innerHTML = formatSafe(data.error || "تعذّر الاتصال بالمساعد حالياً، يمكنك مراسلتنا عبر صفحة الاستشارات.");
      } else {
        typing.innerHTML = formatSafe(data.reply);
        history.push({ role: "model", text: data.reply });
      }
    } catch {
      typing.innerHTML = "تأكد من اتصالك بالإنترنت وحاول مرة أخرى.";
    } finally {
      sendBtn.disabled = false;
      bodyEl.scrollTop = bodyEl.scrollHeight;
    }
  }

  btn.addEventListener("click", () => {
    panel.classList.toggle("open");
    if (panel.classList.contains("open")) inputEl.focus();
  });
  panel.querySelector(".fai-close").addEventListener("click", () => panel.classList.remove("open"));
  panel.querySelectorAll(".fai-chip").forEach((c) => c.addEventListener("click", () => askAI(c.textContent)));
  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    askAI(inputEl.value);
  });
})();

exports.handler = async (event) => {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "المساعد غير مفعّل حالياً، يمكنك مراسلتنا عبر صفحة الاستشارات." })
    };
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  try {
    const body = JSON.parse(event.body || "{}");
    const history = (Array.isArray(body.messages) ? body.messages : [])
      .slice(-8)
      .map((m) => ({
        role: m.role === "model" ? "model" : "user",
        parts: [{ text: String(m.text || "").slice(0, 1200) }]
      }))
      .filter((m) => m.parts[0].text.trim());

    if (!history.length) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: "اكتب سؤالك أولاً." }) };
    }

    const systemText =
      "أنت «مساعد فُرصتي الذكي»، مستشار أكاديمي وخبير منح دراسية دولية داخل منصة فُرصتي (FORASTI). " +
      "تحدث بالعربية بأسلوب ودود، عملي، ومختصر بنقاط كاملة وواضحة دون إطالة زائدة. " +
      "تساعد الطلاب في: ترشيح المنح المناسبة حسب المعدل والمرحلة والتخصص، شرح الأوراق المطلوبة، نصائح السيرة الذاتية CV، وكتابة مسودات رسائل الدافع SOP بالعربية أو الإنجليزية. " +
      "وجّه الطالب عند الحاجة لتصفح صفحة المنح، أو حفظ أوراقه داخل حساب الطالب، أو حجز استشارة مع فريق فُرصتي. " +
      "لا تخترع مواعيد إغلاق غير مؤكدة، وذكّر الطالب بمراجعة الموعد الرسمي داخل صفحة المنحة.";

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
    const payload = JSON.stringify({
      system_instruction: { parts: [{ text: systemText }] },
      contents: history,
      generationConfig: { temperature: 0.7, maxOutputTokens: 2500 }
    });

    let res = null;
    let data = {};

    for (let attempt = 0; attempt < 2; attempt++) {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload
      });
      data = await res.json().catch(() => ({}));
      if (res.ok) break;
      if ((res.status === 503 || res.status === 429) && attempt === 0) {
        await sleep(1000);
        continue;
      }
      break;
    }

    if (!res.ok) {
      const reason = String(data?.error?.message || "سبب غير معروف").split(apiKey).join("***");
      console.error("Gemini API error:", res.status, reason);

      const userError =
        res.status === 503 || res.status === 429
          ? "المساعد يشهد ضغطاً مؤقتاً الآن، أعد إرسال سؤالك بعد ثوانٍ قليلة."
          : "تعذّر الحصول على رد حالياً، جرّب إعادة صياغة سؤالك أو تواصل معنا عبر صفحة الاستشارات.";

      return {
        statusCode: res.status,
        headers,
        body: JSON.stringify({ error: userError })
      };
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const reply = parts
      .filter((p) => p && typeof p.text === "string" && !p.thought)
      .map((p) => p.text)
      .join("")
      .trim();

    if (!reply) {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ reply: "عذراً، لم يصل رد واضح الآن. جرّب إعادة صياغة سؤالك." })
      };
    }

    return { statusCode: 200, headers, body: JSON.stringify({ reply }) };
  } catch (err) {
    console.error("Function error:", err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "حدث خطأ مؤقت في الاتصال، تأكد من الإنترنت وحاول مجدداً." })
    };
  }
};

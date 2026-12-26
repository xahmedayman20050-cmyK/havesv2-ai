import express from "express";
import dotenv from "dotenv";
dotenv.config();

const app = express();
app.use(express.json({ limit: "15mb" }));

function requireKey(res) {
  if (!process.env.OPENAI_API_KEY) {
    res.status(500).json({ error: "OPENAI_API_KEY is not configured on the server." });
    return false;
  }
  return true;
}

app.post("/chat", async (req, res) => {
  if (!requireKey(res)) return;
  try {
    const messages = Array.isArray(req.body.messages) ? req.body.messages : [];
    const input = messages.slice(-20).map((m) => {
      const role = m.role === "assistant" ? "assistant" : "user";
      if (role === "assistant") {
        const text = Array.isArray(m.content)
          ? m.content.map(part => part.text || "").join("\\n")
          : String(m.content ?? "");
        return { role, content: text };
      }
      return {
        role,
        content: Array.isArray(m.content)
          ? m.content
          : [{ type: "input_text", text: String(m.content ?? "") }]
      };
    });
    const upstream = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.CHAT_MODEL || "gpt-4.1-mini",
        instructions: "You are HAVESv2 ai, a helpful multilingual assistant. Reply in the user's language. Use web search when current or web-based information is useful. Be clear about uncertainty.",
        tools: [{ type: "web_search_preview" }],
        input
      })
    });
    const data = await upstream.json();
    if (!upstream.ok) return res.status(upstream.status).json({ error: data.error?.message || "AI provider error" });
    const text = data.output_text || (data.output || [])
      .flatMap(item => item.content || [])
      .filter(part => part.type === "output_text")
      .map(part => part.text).join("\n");
    res.json({ reply: text || "لم يصل رد نصي من النموذج." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Unexpected server error." });
  }
});

app.post("/generate-image", async (req, res) => {
  if (!requireKey(res)) return;
  try {
    const prompt = String(req.body.prompt || "").trim();
    if (!prompt) return res.status(400).json({ error: "prompt is required" });
    const upstream = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.IMAGE_MODEL || "gpt-image-1",
        prompt,
        size: "1024x1024"
      })
    });
    const data = await upstream.json();
    if (!upstream.ok) return res.status(upstream.status).json({ error: data.error?.message || "Image provider error" });
    const item = data.data?.[0];
    if (item?.url) return res.json({ image_url: item.url });
    if (item?.b64_json) return res.json({ image_url: `data:image/png;base64,${item.b64_json}` });
    res.status(502).json({ error: "No image returned by provider." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Unexpected server error." });
  }
});

app.get("/health", (_req, res) => res.json({ ok: true, app: "HAVESv2 ai" }));

app.listen(process.env.PORT || 3000, "0.0.0.0", () => {
  console.log(`HAVESv2 ai server listening on port ${process.env.PORT || 3000}`);
});

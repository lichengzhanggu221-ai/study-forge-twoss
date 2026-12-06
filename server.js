const express = require("express");
const multer = require("multer");
const path = require("path");

const app = express();
const port = process.env.PORT || 3000;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.mimetype)) {
      return callback(new Error("PNG、JPEG、WebP、GIF形式の画像を選択してください。"));
    }
    callback(null, true);
  }
});

app.use(express.static(path.join(__dirname, "public")));

app.post("/api/generate", upload.single("image"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "教材の画像を選択してください。" });
  if (!process.env.OPENAI_API_KEY) {
    return res.status(503).json({ error: "AI生成を使うには、Renderの環境変数 OPENAI_API_KEY を設定してください。" });
  }

  const count = Number.parseInt(req.body.count, 10);
  if (!Number.isInteger(count) || count < 1 || count > 20) {
    return res.status(400).json({ error: "問題数は1〜20の範囲で指定してください。" });
  }

  const level = String(req.body.level || "標準").slice(0, 40);
  const topic = String(req.body.topic || "").slice(0, 200);
  const image = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
  const prompt = `画像の教材を読み取り、日本語の学習問題を${count}問作ってください。難易度: ${level}。${topic ? `テーマ: ${topic}。` : ""}画像から読み取れる内容だけを根拠にし、問題と簡潔な答え、任意の補足を作成してください。`;

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        messages: [{
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: image } }
          ]
        }],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "study_questions",
            strict: true,
            schema: {
              type: "object",
              properties: {
                items: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      question: { type: "string" },
                      answer: { type: "string" },
                      explanation: { type: "string" }
                    },
                    required: ["question", "answer", "explanation"],
                    additionalProperties: false
                  }
                }
              },
              required: ["items"],
              additionalProperties: false
            }
          }
        }
      })
    });

    const result = await response.json();
    if (!response.ok) {
      const message = result.error?.message || "AIによる問題生成に失敗しました。";
      return res.status(response.status === 429 ? 429 : 502).json({ error: message });
    }
    const content = result.choices?.[0]?.message?.content;
    if (!content) throw new Error("AIから問題を受け取れませんでした。");
    const parsed = JSON.parse(content);
    res.json({ items: parsed.items.slice(0, count) });
  } catch (error) {
    console.error("Question generation failed:", error);
    res.status(502).json({ error: error.message || "問題生成に失敗しました。" });
  }
});

app.get("/*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "画像サイズは10MB以下にしてください。" });
  }
  res.status(400).json({ error: error.message || "リクエストを処理できませんでした。" });
});

app.listen(port, "0.0.0.0", () => console.log(`Study Forge listening on ${port}`));

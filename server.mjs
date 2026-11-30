import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PUBLIC_DIR = resolve(ROOT, "public");

loadLocalEnv();

const PORT = Number(process.env.PORT || 4399);
const HOST = process.env.HOST || "0.0.0.0";
const API_KEY = process.env.OPENAI_API_KEY || "";
const API_BASE = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
const API_MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

const NAMES = [
  ["林岚", "夜班记录员"],
  ["周野", "档案复核员"],
  ["许真", "交接审核员"],
  ["沈默", "值班观察员"],
  ["顾明", "资料保管员"]
];

const MOTIVES = [
  "担心交接出错，想把责任推给上一位记录员。",
  "想证明自己记得最清楚，于是悄悄省略了对自己不利的条件。",
  "急着结束夜班，希望用一个听起来合理的结论尽快交差。",
  "习惯凭印象复述规则，对数字、时限和否定词并不敏感。",
  "害怕被追责，所以把不确定的条款说成了确定结论。"
];

const ERROR_TYPES = new Set(["number", "condition", "negation", "exception", "none"]);

const SERVER = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);

    if (request.method === "GET" && url.pathname === "/api/status") {
      return sendJson(response, 200, {
        configured: Boolean(API_KEY),
        model: API_KEY ? API_MODEL : "本地推演器",
        mode: API_KEY ? "ai" : "demo"
      });
    }

    if (request.method === "POST" && url.pathname === "/api/generate") {
      const body = await readJsonBody(request);
      const source = String(body.source || "").trim();
      const sourceTitle = String(body.sourceTitle || "").trim().slice(0, 80);

      if (source.length < 80) {
        return sendJson(response, 400, { error: "资料太短了，至少提供 80 个字符。" });
      }
      if (source.length > 16000) {
        return sendJson(response, 400, { error: "资料超过 16000 个字符，请先截取最关键的部分。" });
      }

      if (API_KEY) {
        try {
          const result = await generateWithAI(source, sourceTitle);
          return sendJson(response, 200, { ...result, mode: "ai" });
        } catch (error) {
          console.error("[AI generation failed]", error);
          const fallback = buildLocalCase(source, sourceTitle);
          return sendJson(response, 200, {
            ...fallback,
            mode: "fallback",
            notice: "AI 生成暂时失败，已自动切换到本地推演器。"
          });
        }
      }

      return sendJson(response, 200, { ...buildLocalCase(source, sourceTitle), mode: "demo" });
    }

    if (request.method === "GET" || request.method === "HEAD") {
      return serveStatic(url.pathname, response, request.method === "HEAD");
    }

    return sendJson(response, 405, { error: "Method not allowed" });
  } catch (error) {
    console.error(error);
    return sendJson(response, 500, { error: "服务暂时出了点问题，请稍后再试。" });
  }
});

SERVER.listen(PORT, HOST, () => {
  console.log(`知识侦探局已启动：http://127.0.0.1:${PORT}`);
  console.log(API_KEY ? `AI 模式：${API_MODEL}` : "本地推演模式（未配置 API）");
});

function loadLocalEnv() {
  const envPath = resolve(ROOT, ".env.local");
  if (!existsSync(envPath)) return;

  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const index = trimmed.indexOf("=");
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^['"]|['"]$/g, "");
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

async function generateWithAI(source, sourceTitle) {
  const systemPrompt = `你是一名互动案件设计师，服务对象是一个名为“知识侦探局”的产品。
你的任务是把用户提供的资料变成一份 8-12 分钟可玩的中文推理案件。

规则：
1. 案件必须真正考查资料理解，不能只靠常识猜答案。
2. 三名记录员各自提交一份结论，只有一人的结论完全忠于资料。
3. 另外两人必须分别改动资料中的数字、条件、义务或否定关系，形成可核对的偏差。
4. 两份错误证词必须各自只包含一个可定位的错误，不能同时改动多个数字或条件。
5. 每名记录员的 sourceQuote 必须逐字摘自用户资料，不能杜撰。
6. claim 是记录员写下的结论；sourceQuote 是该结论对应的资料原文，两者应能被对照。
7. motive 是角色的私人动机，要能制造戏剧张力，但不得直接泄露对错。
8. evidenceHint 只告诉玩家需要核查哪类信息，例如“座位保留时限”，不得写出正确数字或答案。
9. anchor 是最相关条目的短编号或定位词，例如“第三条”；无法提取时返回空字符串。
10. 不要泄露答案，不要在 briefing、objective、motive 或 evidenceHint 中暗示谁正确。
11. 语气要像沉浸式剧本杀：有角色、有场面、有潜台词；简洁、有张力，不要血腥暴力。
12. 只输出 JSON，不要 Markdown。
13. errorSpan 必须是 claim 中真实存在的连续片段，取“改动之后”的写法。不要填资料原文里的旧值：若 claim 写“保留20分钟”而原文是“15分钟”，errorSpan 就填“20分钟”。

输出结构：
{
  "title": "4-12字案件名",
  "location": "案发地点",
  "time": "案发时间",
  "briefing": "70-140字案件简报",
  "objective": "一句话任务",
  "suspects": [
    {
      "name": "2-3字姓名",
      "role": "职务",
      "motive": "20-50字角色动机，不泄露对错",
      "evidenceHint": "8-20字核查方向，不包含答案",
      "anchor": "最相关条款编号或定位词",
      "claim": "记录员提交的结论，必须完整可判断",
      "sourceQuote": "逐字摘自资料的对应片段",
      "errorType": "number|condition|negation|exception|none",
      "errorSpan": "错误证词中唯一被改动的那个片段，取改动后的写法，必须逐字出现在 claim 里；正确证词为空字符串",
      "reasoning": "不直接泄露对错，只描述这份记录与原文的关系",
      "correct": true
    }
  ],
  "explanation": "120-220字复盘，说明哪份正确、其他两份改动了什么",
  "keyPoints": ["知识点1", "知识点2", "知识点3"]
}`;

  const userPrompt = `资料标题：${sourceTitle || "未命名资料"}

资料正文：
${source}`;

  const apiResponse = await fetch(`${API_BASE}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_KEY}`
    },
    body: JSON.stringify({
      model: API_MODEL,
      temperature: 0.45,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ]
    })
  });

  if (!apiResponse.ok) {
    const message = await apiResponse.text();
    throw new Error(`API ${apiResponse.status}: ${message.slice(0, 300)}`);
  }

  const payload = await apiResponse.json();
  const content = payload?.choices?.[0]?.message?.content;
  const text = Array.isArray(content)
    ? content.map((item) => item?.text || "").join("")
    : String(content || "");

  const jsonText = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");

  const parsed = JSON.parse(jsonText);
  return normalizeCase(parsed, source, sourceTitle);
}

function normalizeCase(raw, source, sourceTitle) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.suspects)) {
    throw new Error("AI 返回的案件结构无效");
  }

  const suspects = raw.suspects.slice(0, 3).map((suspect, index) => {
    const correct = Boolean(suspect?.correct);
    const claim = safeText(suspect?.claim, "", 500);
    const sourceQuote = alignSourceQuote(safeText(suspect?.sourceQuote, "", 800), source);
    return {
      id: `suspect-${index + 1}`,
      name: safeText(suspect?.name, NAMES[index][0], 20),
      role: safeText(suspect?.role, NAMES[index][1], 30),
      motive: safeText(suspect?.motive, MOTIVES[index], 180),
      evidenceHint: safeText(suspect?.evidenceHint, inferEvidenceHint(suspect?.sourceQuote), 50),
      anchor: safeText(suspect?.anchor, inferAnchor(suspect?.sourceQuote), 30),
      claim,
      sourceQuote,
      errorType: safeText(suspect?.errorType, "none", 20),
      errorSpan: correct ? "" : repairErrorSpan(safeText(suspect?.errorSpan, "", 160), claim, sourceQuote),
      reasoning: safeText(suspect?.reasoning, "", 300),
      correct
    };
  });

  if (suspects.length !== 3 || suspects.some((item) => !item.claim || !item.sourceQuote)) {
    throw new Error("AI 返回的案件信息不完整");
  }

  const correctSuspects = suspects.filter((item) => item.correct);
  if (correctSuspects.length !== 1) {
    throw new Error("AI 返回的案件必须且只能有一个正确答案");
  }
  for (const suspect of suspects) {
    if (!ERROR_TYPES.has(suspect.errorType)) {
      throw new Error("AI 返回了无法识别的错误类型");
    }
    if (suspect.correct && (suspect.errorType !== "none" || suspect.errorSpan)) {
      throw new Error("正确证词不能包含错误片段");
    }
    if (
      !suspect.correct
      && (suspect.errorType === "none" || suspect.errorSpan.length < 1 || !includesLoose(suspect.claim, suspect.errorSpan))
    ) {
      throw new Error("错误证词必须包含一个可定位的错误片段");
    }
  }

  const keyPoints = Array.isArray(raw.keyPoints)
    ? raw.keyPoints.map((item) => safeText(item, "", 220)).filter(Boolean).slice(0, 4)
    : [];

  return {
    title: safeText(raw.title, "午夜案卷", 30),
    sourceTitle: sourceTitle || "原始资料",
    location: safeText(raw.location, "地下档案室", 40),
    time: safeText(raw.time, "凌晨 02:17", 40),
    briefing: safeText(
      raw.briefing,
      "三份值班记录对同一套规则给出了相互冲突的结论。原始资料仍在，你需要找出唯一没有篡改原文的记录。",
      500
    ),
    objective: safeText(
      raw.objective,
      "比对证词与原始资料，提交最可信的一份记录。",
      220
    ),
    suspects,
    correctId: correctSuspects[0].id,
    explanation: safeText(raw.explanation, "只有一份记录忠于原始资料。", 700),
    keyPoints: keyPoints.length ? keyPoints : suspects.map((item) => item.sourceQuote),
    source: source.slice(0, 16000)
  };
}

function buildLocalCase(source, sourceTitle) {
  const facts = chooseFacts(source);
  const title = sourceTitle || inferTitle(source) || "未命名资料";
  const names = pickNames(source);
  const correctIndex = positiveMod(hashString(source), 3);

  const suspects = facts.slice(0, 3).map((fact, index) => {
    const isCorrect = index === correctIndex;
    const distorted = isCorrect ? { claim: fact, errorType: "none", errorSpan: "" } : distortClaim(fact);
    return {
      id: `suspect-${index + 1}`,
      name: names[index][0],
      role: names[index][1],
      motive: MOTIVES[(index + positiveMod(hashString(source), MOTIVES.length)) % MOTIVES.length],
      evidenceHint: inferEvidenceHint(fact),
      anchor: inferAnchor(fact),
      claim: distorted.claim,
      errorType: distorted.errorType,
      errorSpan: distorted.errorSpan,
      sourceQuote: fact,
      reasoning: isCorrect
        ? "这份记录与原文的措辞、条件和数量关系保持一致。"
        : "这份记录引用了原文，但结论中的条件或数量与原句并不一致。",
      correct: isCorrect
    };
  });

  return {
    title: `《${compactTitle(title)}》失窃案`,
    sourceTitle: title,
    location: "北塔地下档案室",
    time: "凌晨 02:17",
    briefing:
      "交接铃响后，原始资料被短暂翻拍。三名值班员各自提交了一份结论，但其中两份在抄录时被悄悄改动。原始资料仍在案发现场，找出唯一忠于原文的那份记录。",
    objective: "传唤值班员，对照原始资料核验三份结论，提交唯一可信的记录。",
    suspects,
    correctId: suspects.find((item) => item.correct)?.id || suspects[0].id,
    explanation: `可信记录来自${suspects[correctIndex].name}。另外两份记录虽然引用了原文，却改动了其中的数量、义务或适用条件。判断这类资料时，要同时核对“谁、何时、必须做什么、例外是什么”，不能只看关键词。`,
    keyPoints: facts.slice(0, 3),
    source: source.slice(0, 16000)
  };
}

function alignSourceQuote(quote, source) {
  const normalizedQuote = normalizeQuote(quote);
  const normalizedSource = normalizeQuote(source);
  if (normalizedQuote.length >= 6 && normalizedSource.includes(normalizedQuote)) {
    return quote.trim();
  }

  const sentences = source
    .replace(/\r/g, "")
    .split(/(?<=[。！？!?；;\n])/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 6);

  let best = null;
  let bestScore = 0;
  for (const sentence of sentences) {
    const score = similarity(normalizeQuote(sentence), normalizedQuote);
    if (score > bestScore) {
      best = sentence;
      bestScore = score;
    }
  }

  if (best && bestScore >= 0.62) return trimSentence(best, 300);
  throw new Error("AI 引用的原文无法在用户资料中定位");
}

function normalizeQuote(text) {
  return String(text || "")
    .replace(/[\s“”"'‘’]+/g, "")
    .trim();
}

// 比对时忽略空格与标点，避免“20分钟”和“20 分钟”被判为不一致
function normalizeForCompare(text) {
  return String(text || "").replace(/[\s，。；：、,.;:!?！？“”"'‘’（）()《》]/g, "");
}

function includesLoose(haystack, needle) {
  const target = normalizeForCompare(needle);
  return target.length > 0 && normalizeForCompare(haystack).includes(target);
}

// 模型有时把 errorSpan 填成资料原文里的旧值。此时以 quote 为基准做差分，
// 取出 claim 中真正被改动的那一段，保证它一定是 claim 的子串。
function repairErrorSpan(rawSpan, claim, sourceQuote) {
  const span = String(rawSpan || "").trim();
  if (span && includesLoose(claim, span)) return span;

  const derived = extractChangedFragment(claim, sourceQuote);
  if (derived) return derived;

  return span;
}

function extractChangedFragment(claim, sourceQuote) {
  const a = String(claim || "");
  const b = String(sourceQuote || "");
  if (!a || !b) return "";

  let prefix = 0;
  const limit = Math.min(a.length, b.length);
  while (prefix < limit && a[prefix] === b[prefix]) prefix += 1;

  let suffix = 0;
  while (
    suffix < limit - prefix
    && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  let changed = a.slice(prefix, a.length - suffix).trim();
  if (!changed) return "";

  // 只有数字被改动时，把紧跟的量词一起带上，让高亮更可读
  if (/^\d+(?:\.\d+)?$/.test(changed)) {
    const rest = a.slice(prefix + changed.length);
    const unit = rest.match(/^(个工作日|分钟|小时|个月|天|个|次|元|%|年)/);
    if (unit) changed += unit[1];
  }

  return changed.length <= 60 ? changed : changed.slice(0, 60);
}

function inferEvidenceHint(text) {
  const value = String(text || "");
  if (/预约|座位|保留/.test(value)) return "预约资格与保留时限";
  if (/时间|开放|施行|失效|日期/.test(value)) return "时间范围与生效条件";
  if (/费用|价格|收费|免费|退|运费/.test(value)) return "费用责任与退换条件";
  if (/禁止|不得|仅限|允许|可以/.test(value)) return "允许与禁止的适用条件";
  if (/人数|数量|最多|至少|每/.test(value)) return "数量、范围与限制条件";
  if (/记录|登记|复核|审核/.test(value)) return "记录义务与审核流程";
  return "资料中的关键条件与例外";
}

function inferAnchor(text) {
  const value = String(text || "");
  const numbered = value.match(/第[一二三四五六七八九十百\d]+条/);
  if (numbered) return numbered[0];
  const section = value.match(/[一二三四五六七八九十\d]+[、.．]/);
  return section ? section[0].replace(/[、.．]$/, "节") : "";
}

function chooseFacts(source) {
  let statements = source
    .replace(/\r/g, "")
    .split(/\n+/)
    .flatMap((paragraph) => paragraph.split(/(?<=[。！？!?；;])/))
    .map((item) => item.replace(/^[#*\-\d.、\s]+/, "").trim())
    .filter((item) => item.length >= 8);

  statements = [...new Set(statements)];
  statements.sort((a, b) => factScore(b) - factScore(a));

  const selected = [];
  for (const statement of statements) {
    if (selected.length >= 3) break;
    if (selected.some((item) => similarity(item, statement) > 0.82)) continue;
    selected.push(trimSentence(statement, 210));
  }

  if (selected.length < 3 && statements.length) {
    const pieces = statements
      .join("，")
      .split(/[，,]/)
      .map((item) => item.trim())
      .filter((item) => item.length >= 8);
    for (const piece of pieces) {
      if (selected.length >= 3) break;
      if (!selected.includes(trimSentence(piece, 210))) {
        selected.push(trimSentence(piece, 210));
      }
    }
  }

  while (selected.length < 3) {
    selected.push(
      selected.length === 0
        ? "原始资料没有留下足够完整的句子，请补充更多正文。"
        : selected[selected.length - 1]
    );
  }

  return selected.slice(0, 3);
}

function factScore(sentence) {
  let score = Math.min(sentence.length, 180);
  if (/\d/.test(sentence)) score += 90;
  if (/必须|不得|应当|禁止|仅限|至少|最多|以内|超过/.test(sentence)) score += 75;
  if (/可以|允许|支持|免费|退还|有效|需要/.test(sentence)) score += 35;
  if (/第[一二三四五六七八九十\d]+条/.test(sentence)) score += 15;
  return score;
}

function distortClaim(sentence) {
  const clockTime = /(\d{1,2}):(\d{2})/;
  if (clockTime.test(sentence)) {
    let errorSpan = "";
    const claim = sentence.replace(clockTime, (_, hour, minute) => {
      const changedHour = (Number(hour) + 1) % 24;
      errorSpan = `${String(changedHour).padStart(2, "0")}:${minute}`;
      return errorSpan;
    });
    return { claim, errorType: "number", errorSpan };
  }

  const numeric = /(\d+(?:\.\d+)?)\s*(天|小时|分钟|个工作日|个|次|元|%|年|个月)/;
  if (numeric.test(sentence)) {
    let errorSpan = "";
    const claim = sentence.replace(numeric, (_, number, unit) => {
      const value = Number(number);
      let changed;
      if (value === 0) changed = 1;
      else if (value === 1) changed = 2;
      else if (value < 10) changed = Math.ceil(value * 1.5);
      else if (value < 100) changed = value + 15;
      else changed = value + Math.ceil(value * 0.2);
      errorSpan = `${changed}${unit}`;
      return errorSpan;
    });
    return { claim, errorType: "number", errorSpan };
  }

  const replacements = [
    ["不得", "可以", "condition"],
    ["禁止", "允许", "condition"],
    ["必须", "无需", "condition"],
    ["应当在", "无需在", "condition"],
    ["应当", "无须", "condition"],
    ["仅限", "不限", "condition"],
    ["至少", "至多", "exception"],
    ["最多", "最少", "exception"],
    ["以内", "以外", "exception"],
    ["超过", "未超过", "exception"],
    ["需要", "不需要", "condition"],
    ["可以", "不能", "negation"],
    ["支持", "不支持", "negation"],
    ["免费", "收费", "condition"],
    ["退还", "不予退还", "condition"],
    ["有效", "无效", "negation"],
    ["包含", "不包含", "negation"]
  ];

  for (const [from, to, errorType] of replacements) {
    if (sentence.includes(from)) {
      return {
        claim: sentence.replace(from, to),
        errorType,
        errorSpan: to
      };
    }
  }

  const claim = "记录员写下：资料没有对这种情况作出明确规定。";
  return {
    claim,
    errorType: "condition",
    errorSpan: "资料没有对这种情况作出明确规定"
  };
}

function pickNames(seed) {
  const offset = positiveMod(hashString(seed), NAMES.length);
  return [0, 1, 2].map((index) => NAMES[(offset + index) % NAMES.length]);
}

function inferTitle(source) {
  const bracketMatch = source.match(/《([^》]{2,30})》/);
  if (bracketMatch) return bracketMatch[1];
  const firstLine = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length >= 2 && line.length <= 40);
  return firstLine?.replace(/^#+\s*/, "") || "";
}

function compactTitle(title) {
  return trimSentence(title.replace(/[《》]/g, ""), 16);
}

function trimSentence(text, max) {
  const clean = String(text).replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function similarity(a, b) {
  const setA = new Set(a.replace(/\s/g, ""));
  const setB = new Set(b.replace(/\s/g, ""));
  let common = 0;
  for (const char of setA) if (setB.has(char)) common += 1;
  return common / Math.max(setA.size, setB.size, 1);
}

function hashString(value) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function positiveMod(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}

function safeText(value, fallback, max) {
  const text = typeof value === "string" ? value.trim() : "";
  return trimSentence(text || fallback, max);
}

async function readJsonBody(request) {
  let raw = "";
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 1_000_000) throw new Error("Request body too large");
  }
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error("Invalid JSON");
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(value));
}

function serveStatic(pathname, response, headOnly) {
  const decoded = decodeURIComponent(pathname);
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const target = resolve(PUBLIC_DIR, relative);

  if (target !== PUBLIC_DIR && !target.startsWith(`${PUBLIC_DIR}${sep}`)) {
    return sendJson(response, 403, { error: "Forbidden" });
  }
  if (!existsSync(target)) {
    return sendJson(response, 404, { error: "Not found" });
  }

  const content = readFileSync(target);
  response.writeHead(200, {
    "Content-Type": MIME_TYPES[extname(target).toLowerCase()] || "application/octet-stream",
    "Content-Length": content.length,
    "Cache-Control": "no-cache"
  });
  response.end(headOnly ? undefined : content);
}

const SAMPLE_SOURCE = `《北塔图书馆夜间开放条例》
第一条 夜间开放时间为每日 22:00 至次日 06:00，普通阅览区位于图书馆三层。
第二条 读者进入夜间阅览区时，必须同时出示有效读者证和当日预约记录；没有预约的读者不得进入。
第三条 每张读者证在同一时段最多可以预约两个座位，预约成功后座位保留时间为 20 分钟。
第四条 为保障档案安全，地下二层古籍档案室在夜间禁止对外开放，任何工作人员也不得私自调阅未登记的档案。
第五条 若发生停电，三层阅览区应启用蓝色应急灯，并由值班员引导读者从东侧安全楼梯撤离；电梯不得使用。
第六条 夜间值班员每两小时巡查一次消防通道，巡查结果必须记录在纸质登记表上，不得只保存在个人手机中。
第七条 读者遗失物品可在服务台登记查询。贵重物品须由本人携带有效证件领取，代领人还需提供委托记录。
第八条 本条例自 2026 年 12 月 1 日起施行，此前发布的夜间开放说明同时废止。`;

const state = {
  caseData: null,
  revealed: new Set(),
  selected: null,
  citation: null,
  citationOptions: [],
  citationCorrect: false,
  sourceCollapsed: false,
  loadingStepTimers: [],
  toastTimer: null
};

const refs = {
  brandButton: byId("brandButton"),
  modeChip: byId("modeChip"),
  modeLabel: byId("modeLabel"),
  howButton: byId("howButton"),
  createView: byId("createView"),
  gameView: byId("gameView"),
  gameContent: byId("gameContent"),
  caseForm: byId("caseForm"),
  sourceTitle: byId("sourceTitle"),
  sourceInput: byId("sourceInput"),
  charCount: byId("charCount"),
  sampleButton: byId("sampleButton"),
  generateButton: byId("generateButton"),
  trialOptions: byId("trialOptions"),
  trialFeedback: byId("trialFeedback"),
  loadingOverlay: byId("loadingOverlay"),
  loadingProgress: byId("loadingProgress"),
  decisionModal: byId("decisionModal"),
  closeDecision: byId("closeDecision"),
  decisionPreview: byId("decisionPreview"),
  confirmDecision: byId("confirmDecision"),
  resultModal: byId("resultModal"),
  closeResult: byId("closeResult"),
  resultSeal: byId("resultSeal"),
  resultKicker: byId("resultKicker"),
  resultTitle: byId("resultTitle"),
  resultScore: byId("resultScore"),
  verdictStrip: byId("verdictStrip"),
  errorAnalysis: byId("errorAnalysis"),
  resultExplanation: byId("resultExplanation"),
  resultKeyPoints: byId("resultKeyPoints"),
  reviewButton: byId("reviewButton"),
  restartButton: byId("restartButton"),
  howModal: byId("howModal"),
  closeHow: byId("closeHow"),
  startFromHow: byId("startFromHow"),
  toast: byId("toast")
};

init();

function init() {
  refs.sourceInput.addEventListener("input", updateCharacterCount);
  refs.caseForm.addEventListener("submit", handleGenerate);
  refs.sampleButton.addEventListener("click", loadSample);
  refs.trialOptions.addEventListener("click", handleTrialAnswer);
  refs.brandButton.addEventListener("click", returnToCreate);
  refs.howButton.addEventListener("click", () => openModal(refs.howModal));
  refs.closeHow.addEventListener("click", () => closeModal(refs.howModal));
  refs.startFromHow.addEventListener("click", () => closeModal(refs.howModal));
  refs.closeDecision.addEventListener("click", () => closeModal(refs.decisionModal));
  refs.confirmDecision.addEventListener("click", finishCase);
  refs.closeResult.addEventListener("click", closeResult);
  refs.reviewButton.addEventListener("click", closeResult);
  refs.restartButton.addEventListener("click", returnToCreate);

  refs.decisionModal.addEventListener("click", closeOnBackdrop);
  refs.resultModal.addEventListener("click", closeOnBackdrop);
  refs.howModal.addEventListener("click", closeOnBackdrop);
  document.addEventListener("keydown", handleEscape);

  loadApiStatus();
}

async function loadApiStatus() {
  try {
    const response = await fetch("/api/status");
    const status = await response.json();
    refs.modeChip.classList.toggle("is-live", status.configured);
    refs.modeChip.classList.toggle("is-demo", !status.configured);
    refs.modeLabel.textContent = status.configured ? "AI 在线" : "本地推演";
    refs.modeChip.title = status.configured
      ? `当前模型：${status.model}`
      : "未配置 API，使用本地演示生成器";
  } catch {
    refs.modeChip.classList.add("is-demo");
    refs.modeLabel.textContent = "本地推演";
  }
}

function updateCharacterCount() {
  const length = refs.sourceInput.value.length;
  if (length < 80) {
    refs.charCount.textContent = length === 0 ? "还需 80 字" : `还需 ${80 - length} 字`;
  } else {
    refs.charCount.textContent = `${length} / 16000 字`;
  }
}

function loadSample() {
  refs.sourceTitle.value = "北塔图书馆夜间开放条例";
  refs.sourceInput.value = SAMPLE_SOURCE;
  updateCharacterCount();
  refs.sourceInput.focus();
  showToast("示例资料已放入档案袋，直接生成即可。");
}

async function handleGenerate(event) {
  event.preventDefault();
  const source = refs.sourceInput.value.trim();

  if (source.length < 80) {
    showToast("资料还太短，至少需要 80 字，建议选择带规则或数字的段落。");
    refs.sourceInput.focus();
    return;
  }

  setGenerating(true);
  const startedAt = Date.now();

  try {
    let payload;
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source,
          sourceTitle: refs.sourceTitle.value.trim()
        })
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "案件生成失败");
      payload = result;
    } catch {
      payload = buildStaticCase(source, refs.sourceTitle.value.trim());
    }

    const remaining = Math.max(0, 1700 - (Date.now() - startedAt));
    if (remaining) await wait(remaining);

    state.caseData = payload;
    state.revealed = new Set();
    state.selected = null;
    state.citation = null;
    state.citationCorrect = false;
    state.sourceCollapsed = window.innerWidth < 920;

    refs.createView.hidden = true;
    refs.gameView.hidden = false;
    renderGame();
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (payload.notice) showToast(payload.notice);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "案件生成失败，请稍后重试。");
  } finally {
    setGenerating(false);
  }
}

function handleTrialAnswer(event) {
  const button = event.target.closest("[data-trial-answer]");
  if (!button) return;

  const isCorrect = button.dataset.trialAnswer === "correct";
  refs.trialOptions.querySelectorAll("button").forEach((item) => {
    item.classList.remove("is-wrong", "is-correct");
    if (item.dataset.trialAnswer === "correct") item.classList.add("is-correct");
  });
  if (!isCorrect) button.classList.add("is-wrong");

  refs.trialFeedback.classList.toggle("is-correct", isCorrect);
  refs.trialFeedback.classList.toggle("is-wrong", !isCorrect);
  refs.trialFeedback.textContent = isCorrect
    ? "看对了。原文是 20 分钟，这份证词忠实保留了时限。"
    : "这句被改了。原文是 20 分钟；数字一旦变化，角色的结论就不再可信。";
}

function setGenerating(isGenerating) {
  refs.generateButton.disabled = isGenerating;
  refs.sampleButton.disabled = isGenerating;
  refs.loadingOverlay.hidden = !isGenerating;
  state.loadingStepTimers.forEach((timer) => clearTimeout(timer));
  state.loadingStepTimers = [];

  if (!isGenerating) return;

  refs.loadingProgress.style.width = "13%";
  setLoadingStep(0);
  state.loadingStepTimers.push(
    setTimeout(() => {
      refs.loadingProgress.style.width = "49%";
      setLoadingStep(1);
    }, 650),
    setTimeout(() => {
      refs.loadingProgress.style.width = "78%";
      setLoadingStep(2);
    }, 1350)
  );
}

function setLoadingStep(index) {
  document.querySelectorAll("[data-loading-step]").forEach((element) => {
    element.classList.toggle("active", Number(element.dataset.loadingStep) <= index);
  });
}

function renderGame() {
  const data = state.caseData;
  if (!data) return;

  const revealedCount = state.revealed.size;
  const portraitColors = ["#4f6961", "#8b5b4e", "#4d6070"];
  const modeNote =
    data.mode === "ai"
      ? "AI 编剧依据当前资料搭建了人物、动机和证词。请以右侧原文为唯一判断依据。"
      : "当前是本地剧本模式：人物和矛盾由规则变化生成。接入 API 后会有更自然的角色动机与对话。";
  const currentAct = state.selected ? 3 : revealedCount > 0 ? 2 : 1;

  refs.gameContent.innerHTML = `
    <div class="game-header">
      <button class="back-link" id="backToCreate" type="button">
        <span>↖</span> 退出调查
      </button>
      <div class="act-progress" aria-label="当前为第 ${currentAct} 幕">
        ${[
          ["I", "证词浮出"],
          ["II", "寻找矛盾"],
          ["III", "指认真相"]
        ]
          .map(
            ([act, label], index) => `
              <div class="act ${index + 1 === currentAct ? "is-current" : ""} ${
                index + 1 < currentAct ? "is-complete" : ""
              }">
                <span>ACT ${act}</span>
                <strong>${label}</strong>
              </div>
            `
          )
          .join("")}
      </div>
    </div>

    <div class="scene-marquee">
      <span>THE TRUTH IS HIDING IN THE TEXT</span>
      <i></i>
      <strong>今晚，所有角色都说了谎，除了一个。</strong>
      <i></i>
      <span>READ · SUSPECT · DECIDE</span>
    </div>

    <div class="game-layout">
      <aside class="case-sidebar">
        <div class="case-sheet">
          <p class="eyebrow">第一幕 / 案发现场</p>
          <h1>${escapeHtml(data.title)}</h1>
          <dl class="case-meta">
            <div>
              <dt>现场</dt>
              <dd>${escapeHtml(data.location)}</dd>
            </div>
            <div>
              <dt>时间</dt>
              <dd>${escapeHtml(data.time)}</dd>
            </div>
          </dl>
          <p class="case-briefing">${escapeHtml(data.briefing)}</p>
          <div class="objective-box">
            <span>你的身份</span>
            <p>${escapeHtml(data.objective)}</p>
          </div>
        </div>
        <div class="mode-note">
          <i></i>
          <span>${escapeHtml(modeNote)}</span>
        </div>
      </aside>

      <section class="investigation-area">
        <div class="investigation-heading">
          <div>
            <span class="scene-kicker">第二幕 · 翻开角色牌</span>
            <h2>三条证词，一个真相</h2>
            <p>每个角色都记得一部分原文，但有人悄悄改写了结论。你会相信谁？</p>
          </div>
          <div class="evidence-counter">
            已翻证词 <b>${String(revealedCount).padStart(2, "0")}</b> / 03
          </div>
        </div>

        <div class="workspace-grid">
          <div class="suspect-list">
            ${data.suspects
              .map((suspect, index) => renderSuspect(suspect, index, portraitColors[index]))
              .join("")}
          </div>

          <aside class="source-card ${state.sourceCollapsed ? "is-collapsed" : ""}" id="sourceCard">
            <div class="source-head">
              <div>
                <span>今晚的原始剧本 / SOURCE 00</span>
                <strong>${escapeHtml(data.sourceTitle || "未命名资料")}</strong>
              </div>
              <button class="source-toggle" id="toggleSource" type="button">
                ${state.sourceCollapsed ? "展开" : "收起"}
              </button>
            </div>
            <div class="source-text">${escapeHtml(data.source)}</div>
            <p class="source-hint">破案提示：优先核对数字、时限、前置条件，以及“必须 / 不得 / 可以”这类词。</p>
          </aside>
        </div>

        <div class="game-bottom">
          <button class="primary-button finish-button" id="finishButton" type="button" ${
            revealedCount === 0 ? "disabled" : ""
          }>
            ${revealedCount === 0 ? "先翻开一张角色牌" : "第三幕 · 前往指认"}
          </button>
        </div>
      </section>
    </div>
  `;

  bindGameEvents();
}

function renderSuspect(suspect, index, color) {
  const isRevealed = state.revealed.has(suspect.id);
  const isSelected = state.selected === suspect.id;
  const motive = suspect.motive || "想证明自己记得最准确，却也害怕在交接记录里留下错误。";

  return `
    <article
      class="suspect-card ${isRevealed ? "is-revealed" : ""} ${isSelected ? "is-selected" : ""}"
      data-suspect-id="${escapeAttribute(suspect.id)}"
    >
      <div class="suspect-head">
        <div
          class="portrait"
          style="--portrait-color: ${color}"
          data-index="${String(index + 1).padStart(2, "0")}"
          aria-hidden="true"
        ></div>
        <div class="suspect-identity">
          <strong>${escapeHtml(suspect.name)}</strong>
          <span>${escapeHtml(suspect.role)} / 已到案</span>
        </div>
        <button
          class="summon-button ${isRevealed ? "is-done" : ""}"
          type="button"
          data-action="summon"
          data-id="${escapeAttribute(suspect.id)}"
          ${isRevealed ? "disabled" : ""}
        >
          ${isRevealed ? "证词已翻开" : "翻开证词"}
        </button>
      </div>
      ${
        isRevealed
          ? `
            <div class="role-motive">
              <span>角色动机</span>
              <p>${escapeHtml(motive)}</p>
            </div>
            <div class="testimony">
              <div>
                <span class="testimony-label">角色证词</span>
                <p>${escapeHtml(suspect.claim)}</p>
              </div>
              <div>
                <span class="testimony-label">你的核查任务</span>
                <p class="research-clue">
                  回到右侧资料，找出关于“${escapeHtml(suspect.evidenceHint || "关键条件")}”的规定。
                  系统不会替你圈出对应原文。
                </p>
              </div>
            </div>
            <div class="testimony-footer">
              <span>先找到依据，再判断这份证词是否忠实。提交后才会公开核对结果。</span>
              <button
                class="choose-button"
                type="button"
                data-action="choose"
                data-id="${escapeAttribute(suspect.id)}"
              >
                ${isSelected ? "已指认" : "指认这份证词"}
              </button>
            </div>
          `
          : `
            <div class="suspect-locked">
              翻开角色牌后会公开 TA 的动机、证词和对应原文。身份不会直接告诉你谁是对的。
            </div>
          `
      }
    </article>
  `;
}

function bindGameEvents() {
  byId("backToCreate")?.addEventListener("click", returnToCreate);
  byId("toggleSource")?.addEventListener("click", toggleSource);
  byId("finishButton")?.addEventListener("click", handleFinishButton);

  document.querySelectorAll("[data-action='summon']").forEach((button) => {
    button.addEventListener("click", () => revealSuspect(button.dataset.id));
  });

  document.querySelectorAll("[data-action='choose']").forEach((button) => {
    button.addEventListener("click", () => chooseSuspect(button.dataset.id));
  });
}

function revealSuspect(id) {
  if (!id || state.revealed.has(id)) return;
  state.revealed.add(id);
  renderGame();
}

function toggleSource() {
  state.sourceCollapsed = !state.sourceCollapsed;
  const sourceCard = byId("sourceCard");
  sourceCard?.classList.toggle("is-collapsed", state.sourceCollapsed);
  const button = byId("toggleSource");
  if (button) button.textContent = state.sourceCollapsed ? "展开" : "收起";
}

function chooseSuspect(id) {
  state.selected = id;
  state.citation = null;
  state.citationCorrect = false;
  renderGame();
  openDecision();
}

function handleFinishButton() {
  if (!state.selected) {
    showToast("先在已经公开的证词里，指认一份你认为忠于原文的证词。");
    document.querySelector("[data-action='choose']")?.focus();
    return;
  }
  openDecision();
}

function openDecision() {
  const suspect = state.caseData?.suspects.find((item) => item.id === state.selected);
  if (!suspect) return;

  state.citationOptions = buildEvidenceOptions(suspect, state.caseData);
  refs.decisionPreview.innerHTML = `
    <div class="citation-role">
      <span>你的指认 / ${escapeHtml(suspect.role)}</span>
      <strong>${escapeHtml(suspect.name)}的证词</strong>
      <p>${escapeHtml(suspect.claim)}</p>
    </div>
    <div class="citation-heading">
      <span>角色反问</span>
      <strong>“你凭什么？”</strong>
      <p>从原文中选出一句真正能支持或反驳这份证词的依据。</p>
    </div>
    <div class="citation-options" id="citationOptions">
      ${state.citationOptions
        .map(
          (option, index) => `
            <button type="button" data-citation-index="${index}">
              <b>${String.fromCharCode(65 + index)}</b>
              <span>${escapeHtml(option)}</span>
            </button>
          `
        )
        .join("")}
    </div>
  `;
  refs.confirmDecision.disabled = true;
  refs.confirmDecision.textContent = "先选一条原文依据";
  refs.decisionModal.querySelectorAll("[data-citation-index]").forEach((button) => {
    button.addEventListener("click", () => {
      state.citation = state.citationOptions[Number(button.dataset.citationIndex)];
      state.citationCorrect =
        normalizeEvidence(state.citation) === normalizeEvidence(suspect.sourceQuote);
      refs.decisionModal.querySelectorAll("[data-citation-index]").forEach((item) => {
        item.classList.toggle("is-selected", item === button);
      });
      refs.confirmDecision.disabled = false;
      refs.confirmDecision.textContent = "提交指认 · 揭开真相";
    });
  });
  openModal(refs.decisionModal);
}

function finishCase() {
  if (!state.citation) {
    showToast("先选一条原文依据，角色才会接受你的指认。");
    return;
  }
  closeModal(refs.decisionModal);
  const data = state.caseData;
  const selectedSuspect = data.suspects.find((item) => item.id === state.selected);
  const correctSuspect = data.suspects.find((item) => item.id === data.correctId);
  const isCorrect = state.selected === data.correctId;
  const citationCorrect = state.citationCorrect;
  const evidenceCount = state.revealed.size;
  const score = 20 + evidenceCount * 10 + (isCorrect ? 35 : 0) + (citationCorrect ? 15 : 0);

  refs.resultModal.classList.toggle("is-wrong", !isCorrect);
  refs.resultSeal.textContent = isCorrect ? "✓" : "!";
  refs.resultKicker.textContent = `终幕 · 真相揭晓 · 证词 ${evidenceCount}/3`;
  refs.resultTitle.textContent =
    isCorrect && citationCorrect
      ? "真相与证据都对上了"
      : isCorrect
        ? "判断对了，但举证没拿准"
        : citationCorrect
          ? "证据找到了，结论反了"
          : "你指错了角色";
  refs.resultScore.textContent = String(score);
  refs.verdictStrip.classList.toggle("is-wrong", !isCorrect);
  refs.verdictStrip.innerHTML = `
    <span>${isCorrect ? "唯一可信证词" : "你指认的是一份被改写的证词"}</span>
    <strong>${escapeHtml(correctSuspect.name)}：${escapeHtml(correctSuspect.claim)}</strong>
    <p>对应原文：“${escapeHtml(correctSuspect.sourceQuote)}”${
      isCorrect
        ? ""
        : `<br />你指认了 ${escapeHtml(selectedSuspect?.name || "未知角色")}，请重点核对数字、条件词和否定词。`
    }<br />你的举证：${
      citationCorrect ? "找到了能够回溯的原文依据。" : `“${escapeHtml(state.citation || "未选择")}”与正确依据不符。`
    }</p>
  `;
  const errorLabels = {
    number: "数字 / 时限被改",
    condition: "条件 / 义务被换",
    negation: "否定关系被反转",
    exception: "范围 / 例外被调换",
    none: "忠实原文"
  };
  refs.errorAnalysis.innerHTML = data.suspects
    .map(
      (suspect) => `
        <div class="error-row ${suspect.correct ? "is-faithful" : ""}">
          <span>${escapeHtml(suspect.name)}</span>
          <strong>${errorLabels[suspect.errorType] || "未识别"}</strong>
          <p>${
            suspect.correct
              ? "证词与原文的事实关系一致。"
              : `可定位错误：“${escapeHtml(suspect.errorSpan || "未标注")}”`
          }</p>
        </div>
      `
    )
    .join("");
  refs.resultExplanation.textContent = data.explanation;
  refs.resultKeyPoints.innerHTML = data.keyPoints
    .map((point) => `<li>${escapeHtml(point)}</li>`)
    .join("");

  openModal(refs.resultModal);
  if (evidenceCount < 3) {
    setTimeout(() => showToast(`你只收集了 ${evidenceCount}/3 份证词，证据越完整，侦破度越高。`), 350);
  }
}

function buildEvidenceOptions(suspect, data) {
  const correctQuote = suspect.sourceQuote;
  const source = String(data.source || "").replace(/\r/g, "");
  const paragraphs = source.split(/\n+/).map((item) => item.trim()).filter(Boolean);
  const sentences = source
    .replace(/\r/g, "")
    .split(/(?<=[。！？!?；;\n])/)
    .map((item) => item.replace(/^[#*\-\d.、\s]+/, "").trim())
    .filter((item) => item.length >= 10);

  const correctKey = normalizeEvidence(correctQuote);
  const seen = new Set([correctKey]);
  const picked = [];

  const sameSource = distortEvidenceQuote(correctQuote);
  if (sameSource && !seen.has(normalizeEvidence(sameSource))) {
    seen.add(normalizeEvidence(sameSource));
    picked.push(sameSource);
  }

  const quoteProbe = correctQuote.slice(0, 18);
  const sourceParagraph =
    paragraphs.find((paragraph) => normalizeEvidence(paragraph).includes(normalizeEvidence(quoteProbe)))
    || paragraphs.find((paragraph) => normalizeEvidence(paragraph).includes(correctKey.slice(0, 12)))
    || "";
  const relatedSentences = sourceParagraph
    .split(/(?<=[。！？!?；;])/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 10);
  const neighbor = relatedSentences.find((item) => {
    const key = normalizeEvidence(item);
    return key && !seen.has(key);
  });
  if (neighbor) {
    seen.add(normalizeEvidence(neighbor));
    picked.push(neighbor);
  }

  const misleading = sentences
    .filter((item) => !seen.has(normalizeEvidence(item)))
    .sort((a, b) => evidenceSimilarity(b, correctQuote) - evidenceSimilarity(a, correctQuote))[0];
  if (misleading) {
    seen.add(normalizeEvidence(misleading));
    picked.push(misleading);
  }

  const fragments = source
    .split(/[。！？!?；;\n，,]+/)
    .map((item) => item.replace(/^[#*\-\d.、\s]+/, "").trim())
    .filter((item) => item.length >= 12);
  for (const fragment of fragments) {
    if (picked.length >= 3) break;
    const key = normalizeEvidence(fragment);
    if (key && !seen.has(key)) {
      seen.add(key);
      picked.push(fragment);
    }
  }

  const options = [correctQuote, ...picked.slice(0, 3)];
  const rotation = hashText(`${data.title}-${suspect.name}`) % options.length;
  return [...options.slice(rotation), ...options.slice(0, rotation)];
}

function distortEvidenceQuote(text) {
  const numeric = /(\d+(?:\.\d+)?)\s*(天|小时|分钟|个工作日|个|次|元|%|年|个月)/;
  if (numeric.test(text)) {
    return text.replace(numeric, (_, number, unit) => {
      const value = Number(number);
      const replacement = value > 9 ? value + 15 : Math.max(2, Math.ceil(value * 1.5));
      return `${replacement}${unit}`;
    });
  }

  const pairs = [
    ["不得", "可以"],
    ["必须", "无需"],
    ["禁止", "允许"],
    ["可以", "不能"],
    ["以内", "以外"],
    ["超过", "未超过"],
    ["免费", "收费"],
    ["有效", "无效"],
    ["包含", "不包含"]
  ];
  for (const [from, to] of pairs) {
    if (text.includes(from)) return text.replace(from, to);
  }
  return "";
}

function evidenceSimilarity(left, right) {
  const a = new Set(normalizeEvidence(left));
  const b = new Set(normalizeEvidence(right));
  let overlap = 0;
  for (const char of a) if (b.has(char)) overlap += 1;
  return overlap / Math.max(a.size, b.size, 1);
}

function normalizeEvidence(value) {
  return String(value || "").replace(/[\s“”"'‘’]+/g, "").trim();
}

function hashText(value) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function closeResult() {
  closeModal(refs.resultModal);
  renderGame();
}

function returnToCreate() {
  closeModal(refs.decisionModal);
  closeModal(refs.resultModal);
  closeModal(refs.howModal);
  refs.gameView.hidden = true;
  refs.createView.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openModal(modal) {
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  modal.querySelector("button")?.focus();
}

function closeModal(modal) {
  modal.hidden = true;
  if ([refs.decisionModal, refs.resultModal, refs.howModal].every((item) => item.hidden)) {
    document.body.style.overflow = "";
  }
}

function closeOnBackdrop(event) {
  if (event.target === event.currentTarget) {
    closeModal(event.currentTarget);
  }
}

function handleEscape(event) {
  if (event.key !== "Escape") return;
  for (const modal of [refs.decisionModal, refs.resultModal, refs.howModal]) {
    if (!modal.hidden) closeModal(modal);
  }
}

function showToast(message) {
  clearTimeout(state.toastTimer);
  refs.toast.textContent = message;
  refs.toast.classList.add("is-visible");
  state.toastTimer = setTimeout(() => refs.toast.classList.remove("is-visible"), 4200);
}

function byId(id) {
  return document.getElementById(id);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("`", "&#096;");
}

function buildStaticCase(source, sourceTitle) {
  const facts = selectStaticFacts(source);
  const title = sourceTitle || inferStaticTitle(source) || "未命名资料";
  const names = [
    ["林书言", "夜间记录员"],
    ["周明远", "资料复核员"],
    ["沈知夏", "交接审核员"]
  ];
  const motives = [
    "急着结束夜班，希望用一个听起来合理的结论尽快交差。",
    "想证明自己记得最准确，于是省略了对自己不利的条件。",
    "害怕被追责，所以把不确定的条款说成了确定结论。"
  ];
  const correctIndex = hashText(source) % 3;
  const suspects = facts.map((fact, index) => {
    const isCorrect = index === correctIndex;
    const changed = isCorrect
      ? { claim: fact, errorType: "none", errorSpan: "" }
      : distortStaticFact(fact);
    return {
      id: `suspect-${index + 1}`,
      name: names[index][0],
      role: names[index][1],
      motive: motives[(index + correctIndex) % motives.length],
      evidenceHint: inferStaticHint(fact),
      anchor: "",
      claim: changed.claim,
      sourceQuote: fact,
      errorType: changed.errorType,
      errorSpan: changed.errorSpan,
      reasoning: isCorrect ? "证词与原文一致。" : "证词引用了原文，但改动了一个关键事实。",
      correct: isCorrect
    };
  });

  return {
    title: `《${title.replace(/[《》]/g, "").slice(0, 18)}》的三份证词`,
    sourceTitle: title,
    location: "北塔图书馆三层阅览区",
    time: "2026年12月1日 23:40",
    briefing:
      "闭馆后，三份值班记录被放在服务台上。它们都声称忠于同一份资料，但其中两份改动了关键条件。请自行回原文找出唯一可信的证词。",
    objective: "核对证词与原始资料，提交唯一可信的记录并从原文中举证。",
    suspects,
    correctId: suspects[correctIndex].id,
    explanation: `可信证词来自${suspects[correctIndex].name}。另外两份分别改动了数字、义务或例外条件。复盘时应同时核对适用对象、条件、数量和处理结果。`,
    keyPoints: facts,
    source,
    mode: "demo"
  };
}

function selectStaticFacts(source) {
  let statements = String(source || "")
    .replace(/\r/g, "")
    .split(/\n+/)
    .flatMap((paragraph) => paragraph.split(/(?<=[。！？!?；;])/))
    .map((item) => item.replace(/^[#*\-\d.、\s]+/, "").trim())
    .filter((item) => item.length >= 8);
  statements = [...new Set(statements)];
  statements.sort((a, b) => staticFactScore(b) - staticFactScore(a));
  const selected = statements.slice(0, 3);
  while (selected.length < 3) {
    selected.push(selected[0] || "资料中没有足够的可核对事实，请补充更具体的规则。");
  }
  return selected;
}

function staticFactScore(text) {
  let score = Math.min(text.length, 180);
  if (/\d/.test(text)) score += 90;
  if (/必须|不得|应当|禁止|仅限|至少|最多|以内|超过/.test(text)) score += 75;
  if (/可以|允许|支持|免费|退还|有效|需要/.test(text)) score += 35;
  return score;
}

function distortStaticFact(text) {
  const numberPattern = /(\d+(?:\.\d+)?)(\s*)(天|小时|分钟|个工作日|元|%|年|个月|次|个)/;
  if (numberPattern.test(text)) {
    let errorSpan = "";
    const claim = text.replace(numberPattern, (_, number, gap, unit) => {
      const original = Number(number);
      const changed = original > 9 ? original + 15 : Math.max(2, Math.ceil(original * 1.5));
      errorSpan = `${changed}${gap}${unit}`;
      return errorSpan;
    });
    return { claim, errorType: "number", errorSpan };
  }
  const replacements = [
    ["不得", "可以", "condition"],
    ["必须", "无需", "condition"],
    ["禁止", "允许", "condition"],
    ["可以", "不能", "negation"],
    ["以内", "以外", "exception"],
    ["超过", "未超过", "exception"],
    ["免费", "收费", "condition"],
    ["有效", "无效", "negation"],
    ["包含", "不包含", "negation"]
  ];
  for (const [from, to, errorType] of replacements) {
    if (text.includes(from)) return { claim: text.replace(from, to), errorType, errorSpan: to };
  }
  return {
    claim: "记录员写下：资料没有对这种情况作出明确规定。",
    errorType: "condition",
    errorSpan: "资料没有对这种情况作出明确规定"
  };
}

function inferStaticHint(text) {
  if (/预约|座位|保留/.test(text)) return "预约资格与保留时限";
  if (/时间|开放|施行|失效|日期/.test(text)) return "时间范围与生效条件";
  if (/费用|价格|收费|免费|退|运费/.test(text)) return "费用责任与退换条件";
  if (/禁止|不得|仅限|允许|可以/.test(text)) return "允许与禁止的适用条件";
  return "资料中的关键条件与例外";
}

function inferStaticTitle(source) {
  const bracket = String(source).match(/《([^》]{2,30})》/);
  if (bracket) return bracket[1];
  return String(source).split(/\r?\n/).map((line) => line.trim()).find((line) => line.length >= 2);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

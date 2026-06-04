(() => {
  if (window.__htmlClickEditor) {
    return;
  }

  const TOOLBAR_ID = "hce-current-page-toolbar";
  const PANEL_ID = "hce-current-page-panel";
  const STYLE_ID = "hce-current-page-style";
  const SAVE_HELPER_URL = "http://127.0.0.1:17863/save";
  const READ_HELPER_URL = "http://127.0.0.1:17863/read";
  const LIST_HELPER_URL = "http://127.0.0.1:17863/list";
  const WRAPPER_CLASS = "hce-current-page-text";
  const IMAGE_EDITABLE_CLASS = "hce-current-page-image";
  const EDITING_CLASS = "hce-current-page-editing";
  const SVG_EDITABLE_CLASS = "hce-current-page-svg-text";
  const SVG_INPUT_CLASS = "hce-current-page-svg-input";
  const MATCH_CLASS = "hce-current-page-match";
  const ACTIVE_MATCH_CLASS = "hce-current-page-match-active";
  const SVG_TEXT_SELECTOR = "svg text, svg tspan, svg textPath";
  const SKIP_SELECTOR = [
    "script",
    "style",
    "textarea",
    "input",
    "select",
    "option",
    "button",
    "svg",
    "canvas",
    "[contenteditable]",
    `#${TOOLBAR_ID}`,
    `#${TOOLBAR_ID} *`,
    `#${PANEL_ID}`,
    `#${PANEL_ID} *`
  ].join(",");

  let enabled = false;
  let idCounter = 0;
  let activeEditor = null;
  let saveFileHandle = null;
  let toolbar = null;
  let panel = null;
  let panelMode = "";
  let searchQuery = "";
  let replaceText = "";
  let searchFeedback = "";
  let customTermWrong = "";
  let customTermCorrect = "";
  let searchMatches = [];
  let activeMatchIndex = -1;
  let allowCodeEditing = false;
  let activeImage = null;
  let originalSource = "";
  let sourceTextNodes = [];
  let imageSourceNodes = [];
  let sourceTextCursor = 0;
  let directoryFiles = [];
  let toolbarDrag = null;

  const changes = new Map();
  const undoStack = [];
  const redoStack = [];
  const sourceTextEdits = new Map();
  const imageAttributeEdits = new Map();
  const DEFAULT_TERMS = [
    { wrong: "示列", correct: "示例" },
    { wrong: "错别子", correct: "错别字" },
    { wrong: "登陆", correct: "登录" },
    { wrong: "帐户", correct: "账户" },
    { wrong: "帐单", correct: "账单" }
  ];

  window.__htmlClickEditor = {
    toggle
  };

  function toggle() {
    if (enabled) {
      disable();
      return;
    }

    enable();
  }

  async function enable() {
    if (enabled) {
      return;
    }

    enabled = true;
    injectStyle();
    await initializeSourceTracker();
    wrapEditableText(document.body);
    markEditableSvgText();
    markEditableImages();
    toolbar = createToolbar();
    document.body.append(toolbar);
    document.addEventListener("click", handleDocumentClick, true);
    document.addEventListener("keydown", handleShortcutKey, true);
    updateToolbar();
  }

  function disable() {
    finishActiveEdit();
    document.removeEventListener("click", handleDocumentClick, true);
    document.removeEventListener("keydown", handleShortcutKey, true);
    unwrapEditableText();
    unmarkEditableSvgText();
    unmarkEditableImages();
    clearSearchMatches();
    panel?.remove();
    toolbar?.remove();
    panel = null;
    toolbar = null;
    enabled = false;
  }

  async function initializeSourceTracker() {
    originalSource = "";
    sourceTextNodes = [];
    imageSourceNodes = [];
    sourceTextCursor = 0;
    sourceTextEdits.clear();
    imageAttributeEdits.clear();

    if (location.protocol !== "file:") {
      return;
    }

    try {
      const response = await fetch(`${READ_HELPER_URL}?fileUrl=${encodeURIComponent(location.href)}`);
      if (!response.ok) {
        return;
      }

      const result = await response.json();
      originalSource = String(result.html || "");
      sourceTextNodes = scanSourceTextNodes(originalSource, { includeCode: allowCodeEditing });
      imageSourceNodes = scanImageSourceNodes(originalSource);
    } catch (error) {
      console.info("HTML Click Editor exact source tracking is unavailable:", error);
    }
  }

  function shouldSkipTextParent(parent) {
    if (!parent || parent.closest(SKIP_SELECTOR)) {
      return true;
    }

    if (!allowCodeEditing && parent.closest("pre, code")) {
      return true;
    }

    if (parent.closest(`.${WRAPPER_CLASS}`)) {
      return true;
    }

    return false;
  }

  function wrapEditableText(root) {
    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (!node.nodeValue?.trim()) {
            return NodeFilter.FILTER_REJECT;
          }

          if (shouldSkipTextParent(node.parentElement)) {
            return NodeFilter.FILTER_REJECT;
          }

          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const textNodes = [];
    while (walker.nextNode()) {
      textNodes.push(walker.currentNode);
    }

    for (const node of textNodes) {
      const span = document.createElement("span");
      span.className = WRAPPER_CLASS;
      span.dataset.hceId = String(idCounter++);
      span.dataset.hceOriginal = node.nodeValue;
      assignSourceTextId(span, node.nodeValue);
      if (node.parentElement?.closest("pre, code")) {
        span.dataset.hceKind = "code";
      }
      span.textContent = node.nodeValue;
      node.replaceWith(span);
    }
  }

  function unwrapEditableText() {
    for (const span of document.querySelectorAll(`.${WRAPPER_CLASS}`)) {
      span.replaceWith(document.createTextNode(span.textContent ?? ""));
    }
  }

  function markEditableSvgText() {
    for (const element of document.querySelectorAll(SVG_TEXT_SELECTOR)) {
      if (element.textContent?.trim()) {
        element.classList.add(SVG_EDITABLE_CLASS);
        element.dataset.hceId = element.dataset.hceId || String(idCounter++);
        element.dataset.hceOriginal = element.dataset.hceOriginal || element.textContent;
        assignSourceTextId(element, element.textContent);
      }
    }
  }

  function unmarkEditableSvgText() {
    for (const element of document.querySelectorAll(`.${SVG_EDITABLE_CLASS}`)) {
      element.classList.remove(SVG_EDITABLE_CLASS, EDITING_CLASS, MATCH_CLASS, ACTIVE_MATCH_CLASS);
      delete element.dataset.hceId;
      delete element.dataset.hceOriginal;
    }
    document.querySelector(`.${SVG_INPUT_CLASS}`)?.remove();
  }

  function markEditableImages() {
    [...document.querySelectorAll("img")].forEach((image, index) => {
      image.classList.add(IMAGE_EDITABLE_CLASS);
      image.dataset.hceId = image.dataset.hceId || `img${index}`;
      image.dataset.hceImageIndex = String(index);
      image.dataset.hceOriginalAlt = image.getAttribute("alt") || "";
      image.dataset.hceOriginalTitle = image.getAttribute("title") || "";
      if (imageSourceNodes[index]) {
        image.dataset.hceSourceImageId = imageSourceNodes[index].id;
      }
    });
  }

  function unmarkEditableImages() {
    for (const image of document.querySelectorAll(`.${IMAGE_EDITABLE_CLASS}`)) {
      image.classList.remove(IMAGE_EDITABLE_CLASS, ACTIVE_MATCH_CLASS);
      delete image.dataset.hceId;
      delete image.dataset.hceImageIndex;
      delete image.dataset.hceOriginalAlt;
      delete image.dataset.hceOriginalTitle;
      delete image.dataset.hceSourceImageId;
    }
  }

  function getEditableElements() {
    return [
      ...document.querySelectorAll(`.${WRAPPER_CLASS}`),
      ...document.querySelectorAll(`.${SVG_EDITABLE_CLASS}`)
    ];
  }

  function handleDocumentClick(event) {
    const target = event.target.closest?.(`.${WRAPPER_CLASS}`);
    if (target) {
      event.preventDefault();
      event.stopPropagation();
      beginTextEdit(target);
      return;
    }

    const svgText = event.target.closest?.(`.${SVG_EDITABLE_CLASS}`);
    if (svgText) {
      event.preventDefault();
      event.stopPropagation();
      beginSvgEdit(svgText);
      return;
    }

    const image = event.target.closest?.(`.${IMAGE_EDITABLE_CLASS}`);
    if (image) {
      event.preventDefault();
      event.stopPropagation();
      openImagePanel(image);
    }
  }

  function handleShortcutKey(event) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      requestSaveConfirmation();
      return;
    }

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) {
        redoLastChange();
      } else {
        undoLastChange();
      }
      return;
    }

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
      event.preventDefault();
      openPanel("search");
    }
  }

  function beginTextEdit(element) {
    if (activeEditor?.element === element) {
      return;
    }

    finishActiveEdit();

    const startingText = element.textContent ?? "";
    const controller = new AbortController();
    const { signal } = controller;

    activeEditor = {
      controller,
      element,
      startingText,
      type: "text"
    };

    element.classList.add(EDITING_CLASS);
    element.setAttribute("contenteditable", "plaintext-only");
    element.focus();
    selectElementText(element);

    element.addEventListener("blur", () => {
      commitTextEdit(element, startingText);
    }, { signal });

    element.addEventListener("keydown", (keyboardEvent) => {
      if (keyboardEvent.key === "Escape") {
        keyboardEvent.preventDefault();
        cancelTextEdit(element, startingText);
        return;
      }

      if (keyboardEvent.key === "Enter" && !keyboardEvent.shiftKey) {
        keyboardEvent.preventDefault();
        element.blur();
      }
    }, { signal });

    element.addEventListener("paste", (pasteEvent) => {
      pasteEvent.preventDefault();
      const text = pasteEvent.clipboardData?.getData("text/plain") ?? "";
      document.execCommand("insertText", false, text);
    }, { signal });
  }

  function beginSvgEdit(element) {
    if (activeEditor?.element === element) {
      return;
    }

    finishActiveEdit();

    const startingText = element.textContent ?? "";
    const input = document.createElement("input");
    const rect = element.getBoundingClientRect();
    const controller = new AbortController();
    const { signal } = controller;

    input.className = SVG_INPUT_CLASS;
    input.value = startingText;
    input.style.left = `${Math.max(8, rect.left + window.scrollX)}px`;
    input.style.top = `${Math.max(8, rect.top + window.scrollY)}px`;
    input.style.minWidth = `${Math.max(120, rect.width + 28)}px`;
    input.style.height = `${Math.max(32, rect.height + 10)}px`;

    document.body.append(input);
    element.classList.add(EDITING_CLASS);

    activeEditor = {
      controller,
      element,
      input,
      startingText,
      type: "svg"
    };

    input.focus();
    input.select();

    input.addEventListener("blur", () => {
      commitSvgEdit(element, input, startingText);
    }, { signal });

    input.addEventListener("keydown", (keyboardEvent) => {
      if (keyboardEvent.key === "Escape") {
        keyboardEvent.preventDefault();
        cancelSvgEdit(element, input, startingText);
        return;
      }

      if (keyboardEvent.key === "Enter") {
        keyboardEvent.preventDefault();
        input.blur();
      }
    }, { signal });
  }

  function commitTextEdit(element, startingText) {
    const nextText = element.textContent ?? "";
    clearTextEdit(element);

    if (nextText !== startingText) {
      recordChange(element, startingText, nextText);
    }
  }

  function commitSvgEdit(element, input, startingText) {
    const nextText = input.value;
    clearSvgEdit(element, input);

    if (nextText !== startingText) {
      element.textContent = nextText;
      recordChange(element, startingText, nextText);
    }
  }

  function cancelTextEdit(element, startingText) {
    element.textContent = startingText;
    clearTextEdit(element);
  }

  function cancelSvgEdit(element, input, startingText) {
    element.textContent = startingText;
    clearSvgEdit(element, input);
  }

  function clearTextEdit(element) {
    if (!activeEditor || activeEditor.element !== element) {
      return;
    }

    activeEditor.controller.abort();
    element.classList.remove(EDITING_CLASS);
    element.removeAttribute("contenteditable");
    activeEditor = null;
  }

  function clearSvgEdit(element, input) {
    if (!activeEditor || activeEditor.element !== element) {
      return;
    }

    activeEditor.controller.abort();
    element.classList.remove(EDITING_CLASS);
    input.remove();
    activeEditor = null;
  }

  function finishActiveEdit() {
    if (!activeEditor) {
      return;
    }

    if (activeEditor.type === "svg") {
      activeEditor.input.blur();
      return;
    }

    activeEditor.element.blur();
  }

  function recordChange(element, previousText, nextText) {
    undoStack.push({
      element,
      previousText,
      nextText
    });
    redoStack.length = 0;
    updateChangeForElement(element);
    setSaveStatus("未保存");
  }

  function updateChangeForElement(element) {
    const id = element.dataset.hceId;
    const originalText = element.dataset.hceOriginal ?? "";
    const currentText = element.textContent ?? "";

    if (!id) {
      return;
    }

    if (currentText === originalText) {
      changes.delete(id);
      if (element.dataset.hceSourceTextId) {
        sourceTextEdits.delete(element.dataset.hceSourceTextId);
      }
    } else {
      changes.set(id, {
        currentText,
        element,
        id,
        originalText
      });
      if (element.dataset.hceSourceTextId) {
        sourceTextEdits.set(element.dataset.hceSourceTextId, currentText);
      }
    }

    updateToolbar();
    renderActivePanel();
  }

  function assignSourceTextId(element, text) {
    if (sourceTextNodes.length === 0) {
      return;
    }

    const normalizedText = String(text);
    for (let index = sourceTextCursor; index < sourceTextNodes.length; index += 1) {
      const node = sourceTextNodes[index];
      if (decodeHtmlText(node.raw) === normalizedText) {
        element.dataset.hceSourceTextId = node.id;
        sourceTextCursor = index + 1;
        return;
      }
    }
  }

  function undoLastChange() {
    const last = undoStack.pop();
    if (!last) {
      return;
    }

    applyHistoryEntry(last, "undo");
    redoStack.push(last);
    if (last.type === "imageMeta") {
      updateImageChangeForHistory(last, "undo");
    } else {
      updateChangeForElement(last.element);
    }
    setSaveStatus(changes.size === 0 ? "" : "未保存");
  }

  function redoLastChange() {
    const last = redoStack.pop();
    if (!last) {
      return;
    }

    applyHistoryEntry(last, "redo");
    undoStack.push(last);
    if (last.type === "imageMeta") {
      updateImageChangeForHistory(last, "redo");
    } else {
      updateChangeForElement(last.element);
    }
    setSaveStatus("未保存");
  }

  function applyHistoryEntry(entry, direction) {
    if (entry.type === "imageMeta") {
      const alt = direction === "undo" ? entry.beforeAlt : entry.nextAlt;
      const title = direction === "undo" ? entry.beforeTitle : entry.nextTitle;
      entry.element.setAttribute("alt", alt);
      entry.element.setAttribute("title", title);
      return;
    }

    entry.element.textContent = direction === "undo" ? entry.previousText : entry.nextText;
  }

  function updateImageChangeForHistory(entry, direction) {
    const id = `${entry.element.dataset.hceId}:meta`;
    const originalAlt = entry.element.dataset.hceOriginalAlt || "";
    const originalTitle = entry.element.dataset.hceOriginalTitle || "";
    const currentAlt = entry.element.getAttribute("alt") || "";
    const currentTitle = entry.element.getAttribute("title") || "";
    const sourceImageId = entry.element.dataset.hceSourceImageId;

    if (sourceImageId) {
      imageAttributeEdits.set(`${sourceImageId}:alt`, currentAlt);
      imageAttributeEdits.set(`${sourceImageId}:title`, currentTitle);
    }

    if (currentAlt === originalAlt && currentTitle === originalTitle) {
      changes.delete(id);
      if (sourceImageId) {
        imageAttributeEdits.delete(`${sourceImageId}:alt`);
        imageAttributeEdits.delete(`${sourceImageId}:title`);
      }
      return;
    }

    changes.set(id, {
      currentText: `alt="${currentAlt}" title="${currentTitle}"`,
      element: entry.element,
      id,
      originalText: `alt="${originalAlt}" title="${originalTitle}"`
    });
  }

  function clearAllChanges() {
    finishActiveEdit();

    for (const change of changes.values()) {
      if (change.id.endsWith(":meta") && change.element instanceof HTMLImageElement) {
        change.element.setAttribute("alt", change.element.dataset.hceOriginalAlt || "");
        change.element.setAttribute("title", change.element.dataset.hceOriginalTitle || "");
      } else {
        change.element.textContent = change.originalText;
      }
    }

    changes.clear();
    sourceTextEdits.clear();
    imageAttributeEdits.clear();
    undoStack.length = 0;
    redoStack.length = 0;
    clearSearchMatches();
    updateToolbar();
    renderActivePanel();
    setSaveStatus("");
  }

  function runSearch(nextIndex = 0, feedback = "") {
    clearSearchMatches();

    const query = searchQuery.trim();
    if (!query) {
      activeMatchIndex = -1;
      searchFeedback = "";
      renderActivePanel();
      return;
    }

    searchMatches = getEditableElements()
      .filter((element) => (element.textContent ?? "").includes(query));

    for (const element of searchMatches) {
      element.classList.add(MATCH_CLASS);
    }

    activeMatchIndex = searchMatches.length === 0
      ? -1
      : Math.min(Math.max(nextIndex, 0), searchMatches.length - 1);
    searchFeedback = feedback || (searchMatches.length === 0
      ? "没有找到匹配内容。"
      : `找到 ${searchMatches.length} 处匹配。`);
    activateSearchMatch();
    renderActivePanel();
  }

  function clearSearchMatches() {
    for (const element of searchMatches) {
      element.classList.remove(MATCH_CLASS, ACTIVE_MATCH_CLASS);
    }
    searchMatches = [];
    activeMatchIndex = -1;
  }

  function resetSearchResults() {
    clearSearchMatches();
    searchFeedback = "";
    updateToolbar();
    updateSearchSummary();
  }

  function updateSearchSummary() {
    if (!panel || panelMode !== "search") {
      return;
    }

    const summary = panel.querySelector("[data-hce-search-summary]");
    if (!summary) {
      return;
    }

    if (!searchQuery.trim()) {
      summary.textContent = "输入关键词后点击“查找”。";
      return;
    }

    const matchText = searchMatches.length === 0
      ? "尚未查找。"
      : `匹配 ${searchMatches.length} 处${activeMatchIndex >= 0 ? `，当前 ${activeMatchIndex + 1}` : ""}`;
    summary.textContent = searchFeedback ? `${matchText} ${searchFeedback}` : matchText;
  }

  function activateSearchMatch() {
    for (const element of searchMatches) {
      element.classList.remove(ACTIVE_MATCH_CLASS);
    }

    const current = searchMatches[activeMatchIndex];
    if (!current) {
      return;
    }

    current.classList.add(ACTIVE_MATCH_CLASS);
    current.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  }

  function moveSearch(delta) {
    if (searchMatches.length === 0) {
      return;
    }

    activeMatchIndex = (activeMatchIndex + delta + searchMatches.length) % searchMatches.length;
    activateSearchMatch();
    renderActivePanel();
  }

  function replaceCurrentMatch() {
    const current = searchMatches[activeMatchIndex];
    if (!current || !searchQuery) {
      updateSearchSummary();
      return;
    }

    const before = current.textContent ?? "";
    const after = before.replace(searchQuery, replaceText);
    if (after === before) {
      searchFeedback = "当前匹配没有可替换内容。";
      updateSearchSummary();
      return;
    }

    current.textContent = after;
    recordChange(current, before, after);
    searchFeedback = "本次成功替换 1 处。";
    runSearch(
      Math.min(activeMatchIndex, Math.max(0, searchMatches.length - 1)),
      "本次成功替换 1 处。"
    );
  }

  function replaceAllMatches() {
    if (!searchQuery || searchMatches.length === 0) {
      updateSearchSummary();
      return;
    }

    const elements = [...searchMatches];

    let replaceCount = 0;

    for (const element of elements) {
      const before = element.textContent ?? "";
      replaceCount += countOccurrences(before, searchQuery);
      const after = before.split(searchQuery).join(replaceText);
      if (after !== before) {
        element.textContent = after;
        recordChange(element, before, after);
      }
    }

    runSearch(0, `本次成功替换 ${replaceCount} 处。`);
  }

  async function requestSaveConfirmation() {
    finishActiveEdit();

    if (changes.size === 0) {
      await saveCurrentPage();
      return;
    }

    openPanel("diff");
  }

  async function saveCurrentPage() {
    finishActiveEdit();
    const source = createCleanSource();

    if (location.protocol === "file:" && await saveWithLocalHelper(source)) {
      markChangesSaved(source);
      return;
    }

    if (!("showSaveFilePicker" in window)) {
      alert("本地保存助手未启动，当前浏览器也不支持授权保存，已改用导出下载。");
      exportCurrentPage();
      return;
    }

    try {
      setSaveStatus("保存中");
      if (!saveFileHandle) {
        saveFileHandle = await window.showSaveFilePicker({
          suggestedName: createOriginalName(location.pathname),
          types: [
            {
              description: "HTML 文件",
              accept: {
                "text/html": [".html", ".htm"]
              }
            }
          ]
        });
      }

      const writable = await saveFileHandle.createWritable();
      await writable.write(new Blob([source], {
        type: "text/html;charset=utf-8"
      }));
      await writable.close();
      markChangesSaved(source);
    } catch (error) {
      if (error?.name !== "AbortError") {
        console.error("HTML Click Editor save failed:", error);
        setSaveStatus("保存失败");
      }
    }
  }

  function markChangesSaved(savedSource) {
    for (const change of changes.values()) {
      if (change.id.endsWith(":meta") && change.element instanceof HTMLImageElement) {
        change.element.dataset.hceOriginalAlt = change.element.getAttribute("alt") || "";
        change.element.dataset.hceOriginalTitle = change.element.getAttribute("title") || "";
      } else {
        change.element.dataset.hceOriginal = change.element.textContent ?? "";
      }
    }
    changes.clear();
    sourceTextEdits.clear();
    imageAttributeEdits.clear();
    originalSource = savedSource;
    sourceTextNodes = scanSourceTextNodes(originalSource, { includeCode: allowCodeEditing });
    imageSourceNodes = scanImageSourceNodes(originalSource);
    sourceTextCursor = 0;
    updateToolbar();
    renderActivePanel();
    setSaveStatus("已保存");
  }

  async function saveWithLocalHelper(source) {
    try {
      setSaveStatus("保存中");
      const response = await fetch(SAVE_HELPER_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          backup: true,
          fileUrl: location.href,
          html: source
        })
      });

      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || `Save helper returned ${response.status}`);
      }

      return true;
    } catch (error) {
      console.info("HTML Click Editor local save helper is unavailable:", error);
      return false;
    }
  }

  function exportCurrentPage() {
    finishActiveEdit();
    const source = createCleanSource();
    const blob = new Blob([source], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = createExportName(location.pathname);
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function createCleanSource() {
    if (originalSource && (sourceTextEdits.size > 0 || imageAttributeEdits.size > 0)) {
      return applyExactSourceEdits(originalSource);
    }

    const clone = document.documentElement.cloneNode(true);
    clone.querySelector(`#${TOOLBAR_ID}`)?.remove();
    clone.querySelector(`#${PANEL_ID}`)?.remove();
    clone.querySelector(`#${STYLE_ID}`)?.remove();
    clone.querySelector(`.${SVG_INPUT_CLASS}`)?.remove();

    for (const span of clone.querySelectorAll(`.${WRAPPER_CLASS}`)) {
      span.replaceWith(clone.ownerDocument.createTextNode(span.textContent ?? ""));
    }

    for (const element of clone.querySelectorAll(`.${SVG_EDITABLE_CLASS}, .${EDITING_CLASS}, .${MATCH_CLASS}, .${ACTIVE_MATCH_CLASS}`)) {
      element.classList.remove(SVG_EDITABLE_CLASS, EDITING_CLASS, MATCH_CLASS, ACTIVE_MATCH_CLASS);
    }

    for (const element of clone.querySelectorAll("[data-hce-id], [data-hce-original]")) {
      delete element.dataset.hceId;
      delete element.dataset.hceOriginal;
    }

    return `<!doctype html>\n${clone.outerHTML}`;
  }

  function createToolbar() {
    const element = document.createElement("div");
    element.id = TOOLBAR_ID;
    element.innerHTML = `
      <div class="hce-toolbar-meta">
        <div class="hce-toolbar-title">HTML Click Editor</div>
        <div class="hce-toolbar-count">已修改 <strong data-hce-count>0</strong> 处</div>
        <div class="hce-toolbar-status" data-hce-status></div>
      </div>
      <div class="hce-toolbar-actions">
        <button type="button" class="hce-tool-blue" data-hce-search>${icon("search")}<span>查找</span></button>
        <button type="button" class="hce-tool-indigo" data-hce-changes>${icon("list")}<span>修改</span></button>
        <button type="button" class="hce-tool-violet" data-hce-directory>${icon("folder")}<span>目录</span></button>
        <button type="button" class="hce-tool-amber" data-hce-terms>${icon("spell")}<span>术语</span></button>
        <button type="button" class="hce-tool-slate" data-hce-code-toggle>${icon("code")}<span data-hce-code-label>代码关</span></button>
        <button type="button" class="hce-tool-muted" data-hce-undo>${icon("undo")}<span>撤销</span></button>
        <button type="button" class="hce-tool-muted" data-hce-redo>${icon("redo")}<span>重做</span></button>
        <button type="button" class="hce-tool-green" data-hce-save>${icon("save")}<span>保存</span></button>
        <button type="button" class="hce-tool-cyan" data-hce-export>${icon("download")}<span>导出</span></button>
      </div>
      <div class="hce-toolbar-footer">
        <button type="button" class="hce-toolbar-danger" data-hce-close>${icon("x")}<span>退出</span></button>
      </div>
    `;

    element.querySelector("[data-hce-search]").addEventListener("click", () => openPanel("search"));
    element.querySelector("[data-hce-changes]").addEventListener("click", () => openPanel("changes"));
    element.querySelector("[data-hce-directory]").addEventListener("click", () => openPanel("directory"));
    element.querySelector("[data-hce-terms]").addEventListener("click", () => openPanel("terms"));
    element.querySelector("[data-hce-code-toggle]").addEventListener("click", toggleCodeEditing);
    element.querySelector("[data-hce-undo]").addEventListener("click", undoLastChange);
    element.querySelector("[data-hce-redo]").addEventListener("click", redoLastChange);
    element.querySelector("[data-hce-save]").addEventListener("click", requestSaveConfirmation);
    element.querySelector("[data-hce-export]").addEventListener("click", exportCurrentPage);
    element.querySelector("[data-hce-close]").addEventListener("click", disable);
    element.querySelector(".hce-toolbar-meta").addEventListener("pointerdown", beginToolbarDrag);
    applyStoredToolbarPosition(element);

    return element;
  }

  function icon(name) {
    const paths = {
      code: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
      folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
      list: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
      redo: '<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 15-6.7L21 13"/>',
      save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>',
      search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>',
      spell: '<path d="m6 16 6-12 6 12"/><path d="M8 12h8"/><path d="M4 20h16"/>',
      undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
      x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'
    };

    return `<svg class="hce-button-icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;
  }

  function openPanel(mode) {
    panelMode = panelMode === mode && panel ? "" : mode;

    if (!panelMode) {
      panel?.remove();
      panel = null;
      return;
    }

    if (!panel) {
      panel = document.createElement("div");
      panel.id = PANEL_ID;
      document.body.append(panel);
    }

    renderActivePanel();
    positionPanelNearToolbar();
  }

  function renderActivePanel() {
    if (!panel || !panelMode) {
      return;
    }

    if (panelMode === "search") {
      renderSearchPanel();
      return;
    }

    if (panelMode === "diff") {
      renderDiffPanel();
      return;
    }

    if (panelMode === "directory") {
      renderDirectoryPanel();
      return;
    }

    if (panelMode === "terms") {
      renderTermsPanel();
      return;
    }

    if (panelMode === "image") {
      renderImagePanel();
      return;
    }

    renderChangesPanel();
  }

  function renderSearchPanel() {
    panel.innerHTML = `
      <div class="hce-panel-header">
        <strong>搜索与替换</strong>
        <button type="button" class="hce-button-ghost hce-panel-close" data-hce-panel-close aria-label="关闭面板">×</button>
      </div>
      <label>查找
        <input type="search" data-hce-find value="${escapeAttribute(searchQuery)}" placeholder="输入要查找的文字">
      </label>
      <label>替换为
        <input type="text" data-hce-replace value="${escapeAttribute(replaceText)}" placeholder="输入替换文字">
      </label>
      <div class="hce-search-actions">
        <button type="button" class="hce-button-primary" data-hce-run-search>查找</button>
        <button type="button" class="hce-button-secondary" data-hce-prev-match>上一个匹配</button>
        <button type="button" class="hce-button-secondary" data-hce-next-match>下一个匹配</button>
      </div>
      <div class="hce-search-actions hce-search-actions-muted">
        <button type="button" class="hce-button-secondary" data-hce-replace-current>替换当前</button>
        <button type="button" class="hce-button-secondary" data-hce-replace-all>全部替换</button>
      </div>
      <p class="hce-panel-note" data-hce-search-summary></p>
    `;

    panel.querySelector("[data-hce-panel-close]").addEventListener("click", () => openPanel(""));
    panel.querySelector("[data-hce-find]").addEventListener("input", (event) => {
      searchQuery = event.target.value;
      resetSearchResults();
    });
    panel.querySelector("[data-hce-replace]").addEventListener("input", (event) => {
      replaceText = event.target.value;
    });
    panel.querySelector("[data-hce-run-search]").addEventListener("click", () => runSearch(0));
    panel.querySelector("[data-hce-prev-match]").addEventListener("click", () => moveSearch(-1));
    panel.querySelector("[data-hce-next-match]").addEventListener("click", () => moveSearch(1));
    panel.querySelector("[data-hce-replace-current]").addEventListener("click", replaceCurrentMatch);
    panel.querySelector("[data-hce-replace-all]").addEventListener("click", replaceAllMatches);
    updateSearchSummary();
    panel.querySelector("[data-hce-find]").focus();
  }

  function renderChangesPanel() {
    const rows = [...changes.values()];
    panel.innerHTML = `
      <div class="hce-panel-header">
        <strong>修改列表</strong>
        <button type="button" class="hce-button-ghost hce-panel-close" data-hce-panel-close aria-label="关闭面板">×</button>
      </div>
      <div class="hce-panel-actions">
        <button type="button" class="hce-button-primary" data-hce-show-diff>保存前 Diff</button>
        <button type="button" class="hce-button-danger" data-hce-clear-all ${rows.length === 0 ? "disabled" : ""}>清空修改</button>
      </div>
      <div class="hce-change-list">
        ${rows.length === 0 ? '<p class="hce-panel-note">还没有修改。</p>' : rows.map(renderChangeRow).join("")}
      </div>
    `;

    panel.querySelector("[data-hce-panel-close]").addEventListener("click", () => openPanel(""));
    panel.querySelector("[data-hce-show-diff]").addEventListener("click", () => openPanel("diff"));
    panel.querySelector("[data-hce-clear-all]")?.addEventListener("click", clearAllChanges);
    panel.querySelectorAll("[data-hce-change-id]").forEach((button) => {
      button.addEventListener("click", () => jumpToChange(button.dataset.hceChangeId));
    });
  }

  function renderDiffPanel() {
    const rows = [...changes.values()];
    panel.innerHTML = `
      <div class="hce-panel-header">
        <strong>保存前 Diff</strong>
        <button type="button" class="hce-button-ghost hce-panel-close" data-hce-panel-close aria-label="关闭面板">×</button>
      </div>
      <div class="hce-change-list hce-diff-list">
        ${rows.length === 0 ? '<p class="hce-panel-note">没有待保存修改。</p>' : rows.map(renderChangeRow).join("")}
      </div>
      <div class="hce-panel-actions">
        <button type="button" class="hce-button-primary" data-hce-confirm-save ${rows.length === 0 ? "disabled" : ""}>确认保存</button>
        <button type="button" class="hce-button-secondary" data-hce-back-changes>返回修改列表</button>
      </div>
    `;

    panel.querySelector("[data-hce-panel-close]").addEventListener("click", () => openPanel(""));
    panel.querySelector("[data-hce-confirm-save]")?.addEventListener("click", saveCurrentPage);
    panel.querySelector("[data-hce-back-changes]").addEventListener("click", () => openPanel("changes"));
    panel.querySelectorAll("[data-hce-change-id]").forEach((button) => {
      button.addEventListener("click", () => jumpToChange(button.dataset.hceChangeId));
    });
  }

  async function renderDirectoryPanel() {
    if (directoryFiles.length === 0) {
      directoryFiles = await fetchDirectoryFiles();
    }

    panel.innerHTML = `
      <div class="hce-panel-header">
        <strong>目录模式</strong>
        <button type="button" class="hce-button-ghost hce-panel-close" data-hce-panel-close aria-label="关闭面板">×</button>
      </div>
      <div class="hce-panel-actions">
        <button type="button" class="hce-button-primary" data-hce-refresh-directory>刷新列表</button>
      </div>
      <div class="hce-change-list">
        ${directoryFiles.length === 0 ? '<p class="hce-panel-note">没有读取到同目录 HTML 文件。请确认本地保存助手正在运行。</p>' : directoryFiles.map(renderDirectoryRow).join("")}
      </div>
    `;

    panel.querySelector("[data-hce-panel-close]").addEventListener("click", () => openPanel(""));
    panel.querySelector("[data-hce-refresh-directory]").addEventListener("click", async () => {
      directoryFiles = await fetchDirectoryFiles();
      renderDirectoryPanel();
    });
    panel.querySelectorAll("[data-hce-file-url]").forEach((button) => {
      button.addEventListener("click", () => {
        location.href = button.dataset.hceFileUrl;
      });
    });
  }

  function renderTermsPanel() {
    const findings = getTermFindings();
    panel.innerHTML = `
      <div class="hce-panel-header">
        <strong>错别字 / 术语检查</strong>
        <button type="button" class="hce-button-ghost hce-panel-close" data-hce-panel-close aria-label="关闭面板">×</button>
      </div>
      <div class="hce-term-editor">
        <label>错误词
          <input type="text" data-hce-term-wrong value="${escapeAttribute(customTermWrong)}" placeholder="例如：示列">
        </label>
        <label>推荐词
          <input type="text" data-hce-term-correct value="${escapeAttribute(customTermCorrect)}" placeholder="例如：示例">
        </label>
        <button type="button" class="hce-button-primary" data-hce-check-custom-term>检查自定义术语</button>
      </div>
      <div class="hce-change-list">
        ${findings.length === 0 ? '<p class="hce-panel-note">没有发现术语问题。可在上方输入一组自定义术语后检查。</p>' : findings.map(renderTermRow).join("")}
      </div>
    `;

    panel.querySelector("[data-hce-panel-close]").addEventListener("click", () => openPanel(""));
    panel.querySelector("[data-hce-term-wrong]").addEventListener("input", (event) => {
      customTermWrong = event.target.value;
    });
    panel.querySelector("[data-hce-term-correct]").addEventListener("input", (event) => {
      customTermCorrect = event.target.value;
    });
    panel.querySelector("[data-hce-check-custom-term]").addEventListener("click", renderTermsPanel);
    panel.querySelectorAll("[data-hce-term-index]").forEach((button) => {
      button.addEventListener("click", () => replaceTermFinding(findings[Number(button.dataset.hceTermIndex)]));
    });
  }

  function openImagePanel(image) {
    activeImage = image;
    panelMode = "image";
    if (!panel) {
      panel = document.createElement("div");
      panel.id = PANEL_ID;
      document.body.append(panel);
    }
    renderActivePanel();
  }

  function renderImagePanel() {
    if (!activeImage) {
      panelMode = "changes";
      renderChangesPanel();
      return;
    }

    const caption = getImageCaptionElement(activeImage);
    panel.innerHTML = `
      <div class="hce-panel-header">
        <strong>图片信息</strong>
        <button type="button" class="hce-button-ghost hce-panel-close" data-hce-panel-close aria-label="关闭面板">×</button>
      </div>
      <label>alt
        <input type="text" data-hce-image-alt value="${escapeAttribute(activeImage.getAttribute("alt") || "")}" placeholder="图片替代文字">
      </label>
      <label>title
        <input type="text" data-hce-image-title value="${escapeAttribute(activeImage.getAttribute("title") || "")}" placeholder="图片标题">
      </label>
      <label>figcaption
        <input type="text" data-hce-image-caption value="${escapeAttribute(caption?.textContent || "")}" placeholder="图片说明">
      </label>
      <div class="hce-panel-actions">
        <button type="button" class="hce-button-primary" data-hce-apply-image>应用</button>
        <button type="button" class="hce-button-secondary" data-hce-jump-image>跳到图片</button>
      </div>
      <p class="hce-panel-note">会保存图片的 alt/title；如果图片在 figure 中，也可以同步修改 figcaption。</p>
    `;

    panel.querySelector("[data-hce-panel-close]").addEventListener("click", () => openPanel(""));
    panel.querySelector("[data-hce-jump-image]").addEventListener("click", () => {
      activeImage.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    });
    panel.querySelector("[data-hce-apply-image]").addEventListener("click", () => {
      applyImageMetadata(activeImage, {
        alt: panel.querySelector("[data-hce-image-alt]").value,
        title: panel.querySelector("[data-hce-image-title]").value,
        caption: panel.querySelector("[data-hce-image-caption]").value
      });
    });
  }

  function renderDirectoryRow(file) {
    return `
      <button type="button" class="hce-change-row hce-directory-row" data-hce-file-url="${escapeAttribute(file.url)}">
        <span>${escapeHtml(file.name)}</span>
        <span class="hce-change-arrow">→</span>
        <span>${file.url === location.href ? "当前文件" : "打开"}</span>
      </button>
    `;
  }

  function renderTermRow(finding, index) {
    return `
      <button type="button" class="hce-change-row" data-hce-term-index="${index}">
        <span class="hce-change-before">${escapeHtml(finding.wrong)}</span>
        <span class="hce-change-arrow">→</span>
        <span class="hce-change-after">${escapeHtml(finding.correct)}</span>
      </button>
    `;
  }

  function renderChangeRow(change) {
    return `
      <button type="button" class="hce-change-row" data-hce-change-id="${escapeAttribute(change.id)}">
        <span class="hce-change-before">${escapeHtml(shorten(change.originalText))}</span>
        <span class="hce-change-arrow">→</span>
        <span class="hce-change-after">${escapeHtml(shorten(change.currentText))}</span>
      </button>
    `;
  }

  function jumpToChange(id) {
    const change = changes.get(id);
    if (!change) {
      return;
    }

    change.element.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    change.element.classList.add(ACTIVE_MATCH_CLASS);
    window.setTimeout(() => change.element.classList.remove(ACTIVE_MATCH_CLASS), 1000);
  }

  async function fetchDirectoryFiles() {
    if (location.protocol !== "file:") {
      return [];
    }

    try {
      const response = await fetch(`${LIST_HELPER_URL}?fileUrl=${encodeURIComponent(location.href)}`);
      if (!response.ok) {
        return [];
      }
      const result = await response.json();
      return Array.isArray(result.files) ? result.files : [];
    } catch (error) {
      console.info("HTML Click Editor directory mode is unavailable:", error);
      return [];
    }
  }

  function getTermFindings() {
    const findings = [];
    for (const element of getEditableElements()) {
      const text = element.textContent || "";
      const terms = [...DEFAULT_TERMS];
      if (customTermWrong.trim() && customTermCorrect.trim()) {
        terms.unshift({
          correct: customTermCorrect.trim(),
          wrong: customTermWrong.trim()
        });
      }
      for (const term of terms) {
        if (text.includes(term.wrong)) {
          findings.push({
            ...term,
            element
          });
        }
      }
    }
    return findings;
  }

  function replaceTermFinding(finding) {
    if (!finding) {
      return;
    }

    const before = finding.element.textContent || "";
    const after = before.replace(finding.wrong, finding.correct);
    if (after === before) {
      return;
    }

    finding.element.textContent = after;
    recordChange(finding.element, before, after);
    finding.element.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    renderTermsPanel();
  }

  function getImageCaptionElement(image) {
    const figure = image.closest("figure");
    if (!figure) {
      return null;
    }

    return figure.querySelector(`figcaption .${WRAPPER_CLASS}`)
      || figure.querySelector("figcaption");
  }

  function applyImageMetadata(image, metadata) {
    const beforeAlt = image.getAttribute("alt") || "";
    const beforeTitle = image.getAttribute("title") || "";
    const sourceImageId = image.dataset.hceSourceImageId;

    image.setAttribute("alt", metadata.alt);
    image.setAttribute("title", metadata.title);

    if (sourceImageId) {
      imageAttributeEdits.set(`${sourceImageId}:alt`, metadata.alt);
      imageAttributeEdits.set(`${sourceImageId}:title`, metadata.title);
    }

    if (metadata.alt !== beforeAlt || metadata.title !== beforeTitle) {
      const id = `${image.dataset.hceId}:meta`;
      changes.set(id, {
        currentText: `alt="${metadata.alt}" title="${metadata.title}"`,
        element: image,
        id,
        originalText: `alt="${beforeAlt}" title="${beforeTitle}"`
      });
      undoStack.push({
        element: image,
        previousText: `alt="${beforeAlt}" title="${beforeTitle}"`,
        nextText: `alt="${metadata.alt}" title="${metadata.title}"`,
        type: "imageMeta",
        beforeAlt,
        beforeTitle,
        nextAlt: metadata.alt,
        nextTitle: metadata.title
      });
      redoStack.length = 0;
    }

    const caption = getImageCaptionElement(image);
    if (caption && metadata.caption !== caption.textContent) {
      const before = caption.textContent || "";
      caption.textContent = metadata.caption;
      recordChange(caption, before, metadata.caption);
    }

    updateToolbar();
    renderActivePanel();
    setSaveStatus("未保存");
  }

  function updateToolbar() {
    if (!toolbar) {
      return;
    }

    toolbar.querySelector("[data-hce-count]").textContent = String(changes.size);
    toolbar.querySelector("[data-hce-undo]").disabled = undoStack.length === 0;
    toolbar.querySelector("[data-hce-redo]").disabled = redoStack.length === 0;
    toolbar.querySelector("[data-hce-code-label]").textContent = allowCodeEditing ? "代码开" : "代码关";
  }

  function beginToolbarDrag(event) {
    if (!toolbar || event.button !== 0) {
      return;
    }

    const rect = toolbar.getBoundingClientRect();
    toolbarDrag = {
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top
    };
    toolbar.setPointerCapture?.(event.pointerId);
    toolbar.classList.add("hce-toolbar-dragging");
    document.addEventListener("pointermove", moveToolbar);
    document.addEventListener("pointerup", endToolbarDrag, { once: true });
  }

  function moveToolbar(event) {
    if (!toolbar || !toolbarDrag) {
      return;
    }

    const rect = toolbar.getBoundingClientRect();
    const left = clamp(event.clientX - toolbarDrag.offsetX, 8, window.innerWidth - rect.width - 8);
    const top = clamp(event.clientY - toolbarDrag.offsetY, 8, window.innerHeight - rect.height - 8);
    setToolbarPosition(left, top);
  }

  function endToolbarDrag() {
    if (!toolbar) {
      return;
    }

    const rect = toolbar.getBoundingClientRect();
    localStorage.setItem("hce-toolbar-position", JSON.stringify({
      left: rect.left,
      top: rect.top
    }));
    toolbar.classList.remove("hce-toolbar-dragging");
    toolbarDrag = null;
    document.removeEventListener("pointermove", moveToolbar);
  }

  function applyStoredToolbarPosition(element) {
    try {
      const value = JSON.parse(localStorage.getItem("hce-toolbar-position") || "null");
      if (value && Number.isFinite(value.left) && Number.isFinite(value.top)) {
        setToolbarPosition(
          clamp(value.left, 8, window.innerWidth - 120),
          clamp(value.top, 8, window.innerHeight - 120),
          element
        );
      }
    } catch {
      localStorage.removeItem("hce-toolbar-position");
    }
  }

  function setToolbarPosition(left, top, target = toolbar) {
    if (!target) {
      return;
    }

    target.style.left = `${left}px`;
    target.style.top = `${top}px`;
    target.style.right = "auto";

    if (target === toolbar) {
      positionPanelNearToolbar();
    }
  }

  function positionPanelNearToolbar() {
    if (!panel || !toolbar) {
      return;
    }

    const gap = 8;
    const toolbarRect = toolbar.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const panelWidth = panelRect.width || Math.min(520, window.innerWidth - 154);
    const panelHeight = panelRect.height || Math.min(620, window.innerHeight - 36);
    let left = toolbarRect.left - panelWidth - gap;

    if (left < gap) {
      left = toolbarRect.right + gap;
    }

    panel.style.left = `${clamp(left, gap, Math.max(gap, window.innerWidth - panelWidth - gap))}px`;
    panel.style.top = `${clamp(toolbarRect.top, gap, Math.max(gap, window.innerHeight - panelHeight - gap))}px`;
    panel.style.right = "auto";
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(value, max));
  }

  async function toggleCodeEditing() {
    allowCodeEditing = !allowCodeEditing;

    if (allowCodeEditing) {
      await initializeSourceTracker();
      wrapEditableText(document.body);
    } else {
      for (const span of document.querySelectorAll(`.${WRAPPER_CLASS}[data-hce-kind="code"]`)) {
        span.replaceWith(document.createTextNode(span.textContent || ""));
      }
      await initializeSourceTracker();
    }

    updateToolbar();
    setSaveStatus("未保存");
  }

  function setSaveStatus(text) {
    if (!toolbar) {
      return;
    }

    toolbar.querySelector("[data-hce-status]").textContent = text;
  }

  function applyExactSourceEdits(source) {
    const replacements = [];

    for (const node of sourceTextNodes) {
      if (sourceTextEdits.has(node.id)) {
        replacements.push({
          start: node.start,
          end: node.end,
          value: escapeTextNode(sourceTextEdits.get(node.id))
        });
      }
    }

    for (const image of imageSourceNodes) {
      for (const attrName of ["alt", "title"]) {
        const key = `${image.id}:${attrName}`;
        if (!imageAttributeEdits.has(key)) {
          continue;
        }

        const value = escapeAttributeValue(imageAttributeEdits.get(key));
        const attr = image.attrs[attrName];
        if (attr) {
          replacements.push({
            start: attr.valueStart,
            end: attr.valueEnd,
            value
          });
        } else {
          replacements.push({
            start: image.insertAt,
            end: image.insertAt,
            value: ` ${attrName}="${value}"`
          });
        }
      }
    }

    return replacements
      .sort((a, b) => b.start - a.start)
      .reduce((current, replacement) => (
        current.slice(0, replacement.start) + replacement.value + current.slice(replacement.end)
      ), source);
  }

  function scanSourceTextNodes(source, options = {}) {
    const nodes = [];
    const stack = [];
    let index = 0;

    while (index < source.length) {
      if (source[index] === "<") {
        if (source.startsWith("<!--", index)) {
          const end = source.indexOf("-->", index + 4);
          index = end === -1 ? source.length : end + 3;
          continue;
        }

        const tag = readSourceTag(source, index);
        if (!tag) {
          index += 1;
          continue;
        }

        if (tag.name) {
          if (tag.isClosing) {
            const stackIndex = stack.lastIndexOf(tag.name);
            if (stackIndex !== -1) {
              stack.splice(stackIndex);
            }
          } else if (!tag.isSelfClosing) {
            stack.push(tag.name);
          }
        }

        if (!tag.isClosing && ["script", "style", "textarea", "title", "noscript"].includes(tag.name)) {
          index = findRawTextEndInSource(source, tag.name, tag.end);
          continue;
        }

        index = tag.end;
        continue;
      }

      const start = index;
      const nextTag = source.indexOf("<", start);
      index = nextTag === -1 ? source.length : nextTag;
      const raw = source.slice(start, index);

      if (!raw.trim()) {
        continue;
      }

      if (!options.includeCode && (stack.includes("pre") || stack.includes("code"))) {
        continue;
      }

      nodes.push({
        id: `srcText${nodes.length}`,
        raw,
        start,
        end: index
      });
    }

    return nodes;
  }

  function scanImageSourceNodes(source) {
    const images = [];
    const imagePattern = /<img\b[^>]*>/gi;
    let match;

    while ((match = imagePattern.exec(source))) {
      const tag = match[0];
      const tagStart = match.index;
      const attrs = {};
      const attrPattern = /\s([A-Za-z_:][\w:.-]*)\s*=\s*(["'])(.*?)\2/gs;
      let attrMatch;

      while ((attrMatch = attrPattern.exec(tag))) {
        const name = attrMatch[1].toLowerCase();
        const quoteOffset = attrMatch.index + attrMatch[0].indexOf(attrMatch[2]);
        const valueStart = tagStart + quoteOffset + 1;
        attrs[name] = {
          valueStart,
          valueEnd: valueStart + attrMatch[3].length
        };
      }

      const closeOffset = tag.endsWith("/>") ? tag.length - 2 : tag.length - 1;
      images.push({
        attrs,
        id: `srcImage${images.length}`,
        insertAt: tagStart + closeOffset
      });
    }

    return images;
  }

  function readSourceTag(source, start) {
    const end = findSourceTagEnd(source, start);
    if (end === -1) {
      return null;
    }

    const body = source.slice(start + 1, end - 1).trim();
    if (!body || body.startsWith("!") || body.startsWith("?")) {
      return { end, isClosing: false, isSelfClosing: true, name: "" };
    }

    const isClosing = body.startsWith("/");
    const nameMatch = body.slice(isClosing ? 1 : 0).match(/^([A-Za-z][A-Za-z0-9:-]*)/);
    const name = nameMatch ? nameMatch[1].toLowerCase() : "";

    return {
      end,
      isClosing,
      isSelfClosing: /\/\s*$/.test(body) || ["br", "hr", "img", "input", "meta", "link"].includes(name),
      name
    };
  }

  function findSourceTagEnd(source, start) {
    let quote = "";

    for (let index = start + 1; index < source.length; index += 1) {
      const char = source[index];
      if (quote) {
        if (char === quote) {
          quote = "";
        }
        continue;
      }
      if (char === '"' || char === "'") {
        quote = char;
        continue;
      }
      if (char === ">") {
        return index + 1;
      }
    }

    return -1;
  }

  function findRawTextEndInSource(source, tagName, contentStart) {
    const pattern = new RegExp(`<\\s*/\\s*${escapeRegExp(tagName)}\\s*>`, "i");
    const match = pattern.exec(source.slice(contentStart));
    return match ? contentStart + match.index + match[0].length : source.length;
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) {
      return;
    }

    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .${WRAPPER_CLASS} {
        border-radius: 3px !important;
        cursor: text !important;
        outline: 1px dashed transparent !important;
        outline-offset: 2px !important;
        transition: background-color 120ms ease, outline-color 120ms ease !important;
      }

      .${WRAPPER_CLASS}:hover {
        background: rgba(18, 100, 216, 0.1) !important;
        outline-color: rgba(18, 100, 216, 0.55) !important;
      }

      .${SVG_EDITABLE_CLASS} {
        cursor: text !important;
        outline: 1px dashed transparent !important;
        outline-offset: 3px !important;
      }

      .${SVG_EDITABLE_CLASS}:hover {
        outline-color: rgba(18, 100, 216, 0.65) !important;
      }

      .${IMAGE_EDITABLE_CLASS} {
        cursor: pointer !important;
        outline: 2px solid transparent !important;
        outline-offset: 3px !important;
        transition: outline-color 120ms ease, box-shadow 120ms ease !important;
      }

      .${IMAGE_EDITABLE_CLASS}:hover {
        box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.12) !important;
        outline-color: rgba(37, 99, 235, 0.7) !important;
      }

      .${WRAPPER_CLASS}.${EDITING_CLASS},
      .${SVG_EDITABLE_CLASS}.${EDITING_CLASS} {
        background: rgba(255, 236, 153, 0.75) !important;
        outline: 2px solid #1264d8 !important;
      }

      .${MATCH_CLASS} {
        background: rgba(250, 204, 21, 0.35) !important;
        outline: 1px dashed rgba(202, 138, 4, 0.9) !important;
      }

      .${ACTIVE_MATCH_CLASS} {
        background: rgba(37, 99, 235, 0.22) !important;
        outline: 2px solid #2563eb !important;
      }

      .${SVG_INPUT_CLASS} {
        background: #ffffff !important;
        border: 2px solid #1264d8 !important;
        border-radius: 6px !important;
        box-shadow: 0 10px 28px rgba(15, 23, 42, 0.22) !important;
        color: #172033 !important;
        font: 16px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
        padding: 4px 8px !important;
        position: absolute !important;
        z-index: 2147483646 !important;
      }

      #${TOOLBAR_ID},
      #${PANEL_ID} {
        box-sizing: border-box !important;
        color: #ffffff !important;
        font: 14px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
        letter-spacing: 0 !important;
        z-index: 2147483647 !important;
      }

      #${TOOLBAR_ID} {
        background: linear-gradient(180deg, #ffffff 0%, #eef6ff 100%) !important;
        border: 1px solid rgba(148, 163, 184, 0.55) !important;
        border-radius: 8px !important;
        box-shadow: 0 16px 38px rgba(37, 99, 235, 0.18), 0 3px 10px rgba(15, 23, 42, 0.12) !important;
        display: grid !important;
        grid-template-rows: auto 1fr auto !important;
        gap: 12px !important;
        height: min(620px, calc(100vh - 36px)) !important;
        padding: 12px !important;
        position: fixed !important;
        right: 18px !important;
        top: 18px !important;
        width: 112px !important;
      }

      #${TOOLBAR_ID} .hce-toolbar-meta {
        background: rgba(255, 255, 255, 0.68) !important;
        border: 1px solid rgba(203, 213, 225, 0.8) !important;
        border-radius: 6px !important;
        cursor: grab !important;
        display: grid !important;
        gap: 4px !important;
        min-width: 0 !important;
        padding: 8px !important;
        user-select: none !important;
      }

      #${TOOLBAR_ID}.hce-toolbar-dragging .hce-toolbar-meta {
        cursor: grabbing !important;
      }

      #${TOOLBAR_ID} .hce-toolbar-actions {
        align-content: start !important;
        display: grid !important;
        gap: 8px !important;
      }

      #${TOOLBAR_ID} .hce-toolbar-footer {
        display: grid !important;
      }

      #${TOOLBAR_ID} .hce-toolbar-title {
        color: #0f2744 !important;
        font-size: 12px !important;
        font-weight: 700 !important;
        line-height: 1.2 !important;
      }

      #${TOOLBAR_ID} .hce-toolbar-count,
      #${TOOLBAR_ID} .hce-toolbar-status {
        color: #475569 !important;
        font-size: 12px !important;
        line-height: 1.25 !important;
      }

      #${TOOLBAR_ID} .hce-toolbar-status {
        color: #047857 !important;
        min-height: 16px !important;
      }

      #${TOOLBAR_ID} .hce-toolbar-danger {
        background: #dc2626 !important;
        border-color: #ef4444 !important;
        color: #ffffff !important;
      }

      #${TOOLBAR_ID} .hce-toolbar-danger:hover:not(:disabled) {
        background: #b91c1c !important;
        border-color: #f87171 !important;
      }

      #${TOOLBAR_ID} button,
      #${PANEL_ID} button {
        align-items: center !important;
        background: #ffffff !important;
        border: 1px solid #cbd5e1 !important;
        border-radius: 6px !important;
        color: #172033 !important;
        cursor: pointer !important;
        display: inline-flex !important;
        font: inherit !important;
        font-weight: 650 !important;
        justify-content: center !important;
        min-height: 32px !important;
        padding: 0 8px !important;
        transition: background-color 120ms ease, border-color 120ms ease, box-shadow 120ms ease, transform 120ms ease !important;
        width: 100% !important;
      }

      #${TOOLBAR_ID} button {
        gap: 6px !important;
      }

      #${TOOLBAR_ID} .hce-button-icon {
        fill: none !important;
        height: 15px !important;
        min-width: 15px !important;
        stroke: currentColor !important;
        stroke-linecap: round !important;
        stroke-linejoin: round !important;
        stroke-width: 2.2 !important;
        width: 15px !important;
      }

      #${TOOLBAR_ID} .hce-tool-blue {
        background: #dbeafe !important;
        border-color: #93c5fd !important;
        color: #1d4ed8 !important;
      }

      #${TOOLBAR_ID} .hce-tool-indigo {
        background: #e0e7ff !important;
        border-color: #a5b4fc !important;
        color: #4338ca !important;
      }

      #${TOOLBAR_ID} .hce-tool-violet {
        background: #ede9fe !important;
        border-color: #c4b5fd !important;
        color: #6d28d9 !important;
      }

      #${TOOLBAR_ID} .hce-tool-amber {
        background: #fef3c7 !important;
        border-color: #fcd34d !important;
        color: #92400e !important;
      }

      #${TOOLBAR_ID} .hce-tool-slate,
      #${TOOLBAR_ID} .hce-tool-muted {
        background: #e2e8f0 !important;
        border-color: #cbd5e1 !important;
        color: #334155 !important;
      }

      #${TOOLBAR_ID} .hce-tool-green {
        background: #dcfce7 !important;
        border-color: #86efac !important;
        color: #166534 !important;
      }

      #${TOOLBAR_ID} .hce-tool-cyan {
        background: #cffafe !important;
        border-color: #67e8f9 !important;
        color: #0e7490 !important;
      }

      #${TOOLBAR_ID} button:disabled,
      #${PANEL_ID} button:disabled {
        cursor: not-allowed !important;
        opacity: 0.45 !important;
      }

      #${TOOLBAR_ID} button:hover:not(:disabled),
      #${PANEL_ID} button:hover:not(:disabled) {
        box-shadow: 0 5px 14px rgba(15, 23, 42, 0.14) !important;
        transform: translateY(-1px) !important;
      }

      #${TOOLBAR_ID} button:active:not(:disabled),
      #${PANEL_ID} button:active:not(:disabled) {
        box-shadow: none !important;
        transform: translateY(0) !important;
      }

      #${PANEL_ID} {
        background: #f8fafc !important;
        border: 1px solid #d8e0eb !important;
        border-radius: 8px !important;
        box-shadow: 0 16px 42px rgba(15, 23, 42, 0.26) !important;
        color: #172033 !important;
        height: min(620px, calc(100vh - 36px)) !important;
        max-height: min(620px, calc(100vh - 36px)) !important;
        overflow: auto !important;
        padding: 14px !important;
        position: fixed !important;
        right: 136px !important;
        top: 18px !important;
        width: min(520px, calc(100vw - 154px)) !important;
      }

      #${PANEL_ID} .hce-panel-header,
      #${PANEL_ID} .hce-panel-actions {
        align-items: center !important;
        display: flex !important;
        gap: 8px !important;
        justify-content: space-between !important;
        margin-bottom: 10px !important;
      }

      #${PANEL_ID} .hce-panel-header {
        border-bottom: 1px solid #e2e8f0 !important;
        min-height: 34px !important;
        padding-bottom: 10px !important;
        padding-right: 38px !important;
        position: relative !important;
      }

      #${PANEL_ID} .hce-panel-header strong {
        color: #0f2744 !important;
        font-size: 15px !important;
      }

      #${PANEL_ID} .hce-panel-close {
        border-radius: 50% !important;
        font-size: 18px !important;
        height: 28px !important;
        line-height: 1 !important;
        min-height: 28px !important;
        padding: 0 !important;
        position: absolute !important;
        right: 0 !important;
        top: 0 !important;
        width: 28px !important;
      }

      #${PANEL_ID} label {
        color: #475569 !important;
        display: block !important;
        font-size: 13px !important;
        margin: 8px 0 !important;
      }

      #${PANEL_ID} input {
        background: #ffffff !important;
        border: 1px solid #cbd5e1 !important;
        border-radius: 6px !important;
        box-sizing: border-box !important;
        color: #172033 !important;
        display: block !important;
        font: inherit !important;
        margin-top: 4px !important;
        min-height: 34px !important;
        padding: 6px 8px !important;
        width: 100% !important;
      }

      #${PANEL_ID} input:focus {
        border-color: #2563eb !important;
        box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14) !important;
        outline: 0 !important;
      }

      #${PANEL_ID} .hce-search-actions {
        background: #ffffff !important;
        border: 1px solid #e2e8f0 !important;
        border-radius: 8px !important;
        display: grid !important;
        gap: 8px !important;
        grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
        margin-top: 10px !important;
        padding: 10px !important;
      }

      #${PANEL_ID} .hce-term-editor {
        background: #ffffff !important;
        border: 1px solid #e2e8f0 !important;
        border-radius: 8px !important;
        display: grid !important;
        gap: 10px !important;
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        margin-bottom: 10px !important;
        padding: 10px !important;
      }

      #${PANEL_ID} .hce-term-editor button {
        grid-column: 1 / -1 !important;
        min-height: 36px !important;
      }

      #${PANEL_ID} .hce-search-actions-muted {
        background: #f1f5f9 !important;
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      }

      #${PANEL_ID} .hce-search-actions button {
        min-height: 34px !important;
        width: 100% !important;
      }

      #${PANEL_ID} .hce-button-primary {
        background: #2563eb !important;
        border-color: #2563eb !important;
        color: #ffffff !important;
      }

      #${PANEL_ID} .hce-button-primary:hover {
        background: #1d4ed8 !important;
      }

      #${PANEL_ID} .hce-button-secondary {
        background: #ffffff !important;
        border: 1px solid #cbd5e1 !important;
        color: #1f2937 !important;
      }

      #${PANEL_ID} .hce-button-secondary:hover {
        background: #eef6ff !important;
        border-color: #93c5fd !important;
      }

      #${PANEL_ID} .hce-button-danger {
        background: #fff1f2 !important;
        border-color: #fda4af !important;
        color: #be123c !important;
      }

      #${PANEL_ID} .hce-button-danger:hover {
        background: #ffe4e6 !important;
        border-color: #fb7185 !important;
      }

      #${PANEL_ID} .hce-button-ghost {
        background: #ffffff !important;
        border-color: #e2e8f0 !important;
        color: #334155 !important;
        min-height: 32px !important;
      }

      #${PANEL_ID} .hce-button-ghost:hover {
        background: #f1f5f9 !important;
        border-color: #cbd5e1 !important;
      }

      #${PANEL_ID} .hce-panel-note {
        background: #eff6ff !important;
        border: 1px solid #bfdbfe !important;
        border-radius: 6px !important;
        color: #315b8f !important;
        margin: 10px 0 0 !important;
        padding: 8px 10px !important;
      }

      #${PANEL_ID} .hce-change-list {
        display: grid !important;
        gap: 8px !important;
      }

      #${PANEL_ID} .hce-diff-list + .hce-panel-actions {
        background: #ffffff !important;
        border: 1px solid #e2e8f0 !important;
        border-radius: 8px !important;
        margin-top: 10px !important;
        padding: 10px !important;
      }

      #${PANEL_ID} .hce-change-row {
        align-items: center !important;
        background: #ffffff !important;
        border: 1px solid #e2e8f0 !important;
        border-radius: 8px !important;
        display: grid !important;
        gap: 8px !important;
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) !important;
        min-height: 40px !important;
        text-align: left !important;
        width: 100% !important;
      }

      #${PANEL_ID} .hce-change-before,
      #${PANEL_ID} .hce-change-after {
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        white-space: nowrap !important;
      }

      #${PANEL_ID} .hce-change-before {
        color: #b91c1c !important;
      }

      #${PANEL_ID} .hce-change-after {
        color: #047857 !important;
      }
    `;
    document.head.append(style);
  }

  function selectElementText(element) {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function isElementInViewport(element) {
    const rect = element.getBoundingClientRect();
    return rect.top >= 0
      && rect.left >= 0
      && rect.bottom <= window.innerHeight
      && rect.right <= window.innerWidth;
  }

  function shorten(text) {
    const normalized = String(text).replace(/\s+/g, " ").trim();
    return normalized.length > 80 ? `${normalized.slice(0, 80)}...` : normalized;
  }

  function countOccurrences(text, query) {
    if (!query) {
      return 0;
    }

    let count = 0;
    let index = 0;

    while (index < text.length) {
      const found = text.indexOf(query, index);
      if (found === -1) {
        break;
      }
      count += 1;
      index = found + query.length;
    }

    return count;
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  }

  function escapeTextNode(value) {
    return escapeHtml(value);
  }

  function escapeAttributeValue(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll('"', "&quot;")
      .replaceAll("<", "&lt;");
  }

  function decodeHtmlText(value) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = value;
    return textarea.value;
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function escapeAttribute(value) {
    return escapeHtml(value).replaceAll('"', "&quot;");
  }

  function createExportName(pathname) {
    const rawName = decodeURIComponent(pathname.split("/").pop() || "document.html");
    return rawName.replace(/(\.html?)?$/i, ".edited.html");
  }

  function createOriginalName(pathname) {
    const rawName = decodeURIComponent(pathname.split("/").pop() || "document.html");
    return /\.html?$/i.test(rawName) ? rawName : `${rawName}.html`;
  }
})();

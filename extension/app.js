import {
  applyTextEdits,
  createInstrumentedHtml,
  scanEditableTextNodes
} from "../src/htmlTextMapper.mjs";

const fileInput = document.querySelector("#fileInput");
const fileName = document.querySelector("#fileName");
const previewFrame = document.querySelector("#previewFrame");
const emptyState = document.querySelector("#emptyState");
const changeCount = document.querySelector("#changeCount");
const undoButton = document.querySelector("#undoButton");
const exportButton = document.querySelector("#exportButton");

let originalSource = "";
let originalNodes = [];
let originalTextById = new Map();
let edits = new Map();
let history = [];
let loadedFileName = "document.html";
let activeEditor = null;

fileInput.addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) {
    return;
  }

  loadedFileName = file.name || "document.html";
  originalSource = await file.text();
  originalNodes = scanEditableTextNodes(originalSource);
  originalTextById = new Map(
    originalNodes.map((node) => [node.id, decodeHtmlText(node.raw)])
  );
  edits = new Map();
  history = [];

  fileName.textContent = loadedFileName;
  emptyState.classList.add("hidden");
  exportButton.disabled = false;
  renderPreview();
  updateStatus();
});

undoButton.addEventListener("click", () => {
  if (history.length === 0) {
    return;
  }

  edits = history.pop();
  renderPreview();
  updateStatus();
});

exportButton.addEventListener("click", () => {
  if (!originalSource) {
    return;
  }

  const updatedSource = applyTextEdits(originalSource, originalNodes, edits);
  downloadHtml(updatedSource, createExportName(loadedFileName));
});

function renderPreview() {
  const currentSource = applyTextEdits(originalSource, originalNodes, edits);
  const { html } = createInstrumentedHtml(currentSource);

  previewFrame.onload = wirePreviewDocument;
  previewFrame.srcdoc = createPreviewDocument(html);
}

function wirePreviewDocument() {
  const doc = previewFrame.contentDocument;
  if (!doc) {
    return;
  }

  doc.addEventListener("click", (event) => {
    const target = event.target.closest?.("[data-hce-id]");
    if (!target) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    beginEdit(target);
  });
}

function beginEdit(element) {
  if (activeEditor?.element === element) {
    return;
  }

  finishActiveEdit();

  const id = element.dataset.hceId;
  const startingText = element.textContent;
  const controller = new AbortController();
  const { signal } = controller;

  activeEditor = {
    controller,
    element,
    id,
    startingText
  };

  element.classList.add("hce-editing");
  element.setAttribute("contenteditable", "plaintext-only");
  element.focus();
  selectElementText(element);

  element.addEventListener("blur", () => {
    commitEdit(element, id, startingText);
  }, { signal });

  element.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit(element, startingText);
      return;
    }

    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      element.blur();
    }
  }, { signal });

  element.addEventListener("paste", (event) => {
    event.preventDefault();
    const text = event.clipboardData?.getData("text/plain") ?? "";
    element.ownerDocument.execCommand("insertText", false, text);
  }, { signal });
}

function commitEdit(element, id, startingText) {
  const nextText = element.textContent;
  clearActiveEdit(element);

  if (nextText === startingText) {
    return;
  }

  history.push(new Map(edits));

  if (nextText === originalTextById.get(id)) {
    edits.delete(id);
  } else {
    edits.set(id, nextText);
  }

  renderPreview();
  updateStatus();
}

function cancelEdit(element, startingText) {
  element.textContent = startingText;
  clearActiveEdit(element);
}

function clearActiveEdit(element) {
  if (!activeEditor || activeEditor.element !== element) {
    return;
  }

  activeEditor.controller.abort();
  element.classList.remove("hce-editing");
  element.removeAttribute("contenteditable");
  activeEditor = null;
}

function finishActiveEdit() {
  if (activeEditor) {
    activeEditor.element.blur();
  }
}

function updateStatus() {
  changeCount.textContent = String(edits.size);
  undoButton.disabled = history.length === 0;
}

function createPreviewDocument(html) {
  const style = `
    <style>
      .hce-editable-text {
        border-radius: 3px;
        cursor: text;
        outline: 1px dashed transparent;
        outline-offset: 2px;
        transition: background-color 120ms ease, outline-color 120ms ease;
      }
      .hce-editable-text:hover {
        background: rgba(18, 100, 216, 0.1);
        outline-color: rgba(18, 100, 216, 0.55);
      }
      .hce-editable-text.hce-editing {
        background: rgba(255, 236, 153, 0.65);
        outline: 2px solid #1264d8;
      }
    </style>
  `;

  if (/<\/head\s*>/i.test(html)) {
    return html.replace(/<\/head\s*>/i, `${style}</head>`);
  }

  return `<!doctype html><html><head>${style}</head><body>${html}</body></html>`;
}

function selectElementText(element) {
  const doc = element.ownerDocument;
  const range = doc.createRange();
  range.selectNodeContents(element);
  const selection = doc.defaultView.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function decodeHtmlText(raw) {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = raw;
  return textarea.value;
}

function downloadHtml(source, name) {
  const blob = new Blob([source], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function createExportName(name) {
  return name.replace(/(\.html?)?$/i, ".edited.html");
}

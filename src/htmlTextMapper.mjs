const RAW_TEXT_TAGS = new Set([
  "script",
  "style",
  "textarea",
  "title",
  "noscript"
]);

export function scanEditableTextNodes(source) {
  const nodes = [];
  let index = 0;

  while (index < source.length) {
    if (source[index] === "<") {
      if (source.startsWith("<!--", index)) {
        index = findCommentEnd(source, index);
        continue;
      }

      const tag = readTag(source, index);
      if (!tag) {
        index += 1;
        continue;
      }

      if (!tag.isClosing && RAW_TEXT_TAGS.has(tag.name)) {
        index = findRawTextEnd(source, tag.name, tag.end);
        continue;
      }

      index = tag.end;
      continue;
    }

    const start = index;
    const end = source.indexOf("<", start);
    index = end === -1 ? source.length : end;

    const raw = source.slice(start, index);
    if (raw.trim().length === 0) {
      continue;
    }

    nodes.push({
      id: `t${nodes.length}`,
      start,
      end: index,
      raw
    });
  }

  return nodes;
}

export function createInstrumentedHtml(source) {
  const nodes = scanEditableTextNodes(source);
  let result = "";
  let cursor = 0;

  for (const node of nodes) {
    result += source.slice(cursor, node.start);
    result += `<span class="hce-editable-text" data-hce-id="${node.id}">`;
    result += node.raw;
    result += "</span>";
    cursor = node.end;
  }

  result += source.slice(cursor);

  return {
    html: result,
    nodes
  };
}

export function applyTextEdits(source, nodes, edits) {
  let updated = source;
  const editedNodes = nodes
    .filter((node) => edits.has(node.id))
    .sort((a, b) => b.start - a.start);

  for (const node of editedNodes) {
    const replacement = escapeTextNode(String(edits.get(node.id)));
    updated = updated.slice(0, node.start) + replacement + updated.slice(node.end);
  }

  return updated;
}

export function escapeTextNode(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function findCommentEnd(source, start) {
  const end = source.indexOf("-->", start + 4);
  return end === -1 ? source.length : end + 3;
}

function readTag(source, start) {
  const end = findTagEnd(source, start);
  if (end === -1) {
    return null;
  }

  const body = source.slice(start + 1, end - 1).trimStart();
  if (!body || body[0] === "!" || body[0] === "?") {
    return {
      end,
      isClosing: false,
      name: ""
    };
  }

  const isClosing = body[0] === "/";
  const nameStart = isClosing ? 1 : 0;
  const match = body.slice(nameStart).match(/^([A-Za-z][A-Za-z0-9:-]*)/);

  return {
    end,
    isClosing,
    name: match ? match[1].toLowerCase() : ""
  };
}

function findTagEnd(source, start) {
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

function findRawTextEnd(source, tagName, contentStart) {
  const closeTagPattern = new RegExp(`<\\s*/\\s*${escapeRegExp(tagName)}\\s*>`, "i");
  const remainder = source.slice(contentStart);
  const match = closeTagPattern.exec(remainder);

  if (!match) {
    return source.length;
  }

  return contentStart + match.index + match[0].length;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

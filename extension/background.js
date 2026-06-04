chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) {
    return;
  }

  if (!canInjectInto(tab.url)) {
    await showFailureHelp(
      tab.id,
      "请先打开一个本地 HTML 页面，再点击 HTML Click Editor"
    );
    return;
  }

  try {
    await chrome.scripting.executeScript({
      files: ["extension/contentScript.js"],
      target: { tabId: tab.id }
    });

    await chrome.scripting.executeScript({
      func: () => window.__htmlClickEditor?.toggle(),
      target: { tabId: tab.id }
    });
    await clearActionHint(tab.id);
  } catch (error) {
    await showFailureHelp(tab.id, getInjectionHint(error));
  }
});

function canInjectInto(url = "") {
  return url.startsWith("file://")
    || url.startsWith("http://")
    || url.startsWith("https://");
}

function getInjectionHint(error) {
  const message = String(error?.message ?? error);
  if (message.includes("Cannot access contents of url") && message.includes("file://")) {
    return "请在扩展详情里开启“允许访问文件网址”，然后刷新 HTML 页面";
  }

  return "当前页面不允许注入，请在本地 HTML 页面中使用";
}

async function showActionHint(tabId, title) {
  await chrome.action.setBadgeText({ tabId, text: "!" });
  await chrome.action.setBadgeBackgroundColor({ tabId, color: "#d93025" });
  await chrome.action.setTitle({ tabId, title });
}

async function showFailureHelp(tabId, title) {
  await showActionHint(tabId, title);
  const url = chrome.runtime.getURL(
    `extension/help.html?message=${encodeURIComponent(title)}`
  );
  await chrome.tabs.create({ url });
}

async function clearActionHint(tabId) {
  await chrome.action.setBadgeText({ tabId, text: "" });
  await chrome.action.setTitle({ tabId, title: "HTML Click Editor" });
}

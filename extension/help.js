const params = new URLSearchParams(location.search);
const message = params.get("message") || "当前页面不允许注入，请在本地 HTML 页面中使用。";
document.querySelector("#message").textContent = message;

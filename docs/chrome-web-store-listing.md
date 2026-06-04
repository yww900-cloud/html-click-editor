# Chrome Web Store Listing

## Extension name

HTML Click Editor

## Short description

在本地 HTML 页面中直接点击文字修改，支持搜索替换、保存前 Diff 和源码级保存。

## Detailed description

HTML Click Editor 是一个面向本地 HTML 文档审校的 Chrome 扩展。它可以在已经打开的 HTML 页面中注入一个轻量工具条，让你像修改文档一样直接点击页面文字进行编辑，而不用把 HTML 拷贝到单独编辑器里反复导出。

它适合处理由 Markdown、PRD、报告、产品说明或内部文档生成的 HTML 文件：打开页面、点击插件图标、修改错别字或术语、查看保存前 Diff，然后写回本地 HTML 文件。

核心能力：

- 直接在当前 HTML 页面中点击文字编辑。
- 支持 SVG 文本编辑，包括 text、tspan、textPath。
- 支持图片 alt、title 和 figure 内 figcaption 编辑。
- 支持搜索与替换，包含替换当前和全部替换。
- 支持保存前 Diff，保存前确认所有待保存修改。
- 支持撤销、重做和修改列表。
- 支持代码块编辑开关，默认避开 pre/code 内容。
- 支持本地保存助手，优先只替换原 HTML 中的文本节点，尽量保留缩进、实体和属性顺序。
- 支持多文件目录模式，方便连续处理同一目录下的 HTML 文档。
- 支持内置错别字 / 术语检查，例如“示列 → 示例”“帐户 → 账户”。

保存说明：

Chrome 扩展不能在没有授权的情况下静默覆盖本地文件。如果你希望点击“保存”后直接写回当前 HTML 文件，请先运行项目内的本地保存助手：

```bash
npm run save-helper
```

保存助手只监听本机 `127.0.0.1:17863`，用于读取、列出和保存你当前打开的本地 HTML 文件。每次写回前会自动生成备份文件。

## Single purpose

HTML Click Editor 的单一用途是：帮助用户在本地 HTML 文档中直接预览并修改可见文本内容，用于文档审校、错别字修正和发布前修订。

## Permissions explanation

### activeTab

用于在用户点击扩展图标后，仅对当前标签页注入编辑工具条。

### scripting

用于把当前页编辑脚本注入到用户主动选择的 HTML 页面中。

### file:// host permission

用于支持本地 HTML 文件。用户需要在扩展详情中开启“允许访问文件网址”，扩展才能在本地 `file://` 页面中工作。

## Privacy statement

HTML Click Editor 不收集、不上传、不出售用户数据。扩展默认只在用户主动点击图标时处理当前页面内容。

当用户运行本地保存助手时，助手只监听本机地址 `127.0.0.1`，用于读取和保存当前本地 HTML 文件，不会连接外部服务。所有编辑和保存操作都发生在用户本机。

## Category

Productivity

## Language

Chinese (Simplified), English

## Store assets

- Icon 128x128: `store-assets/icon-128.png`
- Small promo tile 440x280: `store-assets/promo-small-440x280.png`
- Marquee promo tile 1400x560: `store-assets/marquee-1400x560.png`
- Screenshot 1: `store-assets/screenshot-1-edit-in-page-1280x800.png`
- Screenshot 2: `store-assets/screenshot-2-search-replace-1280x800.png`
- Screenshot 3: `store-assets/screenshot-3-save-diff-1280x800.png`

## Suggested release notes

Initial release:

- Edit visible text directly in local HTML pages.
- Search and replace text in the current document.
- Review changes with a save-before Diff panel.
- Save back to local files with a helper server and automatic backups.
- Edit SVG text and image alt/title metadata.

## Publishing checklist

- [ ] Run `npm test`.
- [ ] Open `chrome://extensions/` and load this folder as an unpacked extension.
- [ ] Confirm `manifest.json` loads without errors.
- [ ] Enable “Allow access to file URLs”.
- [ ] Open `sample.html` and verify in-page editing.
- [ ] Run `npm run save-helper` and verify direct save.
- [ ] Upload `store-assets/icon-128.png` as the store icon.
- [ ] Upload at least one 1280x800 screenshot.
- [ ] Upload `store-assets/promo-small-440x280.png`.
- [ ] Add privacy practices: no remote data collection.
- [ ] Submit for Chrome Web Store review.

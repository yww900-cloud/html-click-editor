# GitHub Publishing

The local repository is ready to publish as `html-click-editor`.

## Option A: GitHub web UI

1. Open <https://github.com/new>.
2. Repository name: `html-click-editor`.
3. Visibility: Public.
4. Do not initialize with README, license, or `.gitignore`; this project already has them.
5. Create the repository.
6. Run:

```bash
git remote add origin https://github.com/YOUR_USERNAME/html-click-editor.git
git push -u origin main
```

## Option B: GitHub CLI

Install and authenticate GitHub CLI, then run:

```bash
gh auth login
gh repo create html-click-editor --public --source=. --remote=origin --push
```

## Chrome Web Store upload package

Use this file for the Chrome Web Store package upload:

```text
dist/html-click-editor-extension-0.1.0.zip
```

Store listing copy is in:

```text
docs/chrome-web-store-listing.md
```

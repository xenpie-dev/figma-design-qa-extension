# Figma Design QA Extension

Developer-first Chrome extension for comparing a live page against a Figma frame.

## Run Locally

```bash
npm install
npm run build
```

Then open Chrome:

1. Go to `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the generated `dist` folder.
5. Open a site, click the extension action, and use the side panel.

## Current v1 Scope

- Chrome Manifest V3.
- HTTP/HTTPS page access for viewport capture, overlay injection, and element inspection.
- Figma frame URL + personal access token.
- Visible viewport capture.
- Manual overlay alignment.
- Browser-side visual diff.
- Basic DOM/CSS inspector.
- Local HTML + JSON zip export.

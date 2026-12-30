# Figma Design QA

A Chrome extension that checks a built page against its Figma frame, from a side panel next to the page. It finds copy that changed, text styles that are off, and pixels that don't match, then exports a report you can hand over.

![The Figma frame, the live page and the pixel diff between them](docs/images/compare.png)

<sup>A demo page. The live version has a smaller heading, a darker button and a reworded line.</sup>

## What it does

- **Copy check.** Reads every text layer in the frame and looks for it on the page. Each one is an exact match, changed (at least 72% similar) or missing. Text on the page that isn't in the design is listed too.
- **Text style check.** Compares font family, size, weight, line height, letter spacing and color on matched text, with small tolerances so rounding doesn't raise false alarms.
- **Overlay.** Lays the frame over the live page. You set the opacity, scale and position.
- **Pixel diff.** Compares a capture of the visible page with the aligned frame and gives a percentage and a marked-up image.
- **Element picker.** Click anything on the page to record its selector, size and main CSS values.
- **Export.** A zip with an HTML report, the raw data as JSON, and the Figma, live and diff images.

<img src="docs/images/side-panel.png" alt="The side panel after a copy check: one changed sentence and one heading with the wrong size and line height" width="320">

## Install

It isn't on the Chrome Web Store, so you build it and load it yourself. You need Node.js and Chrome 116 or later.

```bash
git clone https://github.com/xenpie-dev/figma-design-qa-extension.git
cd figma-design-qa-extension
npm install
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `dist` folder.

## Use it

1. In Figma, create a personal access token that can read file content.
2. Open the page you want to check and click the extension's icon.
3. Paste the token and a link to the frame. The link needs a `node-id`, so select the frame before you copy it.
4. Click **Load frame**, then **Check copy and elements**.
5. For the pixel diff, make the browser window as wide as the frame, click **Capture viewport**, line the frame up, then click **Run diff**.
6. Add notes and click **Export HTML + JSON**.

## Your token and your data

- The token goes only to `api.figma.com`. It's stored unencrypted in this browser's extension storage, so use a read-only token with an expiry date.
- There's no server and no analytics. Captures and comparisons stay in your browser until you export them.
- The extension asks for access to all sites because it has to read and capture whichever page you're checking. It adds its script to a page only when you use it there.

## How it's built

React and TypeScript, bundled with Vite, on Manifest V3.

| Part | What it does |
| --- | --- |
| `src/sidepanel/` | The side panel |
| `src/background.ts` | Service worker: calls Figma, captures the tab, passes messages to the page |
| `public/contentScript.js` | Runs in the page: collects text and styles, draws the overlay, runs the picker |
| `src/lib/figma.ts` | Reads frame links and turns Figma's response into text layers and style samples |
| `src/lib/contentQa.ts` | Matches copy by edit distance and compares text styles |
| `src/lib/imageDiff.ts` | Aligns the images and runs [pixelmatch](https://github.com/mapbox/pixelmatch) |
| `src/lib/report.ts` | Builds the report and the zip |

The code in `src/lib` has unit tests. The content script and the side panel don't yet.

```bash
npm test           # unit tests
npm run typecheck
npm run build
```

## Limits and known issues

- It captures only the part of the page you can see, not the full page.
- Browsers and Figma draw text differently, so a perfect build still won't score 0%. Read the diff image, not only the number.
- Hide the overlay before you capture. If it's on, it ends up in the capture and skews the diff.
- The copy check reads headings, paragraphs, list items, links, buttons, labels, placeholders and image alt text. Text sitting directly in a `div` or `span` is reported as missing.
- Repeated text, such as several "Learn more" links, is checked once.
- Copy and style results show in the side panel but aren't in the exported report yet.
- Letter spacing isn't checked when the page uses the browser default (`normal`).
- Pressing Escape stops the picker on the page, but the panel keeps waiting until you click **Stop**.
- For elements with a `data-test` attribute, the recorded selector says `data-testid`, so it won't match.

(() => {
  if (window.__figmaDesignQaInstalled) {
    return;
  }

  window.__figmaDesignQaInstalled = true;

  let overlayRoot = null;
  let overlayImage = null;
  let hoverBox = null;
  let pickerActive = false;

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    try {
      switch (message.command) {
        case "DESIGN_QA_PING":
          sendResponse({ ok: true });
          break;
        case "DESIGN_QA_GET_PAGE_INFO":
          sendResponse(getPageInfo());
          break;
        case "DESIGN_QA_GET_CONTENT_INFO":
          sendResponse(getContentInfo());
          break;
        case "DESIGN_QA_SET_OVERLAY":
          setOverlay(message.payload);
          sendResponse({ ok: true });
          break;
        case "DESIGN_QA_CLEAR_OVERLAY":
          clearOverlay();
          sendResponse({ ok: true });
          break;
        case "DESIGN_QA_SET_CAPTURE_MODE":
          setCaptureMode(Boolean(message.payload?.active)).then(() => sendResponse({ ok: true }));
          break;
        case "DESIGN_QA_START_PICKER":
          startPicker();
          sendResponse({ ok: true });
          break;
        case "DESIGN_QA_STOP_PICKER":
          stopPicker();
          sendResponse({ ok: true });
          break;
        default:
          sendResponse({ ok: false, error: "Unknown Design QA command." });
      }
    } catch (error) {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "Content script error."
      });
    }

    return true;
  });

  function getPageInfo() {
    return {
      url: window.location.href,
      title: document.title,
      userAgent: navigator.userAgent,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio || 1
      },
      scroll: {
        x: window.scrollX,
        y: window.scrollY
      }
    };
  }

  function getContentInfo() {
    const pageInfo = getPageInfo();
    const textItems = collectTextItems();
    const elements = textItems.reduce(
      (summary, item) => {
        if (item.kind === "heading") summary.headings += 1;
        if (item.kind === "button") summary.buttons += 1;
        if (item.kind === "link") summary.links += 1;
        if (item.kind === "input") summary.inputs += 1;
        if (item.kind === "image") summary.images += 1;
        return summary;
      },
      {
        headings: 0,
        buttons: 0,
        links: 0,
        inputs: 0,
        images: 0,
        imagesMissingAlt: countVisibleImagesMissingAlt()
      }
    );

    return {
      ...pageInfo,
      capturedAt: new Date().toISOString(),
      textItems,
      semanticSummary: elements
    };
  }

  function collectTextItems() {
    const selectors = [
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "button",
      "a",
      "label",
      "input[placeholder]",
      "textarea[placeholder]",
      "img[alt]",
      "p",
      "li"
    ].join(",");
    const nodes = [...document.body.querySelectorAll(selectors)];
    const items = [];
    const seen = new Set();

    for (const node of nodes) {
      if (!isVisibleContentNode(node) || shouldSkipContentNode(node)) {
        continue;
      }

      const text = getNodeQaText(node);

      if (!text) {
        continue;
      }

      const key = `${getNodeKind(node)}:${normalizeContentText(text)}`;

      if (seen.has(key)) {
        continue;
      }

      seen.add(key);
      items.push({
        id: crypto.randomUUID(),
        selector: buildSelector(node),
        tagName: node.tagName.toLowerCase(),
        kind: getNodeKind(node),
        text,
        computed: collectTextStyle(node),
        href: node instanceof HTMLAnchorElement ? node.href : undefined
      });
    }

    return items;
  }

  function collectTextStyle(node) {
    const styles = window.getComputedStyle(node);

    return {
      fontFamily: styles.fontFamily,
      fontSize: parseCssPixelValue(styles.fontSize),
      fontWeight: parseFontWeight(styles.fontWeight),
      lineHeight: parseCssPixelValue(styles.lineHeight),
      letterSpacing: parseCssPixelValue(styles.letterSpacing),
      color: styles.color
    };
  }

  function shouldSkipContentNode(node) {
    return isDuplicateSlideNode(node) || isContainerWithBetterTextTargets(node);
  }

  function getNodeQaText(node) {
    if (node instanceof HTMLImageElement) {
      return normalizeContentText(node.alt || "");
    }

    if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
      return normalizeContentText(node.placeholder || node.getAttribute("aria-label") || "");
    }

    return normalizeContentText(getRenderedText(node) || node.getAttribute("aria-label") || "");
  }

  function getNodeKind(node) {
    const tag = node.tagName.toLowerCase();

    if (/^h[1-6]$/.test(tag)) return "heading";
    if (tag === "button") return "button";
    if (tag === "a") return "link";
    if (tag === "input" || tag === "textarea" || tag === "label") return "input";
    if (tag === "img") return "image";
    return "text";
  }

  function isVisibleContentNode(node) {
    if (!(node instanceof Element)) {
      return false;
    }

    if (
      node.closest("#wpadminbar") ||
      node.closest("[data-design-qa-overlay]") ||
      node.closest("[data-design-qa-hover]") ||
      node.closest("[hidden], [inert]") ||
      node.closest("[aria-hidden='true']") ||
      node.closest(".screen-reader-text, .sr-only, .visually-hidden") ||
      node.closest("script, style, noscript, svg")
    ) {
      return false;
    }

    const styles = window.getComputedStyle(node);
    const rect = node.getBoundingClientRect();

    return (
      styles.display !== "none" &&
      styles.visibility !== "hidden" &&
      Number(styles.opacity) !== 0 &&
      rect.width > 0 &&
      rect.height > 0
    );
  }

  function isContainerWithBetterTextTargets(node) {
    const tag = node.tagName.toLowerCase();

    if (!["a", "button", "label", "li"].includes(tag)) {
      return false;
    }

    const childTargets = [
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "button",
      "a",
      "label",
      "input[placeholder]",
      "textarea[placeholder]",
      "img[alt]",
      "p",
      "li"
    ].join(",");

    return [...node.querySelectorAll(childTargets)].some((child) => isVisibleContentNode(child));
  }

  function isDuplicateSlideNode(node) {
    const duplicate = node.closest(
      ".splide__slide--clone, .swiper-slide-duplicate, [data-swiper-slide-index][aria-hidden='true']"
    );

    if (duplicate) {
      return true;
    }

    const id = node.id || node.closest("[id]")?.id || "";
    return /(^|[-_])clone\d*($|[-_])/i.test(id);
  }

  function getRenderedText(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
      acceptNode(textNode) {
        if (!normalizeContentText(textNode.nodeValue || "")) {
          return NodeFilter.FILTER_REJECT;
        }

        const parent = textNode.parentElement;

        if (!parent || !isVisibleTextParent(parent) || isAccessibilityOnly(parent)) {
          return NodeFilter.FILTER_REJECT;
        }

        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const parts = [];
    let textNode = walker.nextNode();

    while (textNode) {
      parts.push(textNode.nodeValue || "");
      textNode = walker.nextNode();
    }

    return normalizeContentText(parts.join(" "));
  }

  function isVisibleTextParent(node) {
    if (
      node.closest("[hidden], [inert]") ||
      node.closest("[aria-hidden='true']") ||
      node.closest(".screen-reader-text, .sr-only, .visually-hidden") ||
      node.closest("script, style, noscript, svg")
    ) {
      return false;
    }

    const styles = window.getComputedStyle(node);

    return (
      styles.display !== "none" &&
      styles.visibility !== "hidden" &&
      Number(styles.opacity) !== 0 &&
      node.getClientRects().length > 0
    );
  }

  function isAccessibilityOnly(node) {
    const styles = window.getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    const clip = styles.clip || "";

    return (
      styles.clipPath !== "none" ||
      (clip !== "auto" && clip !== "") ||
      (styles.position === "absolute" && rect.width <= 2 && rect.height <= 2)
    );
  }

  function countVisibleImagesMissingAlt() {
    return [...document.body.querySelectorAll("img")]
      .filter((image) => isVisibleContentNode(image))
      .filter((image) => !(image.getAttribute("alt") || "").trim()).length;
  }

  function setOverlay(payload) {
    if (!payload || !payload.imageDataUrl || !payload.alignment) {
      throw new Error("Overlay payload is incomplete.");
    }

    ensureOverlay();

    overlayImage.src = payload.imageDataUrl;
    overlayImage.style.opacity = String(payload.alignment.opacity);
    overlayImage.style.width = `${payload.frameWidth || 0}px`;
    overlayImage.style.transform = `translate(${payload.alignment.offsetX}px, ${payload.alignment.offsetY}px) scale(${payload.alignment.scale})`;
  }

  function ensureOverlay() {
    if (overlayRoot && overlayImage) {
      return;
    }

    overlayRoot = document.createElement("div");
    overlayRoot.setAttribute("data-design-qa-overlay", "true");
    Object.assign(overlayRoot.style, {
      position: "fixed",
      inset: "0",
      zIndex: "2147483646",
      pointerEvents: "none",
      overflow: "hidden"
    });

    overlayImage = document.createElement("img");
    overlayImage.alt = "";
    Object.assign(overlayImage.style, {
      position: "fixed",
      top: "0",
      left: "0",
      maxWidth: "none",
      height: "auto",
      transformOrigin: "top left",
      mixBlendMode: "normal"
    });

    overlayRoot.appendChild(overlayImage);
    document.documentElement.appendChild(overlayRoot);
  }

  function clearOverlay() {
    overlayRoot?.remove();
    overlayRoot = null;
    overlayImage = null;
  }

  function setCaptureMode(active) {
    for (const element of [overlayRoot, hoverBox]) {
      if (element) {
        element.style.visibility = active ? "hidden" : "";
      }
    }

    return active ? waitForPaint() : Promise.resolve();
  }

  function waitForPaint() {
    return new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
      // Animation frames pause in a hidden tab, so don't wait on them forever.
      window.setTimeout(resolve, 250);
    });
  }

  function startPicker() {
    if (pickerActive) {
      return;
    }

    pickerActive = true;
    ensureHoverBox();
    window.addEventListener("mousemove", handlePickerMove, true);
    window.addEventListener("click", handlePickerClick, true);
    window.addEventListener("keydown", handlePickerKeydown, true);
    document.documentElement.style.cursor = "crosshair";
  }

  function stopPicker() {
    pickerActive = false;
    window.removeEventListener("mousemove", handlePickerMove, true);
    window.removeEventListener("click", handlePickerClick, true);
    window.removeEventListener("keydown", handlePickerKeydown, true);
    document.documentElement.style.cursor = "";
    hoverBox?.remove();
    hoverBox = null;
  }

  function handlePickerMove(event) {
    if (!pickerActive) {
      return;
    }

    const target = getInspectableTarget(event.target);

    if (!target) {
      return;
    }

    drawHoverBox(target.getBoundingClientRect());
  }

  function handlePickerClick(event) {
    if (!pickerActive) {
      return;
    }

    const target = getInspectableTarget(event.target);

    if (!target) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    chrome.runtime.sendMessage({
      type: "DESIGN_QA_ELEMENT_SELECTED",
      element: collectElementSnapshot(target)
    });

    stopPicker();
  }

  function handlePickerKeydown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      stopPicker();
      chrome.runtime.sendMessage({ type: "DESIGN_QA_PICKER_CANCELLED" });
    }
  }

  function getInspectableTarget(target) {
    if (!(target instanceof Element)) {
      return null;
    }

    if (target.closest("[data-design-qa-overlay]") || target.closest("[data-design-qa-hover]")) {
      return null;
    }

    return target;
  }

  function ensureHoverBox() {
    if (hoverBox) {
      return;
    }

    hoverBox = document.createElement("div");
    hoverBox.setAttribute("data-design-qa-hover", "true");
    Object.assign(hoverBox.style, {
      position: "fixed",
      zIndex: "2147483647",
      pointerEvents: "none",
      border: "2px solid #17a88b",
      background: "rgba(23, 168, 139, 0.12)",
      boxShadow: "0 0 0 1px rgba(255, 255, 255, 0.85)"
    });
    document.documentElement.appendChild(hoverBox);
  }

  function drawHoverBox(rect) {
    ensureHoverBox();
    Object.assign(hoverBox.style, {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`
    });
  }

  function collectElementSnapshot(element) {
    const rect = element.getBoundingClientRect();
    const styles = window.getComputedStyle(element);

    return {
      id: crypto.randomUUID(),
      capturedAt: new Date().toISOString(),
      selector: buildSelector(element),
      tagName: element.tagName.toLowerCase(),
      textPreview: normalizePreviewText(element.textContent || ""),
      rect: {
        x: Math.round(rect.x * 100) / 100,
        y: Math.round(rect.y * 100) / 100,
        width: Math.round(rect.width * 100) / 100,
        height: Math.round(rect.height * 100) / 100
      },
      computed: {
        display: styles.display,
        position: styles.position,
        width: styles.width,
        height: styles.height,
        margin: [
          styles.marginTop,
          styles.marginRight,
          styles.marginBottom,
          styles.marginLeft
        ].join(" "),
        padding: [
          styles.paddingTop,
          styles.paddingRight,
          styles.paddingBottom,
          styles.paddingLeft
        ].join(" "),
        gap: styles.gap,
        color: styles.color,
        backgroundColor: styles.backgroundColor,
        fontFamily: styles.fontFamily,
        fontSize: styles.fontSize,
        fontWeight: styles.fontWeight,
        lineHeight: styles.lineHeight,
        letterSpacing: styles.letterSpacing,
        border: styles.border,
        borderRadius: styles.borderRadius,
        justifyContent: styles.justifyContent,
        alignItems: styles.alignItems
      }
    };
  }

  function buildSelector(element) {
    if (element.id) {
      return `#${CSS.escape(element.id)}`;
    }

    const testAttribute = ["data-testid", "data-test"].find((name) => element.getAttribute(name));

    if (testAttribute) {
      const testId = element.getAttribute(testAttribute);
      return `${element.tagName.toLowerCase()}[${testAttribute}="${cssAttributeEscape(testId)}"]`;
    }

    const ariaLabel = element.getAttribute("aria-label");

    if (ariaLabel) {
      return `${element.tagName.toLowerCase()}[aria-label="${cssAttributeEscape(ariaLabel)}"]`;
    }

    const path = [];
    let current = element;

    while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.documentElement) {
      let part = current.tagName.toLowerCase();
      const className = [...current.classList].find((name) => /^[a-zA-Z][a-zA-Z0-9_-]+$/.test(name));

      if (className) {
        part += `.${CSS.escape(className)}`;
      } else {
        const siblings = current.parentElement ? [...current.parentElement.children] : [];
        const index = siblings
          .filter((sibling) => sibling.tagName === current.tagName)
          .indexOf(current);
        part += `:nth-of-type(${index + 1})`;
      }

      path.unshift(part);

      if (path.length >= 4) {
        break;
      }

      current = current.parentElement;
    }

    return path.join(" > ");
  }

  function cssAttributeEscape(value) {
    return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  }

  function normalizeContentText(value) {
    return value.replace(/\s+/g, " ").trim();
  }

  function normalizePreviewText(value) {
    return normalizeContentText(value).slice(0, 120);
  }

  function parseCssPixelValue(value) {
    if (!value || value === "normal") {
      return undefined;
    }

    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : undefined;
  }

  function parseFontWeight(value) {
    const keywordWeights = {
      normal: 400,
      bold: 700,
      lighter: 300,
      bolder: 700
    };

    if (value in keywordWeights) {
      return keywordWeights[value];
    }

    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
})();

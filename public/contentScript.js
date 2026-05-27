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
        case "DESIGN_QA_SET_OVERLAY":
          setOverlay(message.payload);
          sendResponse({ ok: true });
          break;
        case "DESIGN_QA_CLEAR_OVERLAY":
          clearOverlay();
          sendResponse({ ok: true });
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
      textPreview: normalizeText(element.textContent || ""),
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

    const testId = element.getAttribute("data-testid") || element.getAttribute("data-test");

    if (testId) {
      return `${element.tagName.toLowerCase()}[data-testid="${cssAttributeEscape(testId)}"]`;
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

  function normalizeText(value) {
    return value.replace(/\s+/g, " ").trim().slice(0, 120);
  }
})();

(function () {
  "use strict";

  const labels = {en: {dialog: "Source reference", link: "Read on Sefaria"}};

  const byParagraph = new Map();
  const triggerData = new WeakMap();

  for (const reference of window.mequbalReferences || []) {
    const group = byParagraph.get(reference.paragraphId) || [];
    group.push(reference);
    byParagraph.set(reference.paragraphId, group);
  }

  const popup = document.createElement("div");
  popup.id = "reference-popover";
  popup.className = "reference-popover";
  popup.setAttribute("role", "dialog");
  popup.hidden = true;

  const explanation = document.createElement("p");
  explanation.id = "reference-popover-explanation";
  explanation.className = "reference-popover__explanation";

  const sourceLink = document.createElement("a");
  sourceLink.className = "reference-popover__source";
  sourceLink.target = "_blank";
  sourceLink.rel = "noopener noreferrer";

  popup.setAttribute("aria-describedby", explanation.id);
  popup.append(explanation, sourceLink);
  document.body.append(popup);

  let active = null;
  let closeTimer = 0;
  let keyboardInput = true;
  let suppressFocus = false;
  let pointerOnAnchor = false;
  let pointerOnPopup = false;

  function cancelClose() {
    window.clearTimeout(closeTimer);
    closeTimer = 0;
  }

  function close(restoreFocus = false) {
    cancelClose();
    const previous = active;
    active = null;
    pointerOnAnchor = false;
    pointerOnPopup = false;
    popup.hidden = true;
    explanation.textContent = "";
    sourceLink.removeAttribute("href");

    if (previous) {
      previous.setAttribute("aria-expanded", "false");

      if (restoreFocus && previous.isConnected) {
        suppressFocus = true;
        previous.focus({ preventScroll: true });
        suppressFocus = false;
      }
    }
  }

  function scheduleClose() {
    cancelClose();

    closeTimer = window.setTimeout(() => {
      const focus = document.activeElement;
      const keyboardFocus = keyboardInput &&
        (focus === active || popup.contains(focus));

      if (!pointerOnAnchor && !pointerOnPopup && !keyboardFocus) {
        close();
      }
    }, 280);
  }

  function position() {
    if (!active || popup.hidden) return;

    if (!active.isConnected) {
      close();
      return;
    }

    const viewport = window.visualViewport;
    const leftEdge = viewport ? viewport.offsetLeft : 0;
    const topEdge = viewport ? viewport.offsetTop : 0;
    const width = viewport ? viewport.width : document.documentElement.clientWidth;
    const height = viewport ? viewport.height : document.documentElement.clientHeight;
    const margin = 12;
    const gap = 3;

    const rect = active.getBoundingClientRect();
    const rightEdge = leftEdge + width;
    const bottomEdge = topEdge + height;

    if (rect.bottom <= topEdge || rect.top >= bottomEdge ||
        rect.right <= leftEdge || rect.left >= rightEdge) {
      close();
      return;
    }

    popup.style.maxWidth = Math.max(1, width - margin * 2) + "px";
    popup.style.maxHeight = Math.max(1, height - margin * 2) + "px";

    const naturalHeight = popup.getBoundingClientRect().height;
    const below = bottomEdge - margin - rect.bottom - gap;
    const above = rect.top - topEdge - margin - gap;
    const useBelow = below >= naturalHeight || below >= above;
    const available = useBelow ? below : above;

    let top;

    if (available >= 110) {
      popup.style.maxHeight = available + "px";
      const popupHeight = popup.getBoundingClientRect().height;
      top = useBelow ? rect.bottom + gap : rect.top - popupHeight - gap;
    } else {
      top = topEdge + (height - naturalHeight) / 2;
    }

    const popupRect = popup.getBoundingClientRect();
    const left = Math.max(
      leftEdge + margin,
      Math.min(rect.left, rightEdge - margin - popupRect.width)
    );

    popup.style.left = left + "px";
    popup.style.top = Math.max(
      topEdge + margin,
      Math.min(top, bottomEdge - margin - popupRect.height)
    ) + "px";
  }

  function open(trigger) {
    const data = triggerData.get(trigger);
    if (!data) return;

    cancelClose();

    if (active === trigger && !popup.hidden) {
      position();
      return;
    }

    close();

    const { reference, lang } = data;
    const localized = labels[lang];

    active = trigger;
    trigger.setAttribute("aria-expanded", "true");

    popup.lang = lang;
    popup.setAttribute("aria-label", localized.dialog);
    explanation.textContent = reference.explanations[lang];
    sourceLink.textContent = localized.link + " — " + reference.passage;
    sourceLink.href = reference.url;

    popup.style.left = "0px";
    popup.style.top = "0px";
    popup.hidden = false;
    popup.scrollTop = 0;

    position();
  }

  function textRange(paragraph, start, end) {
    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let offset = 0;
    let foundStart = false;
    let node;

    while ((node = walker.nextNode())) {
      const next = offset + node.length;

      if (!foundStart && start < next) {
        range.setStart(node, start - offset);
        foundStart = true;
      }

      if (foundStart && end <= next) {
        range.setEnd(node, end - offset);
        return range;
      }

      offset = next;
    }

    throw new Error("Invalid documentary reference range");
  }

  function attach(paragraph, reference, lang, start, end) {
    const range = textRange(paragraph, start, end);
    const trigger = document.createElement("span");
    trigger.className = "reference-anchor";
    trigger.tabIndex = 0;
    trigger.setAttribute("role", "button");
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-controls", popup.id);

    trigger.append(range.extractContents());
    range.insertNode(trigger);

    triggerData.set(trigger, { reference, lang });

    trigger.addEventListener("pointerenter", event => {
      if (event.pointerType === "touch") return;
      open(trigger);
      pointerOnAnchor = active === trigger;
    });

    trigger.addEventListener("pointerleave", event => {
      if (event.pointerType === "touch" || active !== trigger) return;
      pointerOnAnchor = false;
      scheduleClose();
    });

    trigger.addEventListener("focus", () => {
      if (suppressFocus) return;

      // Cancel pending smooth scrolling before measuring the focused anchor.
      // Browser history navigation can otherwise leave its geometry offscreen
      // while the browser is already transferring keyboard focus to it.
      window.scrollTo({
        left: window.scrollX,
        top: window.scrollY,
        behavior: "instant"
      });

      trigger.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: "instant"
      });

      open(trigger);
    });

    trigger.addEventListener("click", () => {
      open(trigger);
    });

    trigger.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open(trigger);
        if (active === trigger) sourceLink.focus();
      } else if (event.key === "Tab" && !event.shiftKey && active === trigger) {
        event.preventDefault();
        sourceLink.focus();
      }
    });
  }

  function decorate(container, lang) {
    close();

    for (const paragraph of container.querySelectorAll("p[data-paragraph-id]")) {
      const references = byParagraph.get(paragraph.dataset.paragraphId);
      if (!references) continue;

      const original = paragraph.textContent;
      const intervals = references.map(reference => {
        const phrase = reference.anchors[lang];
        const start = original.indexOf(phrase);

        if (!phrase || start < 0 ||
            original.indexOf(phrase, start + phrase.length) !== -1 ||
            !reference.explanations[lang]) {
          throw new Error("Invalid reference: " + reference.paragraphId + "/" + lang);
        }

        return { reference, start, end: start + phrase.length };
      }).sort((a, b) => b.start - a.start);

      let boundary = original.length;

      for (const interval of intervals) {
        if (interval.end > boundary) {
          throw new Error("Overlapping documentary references");
        }

        attach(paragraph, interval.reference, lang, interval.start, interval.end);
        boundary = interval.start;
      }

      if (paragraph.textContent !== original) {
        throw new Error("Original paragraph text was altered");
      }
    }
  }

  popup.addEventListener("pointerenter", event => {
    if (event.pointerType === "touch") return;
    pointerOnPopup = true;
    cancelClose();
  });

  popup.addEventListener("pointerleave", event => {
    if (event.pointerType === "touch") return;
    pointerOnPopup = false;
    scheduleClose();
  });

  document.addEventListener("pointerdown", event => {
    keyboardInput = false;

    if (active && !popup.contains(event.target) && !active.contains(event.target)) {
      close();
    }
  }, true);

  document.addEventListener("focusin", event => {
    if (active && !active.contains(event.target) && !popup.contains(event.target)) {
      close();
    }
  });

  document.addEventListener("focusout", () => {
    if (active) scheduleClose();
  });

  document.addEventListener("keydown", event => {
    keyboardInput = true;

    if (event.key === "Escape" && active) {
      event.preventDefault();
      event.stopPropagation();
      close(active.contains(document.activeElement) ||
        popup.contains(document.activeElement));
    }
  }, true);

  sourceLink.addEventListener("keydown", event => {
    if (event.key !== "Tab" || !active) return;

    if (event.shiftKey) {
      event.preventDefault();
      active.focus({ preventScroll: true });
      return;
    }

    const focusables = [...document.querySelectorAll(
      "a[href], button, input, select, textarea, [tabindex]"
    )].filter(element =>
      element.tabIndex >= 0 &&
      !element.disabled &&
      !popup.contains(element) &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== "hidden"
    );

    const next = focusables[focusables.indexOf(active) + 1];

    if (next) {
      event.preventDefault();
      close();
      next.focus();
    } else {
      close(true);
    }
  });

  window.addEventListener("scroll", position, { passive: true });
  window.addEventListener("resize", position);
  window.visualViewport?.addEventListener("resize", position);
  window.visualViewport?.addEventListener("scroll", position);

  window.mequbalReferenceUI = { decorate, close };
})();

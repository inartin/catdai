const storageKey = "catdai-appearance";
const attribute = "data-theme";

// React can clear attributes on the document element when it recovers from hydration.
export const appearanceBootstrap = `(() => {
  const key = ${JSON.stringify(storageKey)};
  const attribute = ${JSON.stringify(attribute)};
  const root = document.documentElement;
  const apply = (value) => {
    if (value === "dark") root.setAttribute(attribute, "dark");
    else root.removeAttribute(attribute);
  };
  try {
    const storage = localStorage;
    apply(storage.getItem(key));
    new MutationObserver(() => {
      if (!root.hasAttribute(attribute)) {
        try { apply(storage.getItem(key)); } catch {}
      }
    }).observe(root, { attributeFilter: [attribute] });
    window.addEventListener("storage", (event) => {
      if (event.storageArea === storage && (event.key === key || event.key === null)) apply(event.newValue);
    });
  } catch {}
})();`;

export function getAppearance() {
  return document.documentElement.getAttribute(attribute) === "dark" ? "dark" : "light";
}

export function subscribeToAppearance(onChange) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: [attribute] });
  return () => observer.disconnect();
}

export function setAppearance(value) {
  const appearance = value === "dark" ? "dark" : "light";
  if (appearance === "dark") document.documentElement.setAttribute(attribute, "dark");
  else document.documentElement.removeAttribute(attribute);

  try { localStorage.setItem(storageKey, appearance); } catch {}
}

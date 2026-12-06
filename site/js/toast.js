// Short confirmations in the corner of the page. Text only, announced politely to
// screen readers, gone after a few seconds.

/**
 * Show a toast.
 *
 * :param text: What happened, in the words the button used.
 * :param tone: "ok" or "warn".
 */
export function toast(text, tone = "ok") {
  const root = typeof document === "undefined" ? null : document.querySelector("#toasts");
  if (!root) {
    return;
  }
  const item = document.createElement("p");
  item.className = `toast toast-${tone}`;
  item.textContent = text;
  root.append(item);
  setTimeout(() => {
    item.classList.add("toast-out");
    setTimeout(() => item.remove(), 260);
  }, tone === "warn" ? 7000 : 3200);
}

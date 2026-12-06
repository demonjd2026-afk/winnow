// Runs before first paint (a plain script in the head, allowed by script-src 'self').
// Applies the theme the visitor chose last time; with no choice, the system setting
// decides through CSS light-dark().
(function () {
  try {
    var saved = localStorage.getItem("mistralbay.theme");
    if (saved === "light" || saved === "dark") {
      document.documentElement.dataset.theme = saved;
    }
  } catch (error) {
    // Storage can be unavailable. The system theme is used.
  }
}());

/*
 * Runs synchronously in <head> before the first paint so the correct Material 3
 * colour scheme is applied without a flash. Everything here is local; no
 * network access and no third-party code.
 */
(function () {
  var root = document.documentElement;
  var mode = null;
  try {
    mode = window.localStorage.getItem("nss:theme");
  } catch (_error) {
    /* Storage can be unavailable in private modes; fall back to the OS. */
  }

  if (mode !== "light" && mode !== "dark") {
    mode = window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  root.setAttribute("data-theme", mode);
  root.style.colorScheme = mode;
})();

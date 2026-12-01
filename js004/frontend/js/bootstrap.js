const mode = new URLSearchParams(window.location.search).get("mode");

if (mode === "local") {
  import("./app.local.js");
} else {
  import("./app.js");
}

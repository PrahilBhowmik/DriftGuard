const { defineConfig } = require("@playwright/test");
module.exports = defineConfig({
  testDir: "./tests",
  workers: 2,
  use: {
    baseURL: "http://127.0.0.1:8731",
    channel: process.env.DG_BROWSER_CHANNEL || undefined,
    screenshot: "only-on-failure",
  },
  webServer: {
    command:
      (process.platform === "win32" ? "python" : "python3") +
      " -m http.server 8731 --bind 127.0.0.1 --directory public",
    url: "http://127.0.0.1:8731",
    reuseExistingServer: false,
  },
});

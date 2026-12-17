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
    command: "sirv public --host 127.0.0.1 --port 8731 --dev",
    url: "http://127.0.0.1:8731",
    reuseExistingServer: false,
  },
});

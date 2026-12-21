// Loaded only by the local end-to-end harness. Telegram requests stay on loopback.
const originalFetch = globalThis.fetch;
const port = process.env.TELEGRAM_E2E_MOCK_PORT;
if (!/^\d+$/.test(port ?? "")) throw new Error("Missing local Telegram mock port");
globalThis.fetch = (input, options) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.origin === "https://api.telegram.org") {
    const method = url.pathname.split("/").at(-1);
    return originalFetch("http://127.0.0.1:" + port + "/" + method, options);
  }
  if (!["127.0.0.1", "localhost"].includes(url.hostname)) {
    return Promise.reject(new Error("External fetch disabled during local E2E test"));
  }
  return originalFetch(input, options);
};

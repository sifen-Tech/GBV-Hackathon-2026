import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const demoConfigSource = readFileSync(
  new URL("../src/config/demoAccounts.ts", import.meta.url),
  "utf8",
);
const demoPanelSource = readFileSync(
  new URL("../src/components/auth/DemoLoginPanel.tsx", import.meta.url),
  "utf8",
);
const loginPageSource = readFileSync(
  new URL("../src/pages/LoginPage.tsx", import.meta.url),
  "utf8",
);
const apiConfigSource = readFileSync(
  new URL("../src/api/apiConfig.ts", import.meta.url),
  "utf8",
);

const locales = ["en", "am", "om", "ti"].map((lang) => ({
  lang,
  data: JSON.parse(
    readFileSync(new URL(`../src/i18n/${lang}.json`, import.meta.url), "utf8"),
  ),
}));

test("demoAccounts config defines all four evaluation accounts and env toggle", () => {
  assert.match(demoConfigSource, /VITE_SHOW_DEMO_LOGIN === "true"/);
  assert.match(demoConfigSource, /ADMIN-001/);
  assert.match(demoConfigSource, /ADV-4e5f1637-b505/);
  assert.match(demoConfigSource, /REV-2026-2G8CE7/);
  assert.match(demoConfigSource, /SF-2026-87V6BG/);
});

test("LoginPage integrates DemoLoginPanel without auto-login and pings /health", () => {
  assert.match(loginPageSource, /SHOW_DEMO_LOGIN &&/);
  assert.match(loginPageSource, /<DemoLoginPanel/);
  assert.match(loginPageSource, /\$\{API_BASE_URL\}\/health/);
  assert.match(loginPageSource, /demoLogin\.server\.waking/);
  assert.match(loginPageSource, /demoLogin\.server\.retry/);
  assert.doesNotMatch(demoPanelSource, /loginUnified/);
});

test("API config uses VITE_API_URL and has no localhost or legacy Render fallback", () => {
  assert.match(apiConfigSource, /import\.meta\.env\.VITE_API_URL/);
  assert.doesNotMatch(apiConfigSource, /localhost:5000/);
  assert.doesNotMatch(apiConfigSource, /backend-tncs\.onrender\.com/);
});

test("all locales include demoLogin and server wakeup translations", () => {
  for (const { lang, data } of locales) {
    assert.ok(data.demoLogin, `Missing demoLogin in ${lang}.json`);
    assert.ok(data.demoLogin.title, `Missing demoLogin.title in ${lang}.json`);
    assert.ok(data.demoLogin.notice, `Missing demoLogin.notice in ${lang}.json`);
    assert.ok(
      data.demoLogin.roles?.admin &&
        data.demoLogin.roles?.advisor &&
        data.demoLogin.roles?.reviewer &&
        data.demoLogin.roles?.survivor,
      `Missing demoLogin.roles in ${lang}.json`,
    );
    assert.ok(
      data.demoLogin.server?.waking && data.demoLogin.server?.retry,
      `Missing demoLogin.server in ${lang}.json`,
    );
  }
});

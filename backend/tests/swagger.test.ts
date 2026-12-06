import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import app from "../src/app";

let server: http.Server;
let baseUrl = "";

test.before(async () => {
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

test("GET /api-docs.json returns valid OpenAPI 3 spec with core paths", async () => {
  const res = await fetch(`${baseUrl}/api-docs.json`);
  assert.equal(res.status, 200);
  const spec = (await res.json()) as {
    openapi?: string;
    components?: { securitySchemes?: Record<string, unknown> };
    paths?: Record<string, unknown>;
  };
  assert.equal(spec.openapi, "3.0.3");
  assert.ok(spec.components?.securitySchemes?.bearerAuth);
  assert.ok(spec.paths?.["/health"]);
  assert.ok(spec.paths?.["/api/auth/login"]);
  assert.ok(spec.paths?.["/api/admin/dashboard"]);
  assert.ok(spec.paths?.["/api/advisor-portal/profile"]);
  assert.ok(spec.paths?.["/api/reviewer/dashboard"]);
  assert.ok(spec.paths?.["/api/reports/my"]);
});

test("GET /api-docs and GET /api-docs/ serve Swagger UI HTML", async () => {
  for (const path of ["/api-docs", "/api-docs/"]) {
    const res = await fetch(`${baseUrl}${path}`);
    assert.equal(res.status, 200);
    const contentType = res.headers.get("content-type") ?? "";
    assert.match(contentType, /text\/html/i);
    const html = await res.text();
    assert.match(html, /SafeLink API Docs/);
    assert.match(html, /swagger-ui/i);
  }
});

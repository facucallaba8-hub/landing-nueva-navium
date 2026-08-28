import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const whatsapp = "https://wa.me/5492215592002";
const email = "mailto:info@naviumcomex.com";

test("production output contains the approved landing content", async () => {
  const html = await readFile(new URL("../dist/client/index.html", import.meta.url), "utf8");

  assert.match(html, /Clientes Satisfechos y Operaciones Exitosas/);
  assert.match(html, /Decosur/);
  assert.match(html, /Club Everton de La Plata/);
  assert.match(html, /Radha Colors/);
  assert.ok(html.includes(whatsapp));
  assert.ok(html.includes(email));
  assert.doesNotMatch(html, /549221(?:5664698|5869666)/);
});

test("production output contains the worker and social card", async () => {
  await access(new URL("../dist/server/index.js", import.meta.url));
  await access(new URL("../dist/client/assets/brand/og-navium.png", import.meta.url));
});

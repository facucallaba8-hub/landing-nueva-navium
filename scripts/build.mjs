import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const client = resolve(root, "dist", "client");
const server = resolve(root, "dist", "server");

await rm(resolve(root, "dist"), { recursive: true, force: true });
await mkdir(client, { recursive: true });
await mkdir(server, { recursive: true });

for (const file of ["index.html", "calculadora.html"]) {
  await cp(resolve(root, file), resolve(client, file));
}

for (const directory of ["assets", "css", "js"]) {
  await cp(resolve(root, directory), resolve(client, directory), { recursive: true });
}

const worker = `const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
    const assetRequest = new Request(new URL(pathname, request.url), request);
    return env.ASSETS.fetch(assetRequest);
  },
};

export default worker;
`;

await writeFile(resolve(server, "index.js"), worker);

const html = await readFile(resolve(client, "index.html"), "utf8");
if (!html.includes("Clientes Satisfechos y Operaciones Exitosas")) {
  throw new Error("The required client success section is missing from the build.");
}

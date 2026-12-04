import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = dirname(fileURLToPath(import.meta.url));
const dataPath = resolve(root, "data/participantes.json");
const allowedOrigin = "https://pr-daniel.github.io";
const port = Number(process.env.PORT || 8787);
let writes = Promise.resolve();

function reply(response, status, value, origin) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": origin === allowedOrigin ? origin : "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(value));
}

function git(args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  if (result.status !== 0) throw new Error(result.stderr || `git ${args[0]} failed`);
}

const server = createServer(async (request, response) => {
  const origin = request.headers.origin || "";
  if (request.method === "OPTIONS") return reply(response, 204, {}, origin);
  if (request.url !== "/rsvp" || request.method !== "POST" || origin !== allowedOrigin) {
    return reply(response, 403, { ok: false }, origin);
  }

  try {
    let body = "";
    for await (const chunk of request) {
      body += chunk;
      if (body.length > 12000) return reply(response, 413, { ok: false }, origin);
    }
    const entry = JSON.parse(body);
    if (!["confirmacion", "deseo"].includes(entry.tipo) || typeof entry.nombre !== "string" || !entry.nombre.trim()) {
      return reply(response, 400, { ok: false }, origin);
    }
    const clean = entry.tipo === "confirmacion"
      ? { fecha: new Date().toISOString(), invitado: String(entry.invitado || "").slice(0, 120), pases: String(entry.pases || "").slice(0, 3), nombre: entry.nombre.trim().slice(0, 80), asiste: entry.asiste === true, personas: entry.asiste === true ? Math.max(1, Math.min(20, Number(entry.personas) || 1)) : 0, telefono: String(entry.telefono || "").trim().slice(0, 20), mensaje: String(entry.mensaje || "").trim().slice(0, 300) }
      : { fecha: new Date().toISOString(), nombre: entry.nombre.trim().slice(0, 60), mensaje: String(entry.mensaje || "").trim().slice(0, 500) };

    writes = writes.then(async () => {
      const data = JSON.parse(await readFile(dataPath, "utf8"));
      const key = entry.tipo === "confirmacion" ? "confirmaciones" : "deseos";
      data[key].push(clean);
      data.actualizado = clean.fecha;
      await writeFile(dataPath, JSON.stringify(data, null, 2) + "\n", "utf8");
      git(["add", "data/participantes.json"]);
      git(["commit", "-m", `Registrar ${entry.tipo}`]);
      git(["push", "origin", "main"]);
    });
    await writes;
    reply(response, 200, { ok: true }, origin);
  } catch (error) {
    console.error(error.message);
    reply(response, 502, { ok: false, error: "save" }, origin);
  }
});

server.listen(port, "127.0.0.1", () => console.log(`RSVP server listening on 127.0.0.1:${port}`));

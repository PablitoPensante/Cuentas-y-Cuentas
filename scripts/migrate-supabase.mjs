import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// --solo-db applies pending migrations only, without touching Auth config,
// passkeys or Edge Functions.
const onlyDatabase = process.argv.includes("--solo-db");

const envPath = [".env.local", ".env"]
  .map((name) => new URL(`../${name}`, import.meta.url))
  .find((url) => fs.existsSync(url));
if (!envPath)
  throw new Error("No existe .env.local ni .env con VITE_SUPABASE_URL.");

const env = Object.fromEntries(
  fs.readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const index = line.indexOf("=");
      return [
        line.slice(0, index).trim(),
        line.slice(index + 1).trim().replace(/^['"]|['"]$/g, ""),
      ];
    }),
);

const projectUrl = env.VITE_SUPABASE_URL;
if (!projectUrl) throw new Error("Falta VITE_SUPABASE_URL en el archivo .env.");
const projectRef = new URL(projectUrl).hostname.split(".")[0];
if (!/^[a-z]{20}$/.test(projectRef))
  throw new Error("No se pudo obtener un project ref válido de Supabase.");

const projectDir = fileURLToPath(new URL("..", import.meta.url));
function run(args, failureMessage) {
  const executable = process.platform === "win32" ? process.env.ComSpec || "cmd.exe" : "npx";
  const executableArgs = process.platform === "win32"
    ? ["/d", "/s", "/c", "npx", "supabase", ...args]
    : ["supabase", ...args];
  const result = spawnSync(executable, executableArgs, {
    cwd: projectDir,
    stdio: "inherit",
    shell: false,
    env: { ...process.env, SUPABASE_YES: "true" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(failureMessage);
}

function configurePasskeys() {
  if (process.platform !== "win32") {
    console.log("Configuración de passkeys omitida fuera de Windows.");
    return;
  }
  const result = spawnSync("pwsh", [
    "-NoProfile",
    "-ExecutionPolicy", "Bypass",
    "-File", "scripts/configure-passkeys.ps1",
  ], {
    cwd: projectDir,
    stdio: "inherit",
    shell: false,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error("No se pudo activar el acceso con passkeys.");
}

console.log(`Enlazando proyecto Supabase ${projectRef}...`);
run(
  ["link", "--project-ref", projectRef, "--yes", "--agent", "no", "--output-format", "text"],
  "No se pudo enlazar el proyecto. Ejecuta primero: npx supabase login",
);

if (!onlyDatabase) {
  console.log("Sincronizando configuración de Auth y seguridad...");
  run(
    ["config", "push", "--yes", "--agent", "no", "--output-format", "text"],
    "Supabase no pudo aplicar la configuración de Auth.",
  );
  configurePasskeys();
}

console.log("Aplicando todas las migraciones pendientes...");
run(
  ["db", "push", "--remote", "--include-all", "--yes", "--agent", "no", "--output-format", "text"],
  "Supabase no pudo aplicar las migraciones.",
);

if (!onlyDatabase) {
  console.log("Desplegando funciones seguras del propietario...");
  run(
    ["functions", "deploy", "--use-api", "--yes", "--agent", "no", "--output-format", "text"],
    "Supabase no pudo desplegar las Edge Functions.",
  );
}

console.log("Verificando el historial remoto...");
run(
  ["migration", "list", "--remote", "--agent", "no", "--output-format", "text"],
  "No se pudo verificar el historial de migraciones.",
);

console.log("Migraciones de Supabase aplicadas correctamente.");

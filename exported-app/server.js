const http = require("http");
const fs = require("fs/promises");
const path = require("path");
const os = require("os");

const PORT = Number(process.env.PORT || 4173);
const ROOT = __dirname;
const DATA_FILE = path.join(ROOT, "color-stock-data.json");
const RESET_FILE = path.join(ROOT, "color-stock-reset.json");
const WORKER_PASSWORD = process.env.WORKER_PASSWORD || "change-this-password";
const AUTH_TOKEN = process.env.AUTH_TOKEN || `print-color-stock-${WORKER_PASSWORD}`;
const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const SUPABASE_TABLE = process.env.SUPABASE_TABLE || "color_stock";
const STATIC_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

async function writeJson(file, data) {
  await fs.writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function usingSupabase() {
  return Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
}

async function supabaseRequest(pathname, options = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${pathname}`, {
    ...options,
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(options.headers || {}),
    },
  });
  if (!response.ok) throw new Error(`Supabase error ${response.status}`);
  if (response.status === 204) return null;
  return response.json();
}

async function getColors() {
  if (!usingSupabase()) return readJson(DATA_FILE, []);
  const rows = await supabaseRequest(`${SUPABASE_TABLE}?select=*&order=updated_at.desc`);
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    base: row.base || row.code,
    fitters: Array.isArray(row.fitters) ? row.fitters : [],
    location: row.location,
    quantity: Number(row.quantity || 0),
    batch: row.batch || "",
    notes: row.notes || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

async function setColors(colors) {
  if (!usingSupabase()) {
    await writeJson(DATA_FILE, colors);
    return colors;
  }

  await supabaseRequest(`${SUPABASE_TABLE}?id=not.is.null`, { method: "DELETE" });
  if (colors.length) {
    await supabaseRequest(SUPABASE_TABLE, {
      method: "POST",
      body: JSON.stringify(colors.map((item) => ({
        id: item.id,
        code: item.code,
        base: item.base || item.code,
        fitters: item.fitters || [],
        location: item.location,
        quantity: Number(item.quantity || 0),
        batch: item.batch || "",
        notes: item.notes || "",
        created_at: item.createdAt || new Date().toISOString(),
        updated_at: item.updatedAt || new Date().toISOString(),
      }))),
    });
  }
  return getColors();
}

async function runSundayResetIfNeeded() {
  const now = new Date();
  const reset = await readJson(RESET_FILE, {});
  if (now.getDay() === 0 && reset.lastReset !== todayKey()) {
    await setColors([]);
    await writeJson(RESET_FILE, { lastReset: todayKey() });
  }
}

async function readBody(request) {
  let body = "";
  for await (const chunk of request) body += chunk;
  return body ? JSON.parse(body) : {};
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

function sendText(response, status, text) {
  response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(text);
}

function isAuthorized(request) {
  const header = request.headers.authorization || "";
  return header === `Bearer ${AUTH_TOKEN}`;
}

async function handleApi(request, response) {
  if (request.method === "POST" && request.url === "/api/login") {
    const body = await readBody(request);
    if (body.password === WORKER_PASSWORD) {
      sendJson(response, 200, { token: AUTH_TOKEN });
      return;
    }
    sendJson(response, 401, { error: "Unauthorized" });
    return;
  }

  if (!isAuthorized(request)) {
    sendJson(response, 401, { error: "Unauthorized" });
    return;
  }

  await runSundayResetIfNeeded();

  if (request.method === "GET" && request.url === "/api/colors") {
    sendJson(response, 200, { colors: await getColors(), storage: usingSupabase() ? "supabase" : "file" });
    return;
  }

  if (request.method === "PUT" && request.url === "/api/colors") {
    const body = await readBody(request);
    const colors = Array.isArray(body.colors) ? body.colors : [];
    sendJson(response, 200, { colors: await setColors(colors), storage: usingSupabase() ? "supabase" : "file" });
    return;
  }

  if (request.method === "POST" && request.url === "/api/reset") {
    await setColors([]);
    await writeJson(RESET_FILE, { lastReset: todayKey() });
    sendJson(response, 200, { colors: [] });
    return;
  }

  sendJson(response, 404, { error: "Not found" });
}

async function handleStatic(request, response) {
  const requestUrl = new URL(request.url, `http://${request.headers.host}`);
  const pathname = requestUrl.pathname === "/" ? "/index.html" : requestUrl.pathname;
  const filePath = path.normalize(path.join(ROOT, pathname));

  if (!filePath.startsWith(ROOT)) {
    sendText(response, 403, "Forbidden");
    return;
  }

  try {
    const content = await fs.readFile(filePath);
    response.writeHead(200, {
      "Content-Type": STATIC_TYPES[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    response.end(content);
  } catch {
    sendText(response, 404, "Not found");
  }
}

const server = http.createServer((request, response) => {
  if (request.url.startsWith("/api/")) {
    handleApi(request, response).catch((error) => sendJson(response, 500, { error: error.message }));
    return;
  }
  handleStatic(request, response).catch((error) => sendText(response, 500, error.message));
});

server.listen(PORT, "::", () => {
  console.log(`Print Color Stock server running on http://localhost:${PORT}`);
  console.log(usingSupabase() ? "Storage: Supabase" : "Storage: local JSON fallback");
  if (WORKER_PASSWORD === "change-this-password") {
    console.log("Warning: set WORKER_PASSWORD before hosting online.");
  }
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal) {
        console.log(`Network access: http://${address.address}:${PORT}`);
      }
    }
  }
});

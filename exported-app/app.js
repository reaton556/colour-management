const STORAGE_KEY = "print-color-stock-v1";
const RESET_KEY = "print-color-stock-last-sunday-reset";
const LOCATIONS = ["Colour Kitchen", "RSP 1", "RSP 2", "RSP 3", "RSP 4", "RSP 5"];

const state = {
  colors: [],
  search: "",
  location: "all",
  sort: "updatedDesc",
  storageMode: "local",
  authToken: sessionStorage.getItem("print-color-stock-token") || "",
  requiresLogin: location.protocol !== "file:",
};

const els = {
  loginScreen: document.querySelector("#loginScreen"),
  loginForm: document.querySelector("#loginForm"),
  password: document.querySelector("#passwordInput"),
  loginMessage: document.querySelector("#loginMessage"),
  form: document.querySelector("#colorForm"),
  location: document.querySelector("#locationInput"),
  codes: document.querySelector("#codesInput"),
  quantity: document.querySelector("#quantityInput"),
  batch: document.querySelector("#batchInput"),
  notes: document.querySelector("#notesInput"),
  resetFormBtn: document.querySelector("#resetFormBtn"),
  sampleBtn: document.querySelector("#sampleBtn"),
  focusSaveBtn: document.querySelector("#focusSaveBtn"),
  clearBtn: document.querySelector("#clearBtn"),
  sundayResetBtn: document.querySelector("#sundayResetBtn"),
  exportJsonBtn: document.querySelector("#exportJsonBtn"),
  exportCsvBtn: document.querySelector("#exportCsvBtn"),
  importJsonInput: document.querySelector("#importJsonInput"),
  search: document.querySelector("#searchInput"),
  locationFilter: document.querySelector("#locationFilter"),
  sort: document.querySelector("#sortSelect"),
  rows: document.querySelector("#colorsBody"),
  rowTemplate: document.querySelector("#rowTemplate"),
  emptyState: document.querySelector("#emptyState"),
  totalColors: document.querySelector("#totalColors"),
  locationCount: document.querySelector("#locationCount"),
  storageSize: document.querySelector("#storageSize"),
  resultCount: document.querySelector("#resultCount"),
  storageNote: document.querySelector("#storageNote"),
  availabilityCard: document.querySelector("#availabilityCard"),
  availabilityTitle: document.querySelector("#availabilityTitle"),
  availabilityDetail: document.querySelector("#availabilityDetail"),
  toast: document.querySelector("#toast"),
};

function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function autoSundayReset() {
  const now = new Date();
  const lastReset = localStorage.getItem(RESET_KEY);
  if (now.getDay() === 0 && lastReset !== todayKey()) {
    state.colors = [];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.colors));
    localStorage.setItem(RESET_KEY, todayKey());
    showToast("Weekly Sunday reset completed");
  }
}

async function loadColors() {
  if (location.protocol !== "file:") {
    try {
      const response = await apiFetch("/api/colors", { cache: "no-store" });
      if (response.status === 401) {
        showLogin("Enter the worker password to continue.");
        return;
      }
      if (!response.ok) throw new Error("Shared storage is not available.");
      const data = await response.json();
      state.colors = Array.isArray(data.colors) ? data.colors : [];
      state.storageMode = "shared";
      showApp();
      return;
    } catch {
      state.storageMode = "local";
    }
  }

  try {
    state.colors = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch {
    state.colors = [];
  }
  autoSundayReset();
  showApp();
}

async function saveColors() {
  if (state.storageMode === "shared") {
    try {
      const response = await apiFetch("/api/colors", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ colors: state.colors }),
      });
      if (response.status === 401) {
        logout("Session expired. Enter the worker password again.");
        return;
      }
      if (!response.ok) throw new Error("Unable to save shared stock.");
      const data = await response.json();
      state.colors = Array.isArray(data.colors) ? data.colors : state.colors;
    } catch {
      showToast("Shared save failed. Check the server.");
    }
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.colors));
  }
  render();
}

async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (state.authToken) headers.set("Authorization", `Bearer ${state.authToken}`);
  return fetch(url, { ...options, headers });
}

function showLogin(message) {
  state.requiresLogin = true;
  document.body.classList.add("locked");
  els.loginScreen.hidden = false;
  els.loginMessage.textContent = message;
  els.password.focus();
}

function showApp() {
  document.body.classList.remove("locked");
  els.loginScreen.hidden = true;
}

function logout(message) {
  state.authToken = "";
  sessionStorage.removeItem("print-color-stock-token");
  showLogin(message);
}

async function login(password) {
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!response.ok) {
      showLogin("Wrong password. Try again.");
      return;
    }
    const data = await response.json();
    state.authToken = data.token || "";
    sessionStorage.setItem("print-color-stock-token", state.authToken);
    els.password.value = "";
    await loadColors();
    render();
  } catch {
    showLogin("Login failed. Check the hosted server.");
  }
}

function normalizeCode(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "")
    .replaceAll("-", ":")
    .replaceAll("/", ":")
    .toUpperCase();
}

function parseDesignSearch(value) {
  const code = normalizeCode(value);
  const parts = code.split(":").filter(Boolean);
  if (!parts.length || !parts.every(isValidColorPart)) return null;
  return { code: parts.join(":"), parts };
}

function parseCodes(value) {
  const rawParts = value.split(/[\n,]+/).map((part) => normalizeCode(part)).filter(Boolean);
  const invalid = rawParts.filter((part) => part.includes(":") || !isValidColorPart(part));
  return {
    colors: rawParts.filter((part) => isValidColorPart(part) && !part.includes(":")),
    invalid,
  };
}

function isValidColorPart(value) {
  return /^[A-Z0-9]+$/.test(value);
}

function itemContainsColor(item, color) {
  return item.code === color || item.base === color || item.fitters.includes(color);
}

function matchingItemsForColor(color) {
  return state.colors.filter((item) => {
    const locationMatch = state.location === "all" || item.location === state.location;
    return locationMatch && itemContainsColor(item, color);
  });
}

function formatDateTime(value) {
  if (!value) return "Unknown";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("visible");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => els.toast.classList.remove("visible"), 2200);
}

function getFilteredColors() {
  const search = parseDesignSearch(state.search);
  const terms = search ? search.parts : [];
  const filtered = state.colors.filter((item) => {
    const locationMatch = state.location === "all" || item.location === state.location;
    const searchMatch = !terms.length || terms.some((term) => itemContainsColor(item, term));
    return locationMatch && searchMatch;
  });

  return filtered.sort((a, b) => {
    if (state.sort === "codeAsc") return a.code.localeCompare(b.code);
    if (state.sort === "baseAsc") return a.base.localeCompare(b.base);
    if (state.sort === "locationAsc") return a.location.localeCompare(b.location);
    return new Date(b.updatedAt) - new Date(a.updatedAt);
  });
}

function exactMatches() {
  const parsed = parseDesignSearch(state.search);
  if (!parsed) return [];
  return parsed.parts.map((part) => ({
    color: part,
    matches: matchingItemsForColor(part),
  }));
}

function renderAvailability() {
  const parsed = parseDesignSearch(state.search);
  els.availabilityCard.classList.remove("available", "missing");

  if (!state.search.trim()) {
    els.availabilityTitle.textContent = "Enter a color or design to check stock";
    els.availabilityDetail.textContent = "Search one color like 780 or a complete design like 780:40:21:43.";
    return;
  }

  if (!parsed) {
    els.availabilityCard.classList.add("missing");
    els.availabilityTitle.textContent = "Color search is not valid";
    els.availabilityDetail.textContent = "Search one color like 780 or a design order like 780:40:21:43.";
    return;
  }

  const checked = exactMatches();
  const missing = checked.filter((item) => item.matches.length === 0).map((item) => item.color);
  if (!missing.length) {
    els.availabilityCard.classList.add("available");
    els.availabilityTitle.textContent = parsed.parts.length === 1 ? `${parsed.code} found in stock` : `Order design ${parsed.code} is complete`;
    els.availabilityDetail.textContent = checked.map((item) => {
      const totalQty = item.matches.reduce((sum, match) => sum + Number(match.quantity || 0), 0);
      const locations = [...new Set(item.matches.map((match) => match.location))].join(", ");
      return `${item.color}: qty ${totalQty} at ${locations}`;
    }).join(" | ");
  } else {
    els.availabilityCard.classList.add("missing");
    els.availabilityTitle.textContent = parsed.parts.length === 1 ? `${parsed.code} was not found` : `Order design ${parsed.code} is incomplete`;
    els.availabilityDetail.textContent = `Missing color${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}`;
  }
}

function renderStats(records) {
  const serialized = state.storageMode === "shared" ? JSON.stringify(state.colors) : localStorage.getItem(STORAGE_KEY) || "[]";
  const sizeKb = Math.max(1, Math.ceil(new Blob([serialized]).size / 1024));
  els.totalColors.textContent = state.colors.length;
  els.locationCount.textContent = new Set(state.colors.map((item) => item.location)).size;
  els.storageSize.textContent = `${sizeKb} KB`;
  els.resultCount.textContent = `${records.length} shown`;
  els.storageNote.textContent = state.storageMode === "shared"
    ? "Online shared mode is active. Approved workers see the same color stock."
    : "Saved offline in this browser. Stock clears automatically the first time this app opens on Sunday.";
}

function renderRows(records) {
  els.rows.innerHTML = "";
  els.emptyState.classList.toggle("visible", records.length === 0);

  records.forEach((item) => {
    const row = els.rowTemplate.content.firstElementChild.cloneNode(true);
    const cells = row.querySelectorAll("td");
    cells[0].innerHTML = `<div class="record-name">${escapeHtml(item.code)}</div>${item.batch ? `<div class="muted-line">${escapeHtml(item.batch)}</div>` : ""}`;
    cells[1].innerHTML = `<span class="base-chip">Stock</span>`;
    cells[2].textContent = "Single color";
    cells[3].textContent = item.location;
    cells[4].textContent = item.quantity;
    cells[5].innerHTML = `${formatDateTime(item.updatedAt)}${item.notes ? `<div class="muted-line">${escapeHtml(item.notes)}</div>` : ""}`;
    cells[6].append(actionButton("Use", "Use", () => useColor(item.id)));
    cells[6].append(actionButton("Delete", "Delete", () => deleteColor(item.id)));
    els.rows.append(row);
  });
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

function actionButton(label, text, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = label === "Use" ? "small-action" : "small-action danger-action";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.textContent = text;
  button.addEventListener("click", handler);
  return button;
}

async function useColor(id) {
  const item = state.colors.find((color) => color.id === id);
  if (!item) return;
  const nextQty = Number(item.quantity) - 1;
  if (nextQty <= 0) {
    state.colors = state.colors.filter((color) => color.id !== id);
    showToast(`${item.code} removed after usage`);
  } else {
    item.quantity = nextQty;
    item.updatedAt = new Date().toISOString();
    showToast(`${item.code} quantity reduced`);
  }
  await saveColors();
}

async function deleteColor(id) {
  const item = state.colors.find((color) => color.id === id);
  if (!item || !confirm(`Delete ${item.code} from ${item.location}?`)) return;
  state.colors = state.colors.filter((color) => color.id !== id);
  await saveColors();
  showToast("Color deleted");
}

function resetForm() {
  els.form.reset();
  els.quantity.value = 1;
  els.location.value = "Colour Kitchen";
}

async function addColorsFromForm() {
  const parsedCodes = parseCodes(els.codes.value);
  if (parsedCodes.invalid.length) {
    alert("Do not add design formats with colons. Add stock colors separated with commas, for example 780,40,21,43.");
    return;
  }
  if (!parsedCodes.colors.length) {
    alert("Enter stock colors separated with commas, for example 780,40,21,43.");
    return;
  }

  const now = new Date().toISOString();
  const quantity = Math.max(1, Number(els.quantity.value || 1));
  const location = els.location.value;
  let added = 0;
  let updated = 0;

  parsedCodes.colors.forEach((color) => {
    const existing = state.colors.find((item) => item.code === color && item.location === location);
    if (existing) {
      existing.quantity = Number(existing.quantity || 0) + quantity;
      existing.batch = els.batch.value.trim();
      existing.notes = els.notes.value.trim();
      existing.updatedAt = now;
      updated += 1;
      return;
    }

    state.colors.unshift({
      id: uid(),
      code: color,
      base: color,
      fitters: [],
      location,
      quantity,
      batch: els.batch.value.trim(),
      notes: els.notes.value.trim(),
      createdAt: now,
      updatedAt: now,
    });
    added += 1;
  });

  await saveColors();
  resetForm();
  showToast(`${added} added, ${updated} updated`);
}

function downloadFile(filename, type, content) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function toCsv(records) {
  const headers = ["Color", "Location", "Quantity", "Batch", "Notes", "Created", "Updated"];
  const rows = records.map((item) => [item.code, item.location, item.quantity, item.batch, item.notes, item.createdAt, item.updatedAt]);
  return [headers, ...rows].map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
}

function importColors(file) {
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const incoming = JSON.parse(reader.result);
      if (!Array.isArray(incoming)) throw new Error("Import file must contain an array of color stock records.");
      const now = new Date().toISOString();
      const usedIds = new Set(state.colors.map((item) => item.id));
      const normalized = incoming.map((item) => {
        const parsed = parseDesignSearch(item.code);
        if (!parsed) return null;
        const location = LOCATIONS.includes(item.location) ? item.location : "Colour Kitchen";
        const color = parsed.parts[0];
        return {
          id: uniqueImportedId(item.id, usedIds),
          code: color,
          base: color,
          fitters: [],
          location,
          quantity: Math.max(1, Number(item.quantity || 1)),
          batch: String(item.batch || ""),
          notes: String(item.notes || ""),
          createdAt: item.createdAt || now,
          updatedAt: now,
        };
      }).filter(Boolean);
      state.colors = [...normalized, ...state.colors];
      await saveColors();
      showToast(`${normalized.length} colors imported`);
    } catch (error) {
      alert(error.message);
    } finally {
      els.importJsonInput.value = "";
    }
  };
  reader.readAsText(file);
}

function uniqueImportedId(id, usedIds) {
  const incomingId = String(id || "");
  const nextId = incomingId && !usedIds.has(incomingId) ? incomingId : uid();
  usedIds.add(nextId);
  return nextId;
}

async function seedColors() {
  if (state.colors.length && !confirm("Add sample colors to the existing stock?")) return;
  const now = new Date().toISOString();
  state.colors = [
    {
      id: uid(),
      code: "780",
      base: "780",
      fitters: [],
      location: "Colour Kitchen",
      quantity: 3,
      batch: "Next week design",
      notes: "Available for design orders.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: uid(),
      code: "40",
      base: "40",
      fitters: [],
      location: "RSP 1",
      quantity: 2,
      batch: "Leftover",
      notes: "",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: uid(),
      code: "21",
      base: "21",
      fitters: [],
      location: "RSP 3",
      quantity: 1,
      batch: "Trial print",
      notes: "",
      createdAt: now,
      updatedAt: now,
    },
    ...state.colors,
  ];
  await saveColors();
  showToast("Sample colors loaded");
}

async function clearAll(message = "Clear all saved color stock from this browser?") {
  if (!state.colors.length || !confirm(message)) return;
  state.colors = [];
  await saveColors();
  showToast("Color stock cleared");
}

function render() {
  const records = getFilteredColors();
  renderAvailability();
  renderStats(records);
  renderRows(records);
}

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  addColorsFromForm();
});

els.search.addEventListener("input", () => {
  state.search = els.search.value;
  render();
});

els.locationFilter.addEventListener("change", () => {
  state.location = els.locationFilter.value;
  render();
});

els.sort.addEventListener("change", () => {
  state.sort = els.sort.value;
  render();
});

els.resetFormBtn.addEventListener("click", resetForm);
els.focusSaveBtn.addEventListener("click", () => els.codes.focus());
els.sampleBtn.addEventListener("click", seedColors);
els.clearBtn.addEventListener("click", () => clearAll());
els.sundayResetBtn.addEventListener("click", async () => {
  if (!state.colors.length || !confirm("Run the Sunday reset and clear all saved color stock?")) return;
  state.colors = [];
  if (state.storageMode === "shared") {
    await apiFetch("/api/reset", { method: "POST" });
    await loadColors();
    render();
  } else {
    localStorage.setItem(RESET_KEY, todayKey());
    await saveColors();
  }
  showToast("Sunday reset completed");
});
els.exportJsonBtn.addEventListener("click", () => {
  downloadFile("print-color-stock.json", "application/json", JSON.stringify(state.colors, null, 2));
});
els.exportCsvBtn.addEventListener("click", () => {
  downloadFile("print-color-stock.csv", "text/csv", toCsv(state.colors));
});
els.importJsonInput.addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (file) importColors(file);
});
els.loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  login(els.password.value);
});

loadColors().then(render);

import { useState, useEffect, useCallback } from "react";

/* ─── CONFIG ─────────────────────────────────────────────────────────── */
const NOTION_MCP   = "https://mcp.notion.com/mcp";
const DB_URL       = "collection://14b4e2a2-0241-80bc-89d9-000b7c405029";
const GHL_API_KEY  = "pit-81d6bd38-c204-42f2-b296-1af37fab5b23";
const GHL_BASE     = "https://services.leadconnectorhq.com";
// Set GHL_LOCATION_ID once you confirm it from GHL URL:
// app.gohighlevel.com/location/XXXXXXXX/dashboard
const GHL_LOCATION_ID = ""; // ← pendiente

const AREAS = [
  { key: "crm",       label: "CRM & Sistema",       notionKey: "Temp · CRM & Sistema",       icon: "⚙️",  short: "CRM"   },
  { key: "creativos", label: "Creativos",            notionKey: "Temp · Creativos",            icon: "🎨",  short: "CREAT" },
  { key: "pauta",     label: "Pauta",                notionKey: "Temp · Pauta",                icon: "📢",  short: "PAUTA" },
  { key: "venta",     label: "Venta",                notionKey: "Temp · Venta",                icon: "💼",  short: "VENTA" },
  { key: "atencion",  label: "Atención al Cliente",  notionKey: "Temp · Atención al Cliente",  icon: "🤝",  short: "ATEN"  },
];

const STATUS = {
  verde:    { color: "#10b981", bg: "#d1fae5", light: "#ecfdf5", label: "Al día",    dot: "#059669", notion: "🟢 Al día",    score: 100 },
  amarillo: { color: "#f59e0b", bg: "#fef3c7", light: "#fffbeb", label: "Regular",   dot: "#d97706", notion: "🟡 Regular",   score: 50  },
  rojo:     { color: "#ef4444", bg: "#fee2e2", light: "#fef2f2", label: "Crítico",   dot: "#dc2626", notion: "🔴 Crítico",   score: 0   },
  gris:     { color: "#94a3b8", bg: "#f1f5f9", light: "#f8fafc", label: "Sin datos", dot: "#94a3b8", notion: "⚪ Sin datos", score: 40  },
};

const NOTION_TO_KEY = Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [v.notion, k]));
const OVERALL_NOTION = { verde: "🟢 Al día", amarillo: "🟡 Regular", rojo: "🔴 Crítico", gris: "⚪ Sin datos" };

const G = {
  font:   "'Plus Jakarta Sans', 'DM Sans', system-ui, sans-serif",
  bg:     "#f0f4f8",
  border: "#e2e8f0",
  muted:  "#94a3b8",
  text:   "#0f172a",
  sub:    "#64748b",
};

/* ─── SCORING ────────────────────────────────────────────────────────── */
// Weights by priority rank (sum = 100)
// Venta alimentada automáticamente desde GHL (oportunidades por sub-cuenta)
const WEIGHTS = {
  atencion:   30,  // 1° Atención al Cliente
  crm:        25,  // 2° CRM & Sistema
  pauta:      20,  // 3° Pauta
  creativos:  15,  // 4° Creativos
  venta:      10,  // 5° Venta (auto · GHL)
};

// Status scores — sin datos = 0 (treated as rojo/risk)
const STATUS_SCORE = { verde: 100, amarillo: 50, rojo: 0, gris: null }; // null = sin datos, no penaliza score

// Weighted score 0–100
function getScore(areas) {
  let totalWeight = 0;
  let totalScore  = 0;
  Object.entries(WEIGHTS).forEach(([key, weight]) => {
    if (weight === 0) return;
    const s     = areas[key]?.status || "gris";
    const score = STATUS_SCORE[s];
    if (score === null) return; // sin datos — no cuenta
    totalWeight += weight;
    totalScore  += score * weight;
  });
  if (totalWeight === 0) return null; // todos sin datos
  return Math.round(totalScore / totalWeight);
}

// Overall status with dominance rules:
// - Atención o CRM en rojo/gris → rojo siempre
// - Pauta en rojo/gris sola    → mínimo amarillo
// - Otherwise driven by weighted score
function getOverallStatus(areas) {
  const isRojo  = (k) => (areas[k]?.status || "gris") === "rojo";
  const hasData = Object.values(areas).some(a => a.status !== "gris");

  if (!hasData) return "gris"; // nada cargado aún

  // Dominance rules only apply when there's actual data
  if (isRojo("atencion") || isRojo("crm")) return "rojo";

  const score = getScore(areas);
  if (score === null) return "gris";

  if (isRojo("pauta")) return score >= 60 ? "amarillo" : "rojo";

  if (score >= 75) return "verde";
  if (score >= 40) return "amarillo";
  return "rojo";
}

// Card gradient based on status + score intensity
function getCardGradient(areas) {
  const overall = getOverallStatus(areas);
  const score   = getScore(areas);
  const t       = score / 100; // 0 = worse, 1 = better

  const gradients = {
    verde: {
      from: `hsl(152, ${60 + t * 20}%, ${88 + t * 6}%)`,
      to:   "#ffffff",
      border: `#10b981${Math.round(40 + t * 60).toString(16).padStart(2,"0")}`,
      header: `hsl(152, 50%, ${82 + t * 8}%)`,
    },
    amarillo: {
      from: `hsl(43, ${65 + t * 15}%, ${88 + t * 5}%)`,
      to:   "#ffffff",
      border: `#f59e0b${Math.round(40 + t * 60).toString(16).padStart(2,"0")}`,
      header: `hsl(43, 55%, ${82 + t * 8}%)`,
    },
    rojo: {
      from: `hsl(0, ${60 + (1-t) * 20}%, ${88 + t * 5}%)`,
      to:   "#ffffff",
      border: `#ef4444${Math.round(50 + (1-t) * 60).toString(16).padStart(2,"0")}`,
      header: `hsl(0, 50%, ${82 + t * 8}%)`,
    },
    gris: {
      from: "#f8fafc",
      to:   "#ffffff",
      border: "#e2e8f0",
      header: "#f1f5f9",
    },
  };
  return { ...gradients[overall], overall, score };
}

const css = `
@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
* { box-sizing: border-box; margin: 0; padding: 0; }
::placeholder { color: #cbd5e1; }
@keyframes slideDown { from { transform: translateY(-100%); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
textarea { font-family: inherit; }
::-webkit-scrollbar { width: 5px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 3px; }
@keyframes fadeUp { from { opacity:0; transform:translateY(16px) } to { opacity:1; transform:translateY(0) } }
@keyframes spin   { to { transform: rotate(360deg) } }
@keyframes shimmer { 0%,100% { opacity:.6 } 50% { opacity:1 } }
.card-enter { animation: fadeUp 0.4s ease both; }
.spin       { animation: spin 0.8s linear infinite; display:inline-block; }
.shimmer    { animation: shimmer 1.8s ease infinite; }
`;

/* ─── NOTION HELPERS ─────────────────────────────────────────────────── */
function parseNotionClients(raw) {
  try {
    const match = raw.match(/\[[\s\S]*\]/);
    if (!match) return [];
    return JSON.parse(match[0]).map(row => {
      const areas = {};
      AREAS.forEach(a => {
        const val = row[a.notionKey] || "⚪ Sin datos";
        areas[a.key] = {
          status:       NOTION_TO_KEY[val] || "gris",
          lastActivity: row["Última actividad significativa"] || "",
          notes:        row["Notas temperatura"] || "",
        };
      });
      return {
        id:           row.url,
        notionUrl:    row.url,
        name:         row["Nombre del cliente"] || "Sin nombre",
        notionEstado: row["Estado"] || "",
        areas,
        history: [],
      };
    });
  } catch { return []; }
}

async function callNotion(prompt) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 8000,
      system: "You are a Notion data assistant. Use MCP tools to query/update Notion. After using tools, return ONLY a raw JSON array with the results. No markdown, no explanation, no code fences.",
      messages: [{ role: "user", content: prompt }],
      mcp_servers: [{ type: "url", url: NOTION_MCP, name: "notion" }],
    }),
  });
  const data = await res.json();
  const blocks = data.content || [];

  // Extract from all possible block types
  const parts = [];
  for (const b of blocks) {
    if (b.type === "text") {
      parts.push(b.text);
    } else if (b.type === "mcp_tool_result") {
      // MCP results: content is array of {type, text} blocks
      const inner = Array.isArray(b.content) ? b.content : [];
      for (const c of inner) {
        if (c.type === "text") parts.push(c.text);
      }
    }
  }
  return parts.join("\n");
}

// BASE_CLIENTS — hardcoded, no API needed to load
const BASE_CLIENTS = [
  { name: "Javier Merzario | Uruguay",          notionUrl: "https://www.notion.so/2ce4e2a202418048851df89d9398fa96" },
  { name: "Ana Arbarello | Remax Naval",         notionUrl: "https://www.notion.so/29d4e2a2024180de87b4e1b8099960cc" },
  { name: "De Franco Propiedades | San Miguel",  notionUrl: "https://www.notion.so/2784e2a2024180f792e7f4f924336b6a" },
  { name: "Yakú",                                notionUrl: "https://www.notion.so/3024e2a2024180cda88cc7e73c14173a" },
  { name: "Rodríguez Alberghini | Balcarce",     notionUrl: "https://www.notion.so/2a74e2a20241805fa827fa8360ab86d6" },
  { name: "Parodi Giaquinta | Mar del Plata",    notionUrl: "https://www.notion.so/2b74e2a2024180fca5f7f418c260e0ea" },
  { name: "Urbano Inmobiliaria | Santa Fe",      notionUrl: "https://www.notion.so/2a84e2a20241800d854ff6cb2012d766" },
  { name: "Cober Desarrollos | Santa Fe",        notionUrl: "https://www.notion.so/1d84e2a2024180818fc8c8e0d0b12114" },
  { name: "Nicolás Moor - Remax Futuro",         notionUrl: "https://www.notion.so/2314e2a2024180b2b713c83c4178e44e" },
  { name: "Nicolás Pérez Larralde - LS",         notionUrl: "https://www.notion.so/2314e2a20241807e82d3c7c5fff59621" },
  { name: "Eliana Ruscitti | Remax Futuro",      notionUrl: "https://www.notion.so/23f4e2a202418023b378f2409720e7d5" },
  { name: "Fan Studio | San Rafael",             notionUrl: "https://www.notion.so/2994e2a2024180608498c7b4059f6a20" },
  { name: "Leo Sfeir | Neuquén",                 notionUrl: "https://www.notion.so/29a4e2a2024180b39f55c24f371bc4f9" },
  { name: "CEJS - Fundación Jerárquicos",        notionUrl: "https://www.notion.so/2f74e2a202418078b093cdbb7f6dd566" },
  { name: "Bi.lab Agency",                       notionUrl: "https://www.notion.so/2314e2a2024180d281bcd56d14ad336b" },
];

function makeAreas() {
  const a = {};
  AREAS.forEach(area => { a[area.key] = { status: "gris", lastActivity: "", notes: "" }; });
  return a;
}

function fetchClientsFromNotion() {
  return BASE_CLIENTS.map(c => ({
    id: c.notionUrl, notionUrl: c.notionUrl, name: c.name, areas: makeAreas(), history: [],
  }));
}


async function saveClientToNotion(client) {
  const overall = getOverallStatus(client.areas);
  const props = { "🌡️ Temperatura Global": OVERALL_NOTION[overall], "Última actividad significativa": client.areas.crm?.lastActivity || "", "Notas temperatura": client.areas.crm?.notes || "" };
  AREAS.forEach(a => { props[a.notionKey] = STATUS[client.areas[a.key]?.status || "gris"].notion; });
  const propsStr = Object.entries(props).map(([k, v]) => `"${k}": "${v}"`).join(", ");
  await callNotion(`Update Notion page "${client.notionUrl}". Set: { ${propsStr} }. Use update-page tool.`);
}

/* ─── SCORING FROM NOTION TASKS ──────────────────────────────────────── */

// CRM exceptions — clients with special workflow rules
const CRM_EXCEPTIONS = {
  "Yakú":                       { captacion: false, venta: true  },
  "CEJS - Fundación Jerárquicos":{ captacion: false, venta: true  },
  "Leo Sfeir | Neuquén":        { captacion: false, venta: false },
};

// Calculate CRM score from checkbox values
function calcCRMScore(clientName, wfCaptacion, wfVenta) {
  const exc = CRM_EXCEPTIONS[clientName];
  if (exc) {
    // Only check relevant workflows
    if (!exc.captacion && !exc.venta) return "gris"; // Leo Sfeir
    if (!exc.captacion) return wfVenta ? "verde" : "rojo"; // solo venta
  }
  // Default: ambos workflows importan
  if (wfCaptacion && wfVenta) return "verde";
  if (wfCaptacion || wfVenta) return "amarillo";
  return "rojo";
}

// Calculate Creativos score from tasks
// Tasks: array of {name, status, lastEditedTime}
// Rules:
//   Rojo: sin tareas Reel|Carrusel en 7+ días  OR  alguna tarea sin moverse 2+ días
//   Amarillo: uno de los dos criterios flojo
//   Verde: tareas nuevas en últimos 7d Y todas moviéndose en últimos 2d
function calcCreativosScore(tasks) {
  const relevant = tasks.filter(t =>
    t.name && (t.name.startsWith("Reel |") || t.name.startsWith("Carrusel |"))
  );
  if (relevant.length === 0) return "rojo"; // sin tareas = alarma

  const now = Date.now();
  const DAY = 86400000;

  // Criterio 1: ¿hay tarea nueva en los últimos 7 días?
  const lastCreated = Math.max(...relevant.map(t => new Date(t.createdTime || 0).getTime()));
  const sinPedidoNuevo = (now - lastCreated) > 7 * DAY;

  // Criterio 2: ¿alguna tarea activa (no Listo) sin moverse en 2+ días?
  const activas = relevant.filter(t => t.status !== "Listo" && t.status !== "Archivadas");
  const algunaStuck = activas.some(t => {
    const edited = new Date(t.lastEditedTime || t.createdTime || 0).getTime();
    return (now - edited) > 2 * DAY;
  });

  if (sinPedidoNuevo && algunaStuck) return "rojo";
  if (sinPedidoNuevo || algunaStuck) return "amarillo";
  return "verde";
}

// Calculate Pauta score from tasks
// Tasks starting with "Lanzar a pauta"
// Verde: todas Listo | Amarillo: mix | Rojo: mayoría sin empezar
function calcPautaScore(tasks) {
  const relevant = tasks.filter(t =>
    t.name && t.name.toLowerCase().startsWith("lanzar a pauta")
  );
  if (relevant.length === 0) return "gris";

  const done    = relevant.filter(t => t.status === "Listo").length;
  const total   = relevant.length;
  const pct     = done / total;

  if (pct === 1)   return "verde";
  if (pct >= 0.5)  return "amarillo";
  return "rojo";
}

// Main: fetch tasks for all clients and calculate scores
async function syncScoresFromNotion(clients) {
  const clientList = clients.map(c => `- "${c.name}" → notionUrl: ${c.notionUrl}`).join("\n");

  const prompt = `You have access to a Notion workspace via MCP tools.

For each of these 15 clients, fetch their page properties AND their related tasks from the Tareas database.
The client pages are in database collection://14b4e2a2-0241-80bc-89d9-000b7c405029.
Tasks are related via the "Proyecto" relation in collection://14b4e2a2-0241-80de-860a-000b0257b317.

Clients:
${clientList}

For each client, I need:
1. "CRM · Workflow captación activo" (checkbox boolean)
2. "CRM · Workflow venta activo" (checkbox boolean)  
3. Their tasks: for each task related to this client, return: name, status, createdTime, lastEditedTime

Return ONLY a JSON array like this (no markdown, no explanation):
[
  {
    "notionUrl": "https://www.notion.so/...",
    "wfCaptacion": true/false,
    "wfVenta": true/false,
    "tasks": [
      {"name": "Reel | Example", "status": "Sin empezar", "createdTime": "2026-02-20T...", "lastEditedTime": "2026-02-25T..."}
    ]
  }
]

Fetch each client page and its tasks. Return only the JSON array.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 8000,
      system: "You are a Notion data assistant. Use MCP tools to fetch data. Return ONLY raw JSON, no markdown, no explanation.",
      messages: [{ role: "user", content: prompt }],
      mcp_servers: [{ type: "url", url: NOTION_MCP, name: "notion" }],
    }),
  });

  if (!res.ok) throw new Error(`API ${res.status}`);
  const data = await res.json();

  // Extract text from all block types
  const parts = [];
  for (const b of (data.content || [])) {
    if (b.type === "text") parts.push(b.text);
    else if (b.type === "mcp_tool_result") {
      for (const c of (b.content || [])) {
        if (c.type === "text") parts.push(c.text);
      }
    }
  }
  const raw = parts.join("\n");

  // Parse JSON
  const match = raw.match(/\[[\s\S]*\]/);
  if (!match) throw new Error("No JSON array in response");
  const results = JSON.parse(match[0]);

  // Apply scores to clients
  return clients.map(client => {
    const data = results.find(r => r.notionUrl === client.notionUrl);
    if (!data) return client;

    const crmStatus      = calcCRMScore(client.name, data.wfCaptacion, data.wfVenta);
    const creativosStatus = calcCreativosScore(data.tasks || []);
    const pautaStatus    = calcPautaScore(data.tasks || []);

    return {
      ...client,
      areas: {
        ...client.areas,
        crm:       { ...client.areas.crm,       status: crmStatus       },
        creativos: { ...client.areas.creativos, status: creativosStatus },
        pauta:     { ...client.areas.pauta,     status: pautaStatus     },
      },
    };
  });
}

/* ─── SCORES PRECALCULADOS DESDE NOTION ──────────────────────────────── */
// Última sincronización: 2026-02-27
// Para actualizar: pedile a Claude que "sincronice los scores desde Notion"

const NOTION_SCORES = {
  // De Franco Propiedades | San Miguel
  "https://www.notion.so/2784e2a2024180f792e7f4f924336b6a": {
    creativos: "verde",   // Reel | Pardo 1900 Listo hace 1 día, actividad reciente
    pauta: "rojo",        // 4 tareas "Lanzar a pauta" todas Sin empezar
  },
  // Parodi Giaquinta | Mar del Plata
  "https://www.notion.so/2b74e2a2024180fca5f7f418c260e0ea": {
    creativos: "verde",   // Carrusel | Catamarca 3663 + Santa Fe 2450 Listo ayer, Reel en progreso
    pauta: "amarillo",    // 1/2 Lanzar a pauta Listo (Catamarca 1819 ✓, Av 9 Julio pendiente)
  },
  // Rodríguez Alberghini | Balcarce
  "https://www.notion.so/2a74e2a20241805fa827fa8360ab86d6": {
    creativos: "gris",    // Sin tareas Reel|/Carrusel| encontradas
    pauta: "verde",       // Lanzar a pauta Reel | Captación Cohorte A Listo
  },
  // Eliana Ruscitti | Remax Futuro
  "https://www.notion.so/23f4e2a202418023b378f2409720e7d5": {
    creativos: "rojo",    // Carrusel | Ángel Cassanelo Sin empezar hace 8 días (>7d sin movimiento)
    pauta: "rojo",        // Lanzar a pauta Reedición reel | Black 12 Sin empezar, vencida
  },
};

function applyNotionScores(clients) {
  return clients.map(client => {
    const scores = NOTION_SCORES[client.notionUrl];
    if (!scores) return client; // sin datos → quedan en gris
    return {
      ...client,
      areas: {
        ...client.areas,
        ...(scores.creativos ? { creativos: { ...client.areas.creativos, status: scores.creativos } } : {}),
        ...(scores.pauta     ? { pauta:     { ...client.areas.pauta,     status: scores.pauta     } } : {}),
      },
    };
  });
}

/* ─── GHL HELPERS ─────────────────────────────────────────────────────── */
const AGENCY_LOCATION_ID = "648WK3qUUy8DeS9NGDVH"; // Bi.lab — sede de agencia

async function ghlFetch(path, locationId) {
  // If locationId provided, use it as header for sub-account scoped calls
  const headers = {
    "Authorization": `Bearer ${GHL_API_KEY}`,
    "Version": "2021-07-28",
    "Content-Type": "application/json",
  };
  const res = await fetch(`${GHL_BASE}${path}`, { headers });
  if (!res.ok) {
    const txt = await res.text().catch(() => res.status);
    throw new Error(`GHL ${res.status}: ${txt}`);
  }
  return res.json();
}

// List all sub-account locations under the agency
async function ghlGetAllLocations() {
  const data = await ghlFetch(`/locations/search?limit=100`);
  return (data.locations || []).map(l => ({ id: l.id, name: l.name }));
}

// Get opportunities for a specific location (sub-account)
async function ghlGetOpportunities(locationId) {
  try {
    const data = await ghlFetch(`/opportunities/search?location_id=${locationId}&limit=100`);
    return data.opportunities || [];
  } catch { return []; }
}

// ─── MAPPING HARDCODEADO Notion → GHL ───────────────────────────────────
// pipelines: array de nombres de pipelines a consultar (algunos tienen 2)
// La venta se cuenta cuando una oportunidad llega al stage "Reserva"
// (puede tener distintos nombres — buscamos por keywords)
const RESERVA_KEYWORDS = ["reserva", "reserve", "reserved"];

const GHL_CLIENT_MAP = {
  "Javier Merzario | Uruguay":          { ghl: "Muv Negocios Inmobiliarios",        pipelines: ["Venta"] },
  "Ana Arbarello | Remax Naval":        { ghl: "Ana Arbarello",                     pipelines: ["Venta 2026"] },
  "De Franco Propiedades | San Miguel": { ghl: "De Franco Propiedades",             pipelines: ["Pipeline vendedores"] },
  "Yakú":                               { ghl: "Yaku Agua",                         pipelines: ["Venta"] },
  "Rodríguez Alberghini | Balcarce":    { ghl: "Inmobiliaria Rodriguez Albhergini", pipelines: ["Venta de propiedades"] },
  "Parodi Giaquinta | Mar del Plata":   { ghl: "Parodi Giaquinta",                  pipelines: ["Venta de propiedades"] },
  "Urbano Inmobiliaria | Santa Fe":     { ghl: "Urbano Inmobiliaria",               pipelines: ["Venta de propiedades"] },
  "Cober Desarrollos | Santa Fe":       { ghl: "Cober S.R.L",                       pipelines: ["Form principal web", "Venta pauta"] },
  "Nicolás Moor - Remax Futuro":        { ghl: "Nico Moor",                         pipelines: ["FORM pipeline VENTA", "Venta Whatsapp"] },
  "Nicolás Pérez Larralde - LS":        { ghl: "San Martín de los Andes",           pipelines: ["Venta"] },
  "Eliana Ruscitti | Remax Futuro":     { ghl: "Eliana Ruscitti Remax",             pipelines: ["Venta"] },
  "Fan Studio | San Rafael":            { ghl: "Fan Studio",                        pipelines: ["Venta"] },
  "CEJS - Fundación Jerárquicos":       { ghl: "Fundación Jerárquicos",             pipelines: ["Venta de Carreras"] },
  "Bi.lab Agency":                      { ghl: "bi.lab",                            pipelines: ["Venta 2026 real estate"] },
  // Leo Sfeir | Neuquén → sin cuenta GHL, sin criterio de ventas
};

// Get all pipelines for a location and build name→id index
async function ghlGetPipelineIndex(locationId) {
  try {
    const data = await ghlFetch(`/opportunities/pipelines?locationId=${locationId}`);
    const index = {};
    (data.pipelines || []).forEach(p => { index[p.name.toLowerCase().trim()] = p.id; });
    return index;
  } catch { return {}; }
}

// Get opportunities filtered by pipeline IDs (array), from a location
async function ghlGetOpportunitiesByPipelines(locationId, pipelineIds) {
  const all = await Promise.all(pipelineIds.map(async pid => {
    try {
      const data = await ghlFetch(`/opportunities/search?location_id=${locationId}&pipelineId=${pid}&limit=100`);
      return data.opportunities || [];
    } catch { return []; }
  }));
  return all.flat();
}

// Check if an opportunity has reached a "Reserva" stage (the sale event)
// Stage name may vary: "Reserva", "RESERVA", "Reserva confirmada", etc.
const isReserva = opp => {
  const stageName = (opp.pipelineStage?.name || opp.stageName || "").toLowerCase();
  return stageName.includes("reserva");
};

// Derive Venta status from filtered opportunities
// Reserva en últimos 60 días → verde | Pipeline activo (open opps) → amarillo | else → rojo
function ventaStatusFromOpps(opps) {
  if (!opps || opps.length === 0) return "rojo";
  const DAYS60 = 60 * 24 * 60 * 60 * 1000;
  const now    = Date.now();

  // Reached Reserva stage recently
  const reservaRecent = opps.some(o =>
    isReserva(o) &&
    new Date(o.lastStageChangeAt || o.updatedAt || o.createdAt || 0) > new Date(now - DAYS60)
  );
  if (reservaRecent) return "verde";

  // Has open opportunities in pipeline (working leads)
  const hasOpen = opps.some(o => o.status === "open");
  if (hasOpen) return "amarillo";

  return "rojo";
}

// Main: enrich all clients with GHL Venta status
async function enrichVentaFromGHL(clients) {
  // 1. Get all GHL sub-accounts and build name→id index
  const locations = await ghlGetAllLocations();
  const locByName = {};
  locations.forEach(l => { locByName[l.name.toLowerCase().trim()] = l; });

  // 2. For each client, resolve mapping → get pipelines → get opps → derive status
  const enriched = await Promise.all(clients.map(async client => {
    const mapping = GHL_CLIENT_MAP[client.name];

    // No mapping → sin criterio de ventas (Leo Sfeir, etc.)
    if (!mapping) {
      return { ...client, areas: { ...client.areas, venta: { ...client.areas.venta, status: "gris", lastActivity: "Sin criterio" } } };
    }

    const loc = locByName[mapping.ghlName.toLowerCase().trim()];
    if (!loc) {
      return { ...client, areas: { ...client.areas, venta: { ...client.areas.venta, status: "gris", lastActivity: "Sin subcuenta GHL" } } };
    }

    // Get pipeline IDs for this client's specific pipelines
    const pipelineIndex = await ghlGetPipelineIndex(loc.id);
    const pipelineIds   = mapping.pipelines
      .map(name => pipelineIndex[name.toLowerCase().trim()])
      .filter(Boolean);

    if (pipelineIds.length === 0) {
      return { ...client, areas: { ...client.areas, venta: { ...client.areas.venta, status: "gris", lastActivity: "Pipeline no encontrado" } } };
    }

    // Get all opps from all relevant pipelines combined
    const opps      = await ghlGetOpportunitiesByPipelines(loc.id, pipelineIds);
    const status    = ventaStatusFromOpps(opps);
    const reservas  = opps.filter(isReserva).length;
    const openCount = opps.filter(o => o.status === "open").length;

    return {
      ...client,
      ghlLocationId: loc.id,
      areas: {
        ...client.areas,
        venta: {
          ...client.areas.venta,
          status,
          lastActivity: `${reservas} reservas · ${openCount} en pipeline`,
        },
      },
    };
  }));
  return enriched;
}

/* ─── ATENCIÓN AL CLIENTE · ENCUESTA SEMANAL ─────────────────────────── */
const SURVEY_PASSWORD = "ClaudeCapo";

// Calcula score de Atención según respuestas
// q1: "esta-semana" | "1-2-semanas" | "mas-2-semanas"
// q2: "feliz" | "satisfecho" | "poco-satisfecho" | "insatisfecho"
// q3: "muy-poco-probable" | "poco-probable" | "probable" | "muy-probable"
// q4: "no" | "algo-menor" | "si-urgente"
function calcAtencionScore(ans) {
  if (!ans) return "gris";
  const { q1, q2, q3, q4 } = ans;
  // Rojo automático
  if (q4 === "si-urgente")          return "rojo";
  if (q2 === "insatisfecho")        return "rojo";
  if (q3 === "muy-probable")        return "rojo";
  // Amarillo base
  let isAmarillo = q2 === "poco-satisfecho" || q3 === "probable";
  // Sin contacto reciente baja un nivel
  if (q1 === "mas-2-semanas") {
    if (!isAmarillo) isAmarillo = true; // verde → amarillo
    else             return "rojo";     // amarillo → rojo
  } else if (q1 === "1-2-semanas" && !isAmarillo) {
    isAmarillo = true; // verde → amarillo si no habló en 1-2 sem
  }
  if (isAmarillo) return "amarillo";
  return "verde";
}

// Emite un ding suave con Web Audio API
function playDing() {
  try {
    const ctx  = new (window.AudioContext || window.webkitAudioContext)();
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type      = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.4);
    gain.gain.setValueAtTime(0.4, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 1.2);
  } catch(e) {}
}

// Retorna true si hoy es martes y no se respondió esta semana
function shouldShowSurvey(lastAnsweredWeek) {
  const now  = new Date();
  const day  = now.getDay(); // 0=dom, 2=mar
  if (day !== 2) return false; // solo martes
  // Número de semana ISO
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  const week = Math.ceil(((now - startOfYear) / 86400000 + startOfYear.getDay() + 1) / 7);
  const key  = `${now.getFullYear()}-W${week}`;
  return lastAnsweredWeek !== key;
}

function currentWeekKey() {
  const now  = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  const week = Math.ceil(((now - startOfYear) / 86400000 + startOfYear.getDay() + 1) / 7);
  return `${now.getFullYear()}-W${week}`;
}

const SURVEY_QUESTIONS = [
  {
    id: "q1",
    label: "¿Hace cuánto hablaste con el cliente?",
    options: [
      { value: "esta-semana",    label: "Esta semana",         emoji: "🟢" },
      { value: "1-2-semanas",    label: "Hace 1-2 semanas",    emoji: "🟡" },
      { value: "mas-2-semanas",  label: "Hace más de 2 semanas", emoji: "🔴" },
    ],
  },
  {
    id: "q2",
    label: "¿Cómo ves al cliente?",
    options: [
      { value: "feliz",            label: "Feliz",             emoji: "😄" },
      { value: "satisfecho",       label: "Satisfecho",        emoji: "🙂" },
      { value: "poco-satisfecho",  label: "Poco satisfecho",   emoji: "😐" },
      { value: "insatisfecho",     label: "Insatisfecho",      emoji: "😟" },
    ],
  },
  {
    id: "q3",
    label: "¿Creés que puede abandonar el próximo mes?",
    options: [
      { value: "muy-poco-probable", label: "Muy poco probable", emoji: "💚" },
      { value: "poco-probable",     label: "Poco probable",     emoji: "🟡" },
      { value: "probable",          label: "Probable",          emoji: "🟠" },
      { value: "muy-probable",      label: "Muy probable",      emoji: "🔴" },
    ],
  },
  {
    id: "q4",
    label: "¿Hay algún conflicto o queja abierta?",
    options: [
      { value: "no",          label: "No, todo bien",   emoji: "✅" },
      { value: "algo-menor",  label: "Algo menor",      emoji: "⚠️" },
      { value: "si-urgente",  label: "Sí, es urgente",  emoji: "🚨" },
    ],
  },
];

/* ─── APP ─────────────────────────────────────────────────────────────── */
export default function App() {
  const [clients, setClients]         = useState([]);
  const [loading, setLoading]         = useState(true);
  const [syncing, setSyncing]         = useState(false);
  const [syncMsg, setSyncMsg]         = useState("");
  const [filter, setFilter]           = useState({ status: "all", area: "all" });
  const [selected, setSelected]       = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [globalHistory, setGlobalHistory] = useState([]);
  const [showGHL, setShowGHL]         = useState(false);
  const [ghlState, setGhlState]       = useState({ locationId: GHL_LOCATION_ID, locations: [], pipelines: [], pipelineId: "", connected: false, loading: false, error: "" });
  const [debugLog, setDebugLog]       = useState([]);
  const [showDebug, setShowDebug]     = useState(false);
  // Encuesta Atención al Cliente
  const [surveyBanner, setSurveyBanner]   = useState(false);
  const [surveyModal, setSurveyModal]     = useState(false);  // "password" | "survey" | null
  const [surveyPwInput, setSurveyPwInput] = useState("");
  const [surveyPwError, setSurveyPwError] = useState(false);
  const [surveyStep, setSurveyStep]       = useState(0);     // índice del cliente actual
  const [surveyQuestion, setSurveyQuestion] = useState(0);  // índice de la pregunta
  const [surveyAnswers, setSurveyAnswers] = useState({});    // { notionUrl: { q1, q2, q3, q4 } }
  const [lastAnsweredWeek, setLastAnsweredWeek] = useState(null);

  const flash = (msg, ms = 3500) => { setSyncMsg(msg); setTimeout(() => setSyncMsg(""), ms); };
  const log   = (msg) => setDebugLog(prev => [`${new Date().toLocaleTimeString("es-AR")}: ${msg}`, ...prev].slice(0, 30));

  // Load last answered week from storage + check if Tuesday
  useEffect(() => {
    (async () => {
      try {
        const stored = localStorage.getItem("survey-last-week"); const storedObj = stored ? { value: stored } : null;
        const week   = storedObj ? storedObj.value : null;
        setLastAnsweredWeek(week);
        if (shouldShowSurvey(week)) {
          setTimeout(() => { setSurveyBanner(true); playDing(); }, 2000);
        }
      } catch(e) {
        // storage no disponible, igual chequeamos martes
        if (shouldShowSurvey(null)) {
          setTimeout(() => { setSurveyBanner(true); playDing(); }, 2000);
        }
      }
    })();
  }, []);

  // Cuando termina la encuesta: aplica scores y guarda semana
  const completeSurvey = async () => {
    // Aplicar scores de Atención a los clientes
    setClients(prev => prev.map(client => {
      const ans = surveyAnswers[client.notionUrl];
      if (!ans) return client;
      const status = calcAtencionScore(ans);
      return {
        ...client,
        areas: {
          ...client.areas,
          atencion: { ...client.areas.atencion, status },
        },
      };
    }));
    // Guardar semana en storage
    const wk = currentWeekKey();
    try { localStorage.setItem("survey-last-week", wk); } catch(e) {}
    setLastAnsweredWeek(wk);
    setSurveyModal(null);
    setSurveyBanner(false);
    flash("✓ Encuesta completada — scores de Atención actualizados");
  };

  const handleSurveyAnswer = (qId, value) => {
    const client = clients[surveyStep];
    if (!client) return;
    const newAnswers = {
      ...surveyAnswers,
      [client.notionUrl]: { ...(surveyAnswers[client.notionUrl] || {}), [qId]: value },
    };
    setSurveyAnswers(newAnswers);
    // Avanzar automáticamente a la siguiente pregunta
    const nextQ = surveyQuestion + 1;
    if (nextQ < SURVEY_QUESTIONS.length) {
      setTimeout(() => setSurveyQuestion(nextQ), 300);
    } else {
      // Terminó preguntas de este cliente → siguiente cliente
      const nextStep = surveyStep + 1;
      setTimeout(() => {
        if (nextStep < clients.length) {
          setSurveyStep(nextStep);
          setSurveyQuestion(0);
        } else {
          completeSurvey();
        }
      }, 400);
    }
  };

  const loadFromNotion = useCallback(async () => {
    setLoading(true);
    setDebugLog([]);
    log("Cargando clientes…");
    try {
      const fetched = fetchClientsFromNotion();
      log(`${fetched.length} clientes cargados`);
      
      // Apply pre-calculated scores from Notion (updated by Claude when asked)
      let withScores = applyNotionScores(fetched);
      log("✓ Scores aplicados");

      // Try GHL enrichment for Venta (optional)
      let final = withScores;
      try {
        log("Intentando enriquecimiento GHL…");
        final = await enrichVentaFromGHL(withScores);
        log("✓ GHL OK");
      } catch(e) {
        log(`GHL no disponible: ${e.message}`);
      }

      setClients(final);
      flash(`✓ ${final.length} clientes`);
      log("✓ Listo");
    } catch(e) {
      log(`Error: ${e.message}`);
      flash(`Error: ${e.message}`);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadFromNotion(); }, [loadFromNotion]);

  const handleSave = async (updatedClient, historyEntry) => {
    setClients(prev => prev.map(c => c.id === updatedClient.id ? updatedClient : c));
    setSelected(updatedClient);
    if (historyEntry) setGlobalHistory(h => [historyEntry, ...h].slice(0, 200));
    setSyncing(true);
    flash("Guardando en Notion…");
    try {
      await saveClientToNotion(updatedClient);
      flash("✓ Guardado en Notion");
    } catch { flash("Error al guardar"); }
    setSyncing(false);
  };

  const counts = { verde: 0, amarillo: 0, rojo: 0, gris: 0 };
  clients.forEach(c => counts[getOverallStatus(c.areas)]++);

  const filtered = clients.filter(c => {
    if (filter.status !== "all") {
      const s = filter.area !== "all" ? c.areas[filter.area]?.status : getOverallStatus(c.areas);
      return s === filter.status;
    }
    return true;
  });

  // Sort: rojo first, then amarillo, then gris, then verde
  const ORDER = { rojo: 0, amarillo: 1, gris: 2, verde: 3 };
  const sorted = [...filtered].sort((a, b) => ORDER[getOverallStatus(a.areas)] - ORDER[getOverallStatus(b.areas)]);

  const surveyClient = clients[surveyStep] || null;
  const surveyProgress = clients.length > 0 ? Math.round((surveyStep / clients.length) * 100) : 0;

  return (
    <>
      <style>{css}</style>

      {/* ── SURVEY BANNER (martes) ───────────────────────────────────────── */}
      {surveyBanner && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 200, background: "linear-gradient(90deg, #7c3aed, #3b5bdb)", padding: "14px 28px", display: "flex", alignItems: "center", justifyContent: "space-between", boxShadow: "0 4px 24px rgba(0,0,0,0.25)", animation: "slideDown 0.5s ease" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ fontSize: 28 }}>📋</div>
            <div>
              <div style={{ color: "#fff", fontWeight: 800, fontSize: 15, letterSpacing: "-0.3px" }}>Es martes — encuesta semanal de Atención al Cliente</div>
              <div style={{ color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 2 }}>Tarda ~3 minutos · Los scores se actualizan automáticamente</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={() => setSurveyBanner(false)} style={{ background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)", color: "#fff", borderRadius: 8, padding: "8px 16px", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>Más tarde</button>
            <button onClick={() => { setSurveyModal("password"); playDing(); }} style={{ background: "#fff", border: "none", color: "#7c3aed", borderRadius: 8, padding: "8px 20px", cursor: "pointer", fontSize: 13, fontWeight: 800 }}>Responder ahora →</button>
          </div>
        </div>
      )}

      {/* ── PASSWORD MODAL ───────────────────────────────────────────────── */}
      {surveyModal === "password" && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.7)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", backdropFilter: "blur(4px)" }}>
          <div style={{ background: "#fff", borderRadius: 20, padding: "40px 44px", width: 380, boxShadow: "0 24px 60px rgba(0,0,0,0.25)", textAlign: "center" }}>
            <div style={{ fontSize: 44, marginBottom: 12 }}>🔐</div>
            <div style={{ fontWeight: 800, fontSize: 20, color: "#0f172a", marginBottom: 6 }}>Acceso encuesta</div>
            <div style={{ fontSize: 13, color: "#64748b", marginBottom: 24 }}>Ingresá la contraseña para continuar</div>
            <input
              type="password"
              placeholder="Contraseña"
              value={surveyPwInput}
              onChange={e => { setSurveyPwInput(e.target.value); setSurveyPwError(false); }}
              onKeyDown={e => {
                if (e.key === "Enter") {
                  if (surveyPwInput === SURVEY_PASSWORD) {
                    setSurveyModal("survey"); setSurveyStep(0); setSurveyQuestion(0); setSurveyAnswers({}); setSurveyPwInput("");
                  } else { setSurveyPwError(true); }
                }
              }}
              style={{ width: "100%", padding: "12px 16px", border: `2px solid ${surveyPwError ? "#ef4444" : "#e2e8f0"}`, borderRadius: 10, fontSize: 15, outline: "none", textAlign: "center", marginBottom: 8 }}
              autoFocus
            />
            {surveyPwError && <div style={{ color: "#ef4444", fontSize: 12, marginBottom: 8, fontWeight: 600 }}>Contraseña incorrecta</div>}
            <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
              <button onClick={() => { setSurveyModal(null); setSurveyPwInput(""); }} style={{ flex: 1, padding: "11px", border: "2px solid #e2e8f0", borderRadius: 10, background: "#fff", cursor: "pointer", fontWeight: 600, fontSize: 14, color: "#64748b" }}>Cancelar</button>
              <button onClick={() => {
                if (surveyPwInput === SURVEY_PASSWORD) {
                  setSurveyModal("survey"); setSurveyStep(0); setSurveyQuestion(0); setSurveyAnswers({}); setSurveyPwInput("");
                } else { setSurveyPwError(true); }
              }} style={{ flex: 1, padding: "11px", border: "none", borderRadius: 10, background: "linear-gradient(135deg, #7c3aed, #3b5bdb)", cursor: "pointer", fontWeight: 700, fontSize: 14, color: "#fff" }}>Ingresar</button>
            </div>
          </div>
        </div>
      )}

      {/* ── SURVEY MODAL ─────────────────────────────────────────────────── */}
      {surveyModal === "survey" && surveyClient && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.75)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", backdropFilter: "blur(4px)" }}>
          <div style={{ background: "#fff", borderRadius: 22, padding: "36px 40px", width: 520, maxWidth: "95vw", boxShadow: "0 28px 70px rgba(0,0,0,0.25)" }}>
            {/* Header con progreso */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#7c3aed", letterSpacing: "0.05em", textTransform: "uppercase" }}>Encuesta semanal</div>
              <div style={{ fontSize: 12, color: "#94a3b8", fontWeight: 600 }}>Cliente {surveyStep + 1} de {clients.length}</div>
            </div>
            {/* Barra de progreso */}
            <div style={{ height: 5, background: "#f1f5f9", borderRadius: 99, marginBottom: 20, overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${surveyProgress}%`, background: "linear-gradient(90deg, #7c3aed, #3b5bdb)", borderRadius: 99, transition: "width 0.4s ease" }} />
            </div>
            {/* Cliente actual */}
            <div style={{ background: "#f8fafc", borderRadius: 12, padding: "14px 18px", marginBottom: 24, display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 42, height: 42, borderRadius: 12, background: "linear-gradient(135deg, #7c3aed22, #3b5bdb22)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22 }}>🏢</div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16, color: "#0f172a" }}>{surveyClient.name}</div>
                <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 1 }}>Pregunta {surveyQuestion + 1} de {SURVEY_QUESTIONS.length}</div>
              </div>
            </div>
            {/* Pregunta actual */}
            {(() => {
              const q = SURVEY_QUESTIONS[surveyQuestion];
              return (
                <div>
                  <div style={{ fontWeight: 700, fontSize: 17, color: "#0f172a", marginBottom: 18, lineHeight: 1.4 }}>{q.label}</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {q.options.map(opt => {
                      const selected = surveyAnswers[surveyClient.notionUrl]?.[q.id] === opt.value;
                      return (
                        <button key={opt.value} onClick={() => handleSurveyAnswer(q.id, opt.value)}
                          style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 18px", border: `2px solid ${selected ? "#7c3aed" : "#e2e8f0"}`, borderRadius: 12, background: selected ? "#f5f3ff" : "#fff", cursor: "pointer", textAlign: "left", transition: "all 0.15s", transform: selected ? "scale(1.01)" : "scale(1)" }}>
                          <span style={{ fontSize: 22 }}>{opt.emoji}</span>
                          <span style={{ fontWeight: 600, fontSize: 15, color: selected ? "#7c3aed" : "#0f172a" }}>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
            {/* Botón saltar cliente */}
            <div style={{ marginTop: 20, textAlign: "center" }}>
              <button onClick={() => {
                const nextStep = surveyStep + 1;
                if (nextStep < clients.length) { setSurveyStep(nextStep); setSurveyQuestion(0); }
                else completeSurvey();
              }} style={{ background: "none", border: "none", color: "#94a3b8", fontSize: 12, cursor: "pointer", textDecoration: "underline" }}>
                Saltar este cliente →
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ background: G.bg, minHeight: "100vh", fontFamily: G.font, paddingTop: surveyBanner ? 56 : 0 }}>

        {/* TOP BAR */}
        <div style={{ background: "#fff", borderBottom: `1px solid ${G.border}`, padding: "0 32px", display: "flex", alignItems: "center", justifyContent: "space-between", height: 64, position: "sticky", top: 0, zIndex: 50, boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 38, height: 38, borderRadius: 11, background: "linear-gradient(135deg, #3b5bdb, #7c3aed)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 19 }}>🏢</div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15, color: G.text, letterSpacing: "-0.3px" }}>Temperatura Clientes</div>
              <div style={{ fontSize: 11, color: G.muted, fontWeight: 500, display: "flex", alignItems: "center", gap: 5 }}>
                Bi.lab · Panel Interno {syncing && <span className="spin" style={{ fontSize: 10 }}>↻</span>}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {syncMsg && <span style={{ fontSize: 12, fontWeight: 600, color: syncMsg.startsWith("✓") ? "#10b981" : syncMsg.startsWith("Error") ? "#ef4444" : G.sub }}>{syncMsg}</span>}
            <TopBtn onClick={() => { setShowDebug(s => !s); }}>🔍 Debug</TopBtn>
            <TopBtn onClick={() => setShowHistory(true)}>🕘 Historial</TopBtn>
            <TopBtn onClick={() => setShowGHL(true)}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#10b981", display: "inline-block" }} />
              GHL
            </TopBtn>
            <TopBtn onClick={() => { setSurveyBanner(true); playDing(); }} style={{ background: "#f5f3ff", border: "1px solid #c4b5fd", color: "#7c3aed" }}>📋 Encuesta</TopBtn>
            <TopBtn onClick={loadFromNotion} disabled={loading}>{loading ? <span className="spin">↻</span> : "↻"} Sincronizar</TopBtn>
          </div>
        </div>

        {/* DEBUG PANEL */}
        {showDebug && (
          <div style={{ margin: "12px 32px 0", background: "#0f172a", borderRadius: 12, padding: "14px 18px", fontFamily: "monospace", fontSize: 11 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <span style={{ color: "#94a3b8", fontWeight: 700, letterSpacing: "0.05em" }}>DIAGNÓSTICO</span>
              <button onClick={loadFromNotion} style={{ background: "#1e293b", border: "1px solid #334155", color: "#94a3b8", borderRadius: 6, padding: "3px 10px", cursor: "pointer", fontFamily: "monospace", fontSize: 11 }}>↻ Re-ejecutar</button>
            </div>
            {debugLog.length === 0
              ? <div style={{ color: "#475569" }}>Apretá Sincronizar para ver el diagnóstico…</div>
              : debugLog.map((line, i) => (
                  <div key={i} style={{ color: line.includes("ERROR") ? "#f87171" : line.includes("OK") || line.includes("✓") ? "#4ade80" : "#94a3b8", padding: "2px 0", borderBottom: "1px solid #1e293b" }}>
                    {line}
                  </div>
                ))
            }
          </div>
        )}

        {/* STAT CARDS */}
        <div style={{ padding: "28px 32px 0", display: "flex", gap: 14 }}>
          {[
            { key: "all",      label: "Total",   count: clients.length, color: "#3b5bdb", bg: "#eff1ff" },
            { key: "rojo",     label: "Crítico", count: counts.rojo,    color: STATUS.rojo.color,     bg: STATUS.rojo.light     },
            { key: "amarillo", label: "Regular", count: counts.amarillo,color: STATUS.amarillo.color, bg: STATUS.amarillo.light },
            { key: "verde",    label: "Al día",  count: counts.verde,   color: STATUS.verde.color,    bg: STATUS.verde.light    },
          ].map(({ key, label, count, color, bg }) => {
            const active = filter.status === key;
            return (
              <div key={key} onClick={() => setFilter(f => ({ ...f, status: active && key !== "all" ? "all" : key }))}
                style={{ background: active ? bg : "#fff", border: `2px solid ${active ? color : G.border}`, borderRadius: 14, padding: "16px 20px", cursor: "pointer", flex: 1, transition: "all 0.18s", boxShadow: active ? `0 4px 18px ${color}22` : "0 1px 3px rgba(0,0,0,0.04)" }}>
                <div style={{ fontSize: 30, fontWeight: 800, color: active ? color : G.text, letterSpacing: "-1px", lineHeight: 1 }}>{count}</div>
                <div style={{ fontSize: 12, color: active ? color : G.sub, fontWeight: 600, marginTop: 5 }}>{label}</div>
              </div>
            );
          })}
          <div style={{ background: "#fff", border: `1px solid ${G.border}`, borderRadius: 14, padding: "12px 16px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 6 }}>
            <div style={{ fontSize: 11, color: G.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>Área</div>
            <select value={filter.area} onChange={e => setFilter(f => ({ ...f, area: e.target.value }))}
              style={{ border: `1.5px solid ${G.border}`, borderRadius: 9, padding: "7px 12px", fontSize: 13, color: G.text, fontFamily: G.font, fontWeight: 600, background: "#fff", cursor: "pointer", outline: "none" }}>
              <option value="all">Todas las áreas</option>
              {AREAS.map(a => <option key={a.key} value={a.key}>{a.icon} {a.label}</option>)}
            </select>
          </div>
        </div>

        {/* GRID */}
        <div style={{ padding: "24px 32px 48px", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16 }}>
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="shimmer" style={{ background: "#e2e8f0", borderRadius: 18, height: 220, animationDelay: `${i * 120}ms` }} />
            ))
          ) : sorted.length === 0 ? (
            <div style={{ gridColumn: "1/-1", textAlign: "center", padding: "80px 0", color: G.muted, fontSize: 14, fontWeight: 500 }}>Sin clientes para este filtro.</div>
          ) : (
            sorted.map((client, i) => (
              <div key={client.id} className="card-enter" style={{ animationDelay: `${i * 40}ms` }}>
                <ClientCard client={client} onClick={() => setSelected(client)} />
              </div>
            ))
          )}
        </div>
      </div>

      {selected    && <ClientModal client={selected} onClose={() => setSelected(null)} onSave={handleSave} />}
      {showHistory && <HistoryModal history={globalHistory} onClose={() => setShowHistory(false)} />}
      {showGHL     && <GHLModal state={ghlState} setState={setGhlState} onClose={() => setShowGHL(false)} onSave={(locationId, pipelineId) => { setGhlState(s => ({ ...s, locationId, pipelineId, connected: true })); setShowGHL(false); loadFromNotion(); }} />}
    </>
  );
}

/* ─── CLIENT CARD ─────────────────────────────────────────────────────── */
function ClientCard({ client, onClick }) {
  const [hover, setHover] = useState(false);
  const grad  = getCardGradient(client.areas);
  const st    = STATUS[grad.overall];
  const score = grad.score;

  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        background:    `linear-gradient(160deg, ${grad.from} 0%, ${grad.to} 60%)`,
        borderRadius:  18,
        border:        `1.5px solid ${hover ? st.color + "88" : grad.border}`,
        boxShadow:     hover
          ? `0 10px 36px ${st.color}22, 0 2px 8px rgba(0,0,0,0.06)`
          : `0 2px 8px rgba(0,0,0,0.05)`,
        padding:       "0 0 16px",
        cursor:        "pointer",
        transition:    "all 0.22s ease",
        position:      "relative",
        overflow:      "hidden",
        transform:     hover ? "translateY(-2px)" : "none",
      }}
    >
      {/* Header colored band */}
      <div style={{
        height: 52,
        background: `linear-gradient(135deg, ${grad.header}, ${grad.from})`,
        borderRadius: "17px 17px 0 0",
        padding: "12px 16px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <h3 style={{ fontSize: 13, fontWeight: 800, color: G.text, letterSpacing: "-0.3px", lineHeight: 1.2, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingRight: 8 }}>
          {client.name}
        </h3>
        <StatusBadge status={grad.overall} compact />
      </div>

      {/* Score bar */}
      <div style={{ padding: "10px 16px 8px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: G.muted, letterSpacing: "0.06em", textTransform: "uppercase" }}>Score general</span>
          <span style={{ fontSize: 12, fontWeight: 800, color: st.dot }}>{score !== null ? `${score}/100` : "—"}</span>
        </div>
        <div style={{ height: 6, background: "#e2e8f0", borderRadius: 99, overflow: "hidden" }}>
          <div style={{
            height: "100%", borderRadius: 99, transition: "width 0.6s ease",
            width: `${score ?? 0}%`,
            background: score === null ? "#e2e8f0" : score >= 80 ? "#10b981" : score >= 50 ? "#f59e0b" : "#ef4444",
          }} />
        </div>
      </div>

      {/* Area dots */}
      <div style={{ padding: "4px 16px 0", display: "flex", flexDirection: "column", gap: 7 }}>
        {AREAS.map(area => {
          const aData   = client.areas[area.key];
          const ast     = STATUS[aData.status];
          const isVenta = area.key === "venta";
          return (
            <div key={area.key} style={{ display: "flex", alignItems: "center", gap: 9, opacity: isVenta ? 0.45 : 1 }}>
              <div style={{ width: 26, height: 26, borderRadius: 8, background: isVenta ? "#f1f5f9" : ast.bg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, flexShrink: 0 }}>{area.icon}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: G.text, display: "flex", alignItems: "center", gap: 4 }}>
                  {area.short}
                  {isVenta && <span style={{ fontSize: 9, background: "#dbeafe", color: "#3b5bdb", borderRadius: 4, padding: "1px 5px", fontWeight: 700 }}>⏸ GHL</span>}
                </div>
                {aData.lastActivity && <div style={{ fontSize: 10, color: G.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{aData.lastActivity}</div>}
              </div>
              <div style={{ width: 9, height: 9, borderRadius: "50%", flexShrink: 0, background: isVenta ? "#cbd5e1" : ast.dot, boxShadow: (!isVenta && aData.status !== "gris") ? `0 0 0 2px ${ast.bg}` : "none" }} />
            </div>
          );
        })}
      </div>

      {/* Bottom: notion link */}
      <div style={{ padding: "12px 16px 0", borderTop: `1px solid ${st.color}18`, marginTop: 10 }}>
        <a href={`https://www.notion.so/${client.notionUrl.replace("https://www.notion.so/", "")}`}
          target="_blank" rel="noreferrer"
          onClick={e => e.stopPropagation()}
          style={{ fontSize: 11, color: G.muted, textDecoration: "none", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
          📋 Ver en Notion
        </a>
      </div>
    </div>
  );
}

/* ─── CLIENT MODAL ────────────────────────────────────────────────────── */
function ClientModal({ client, onClose, onSave }) {
  const [data, setData]             = useState(JSON.parse(JSON.stringify(client)));
  const [activeArea, setActiveArea] = useState(AREAS[0].key);
  const [saving, setSaving]         = useState(false);

  const setAreaField = (aKey, field, val) =>
    setData(d => ({ ...d, areas: { ...d.areas, [aKey]: { ...d.areas[aKey], [field]: val } } }));

  const handleSave = async () => {
    setSaving(true);
    const changes = [];
    AREAS.forEach(a => {
      const o = client.areas[a.key].status, n = data.areas[a.key].status;
      if (o !== n) changes.push(`${a.icon} ${a.label}: ${STATUS[o].label} → ${STATUS[n].label}`);
    });
    await onSave(data, changes.length ? { id: Date.now(), date: new Date().toLocaleString("es-AR"), client: data.name, changes } : null);
    setSaving(false);
    onClose();
  };

  const grad    = getCardGradient(data.areas);
  const overall = grad.overall;
  const st      = STATUS[overall];
  const score   = grad.score;
  const ca      = AREAS.find(a => a.key === activeArea);
  const cData   = data.areas[activeArea];
  const cAst    = STATUS[cData.status];

  return (
    <Overlay onClick={onClose}>
      <Sheet onClick={e => e.stopPropagation()} style={{ maxWidth: 660, width: "95vw", maxHeight: "92vh", overflowY: "auto", padding: 0 }}>

        {/* Modal hero — colored header */}
        <div style={{
          background: `linear-gradient(135deg, ${grad.header}, ${grad.from} 60%, #fff)`,
          padding: "28px 28px 22px",
          borderRadius: "20px 20px 0 0",
          borderBottom: `1px solid ${G.border}`,
        }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
            <div style={{ width: 52, height: 52, borderRadius: 14, background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26, flexShrink: 0, boxShadow: "0 2px 8px rgba(0,0,0,0.08)" }}>🏠</div>
            <div style={{ flex: 1 }}>
              <h2 style={{ fontSize: 20, fontWeight: 800, color: G.text, letterSpacing: "-0.5px", lineHeight: 1.2 }}>{data.name}</h2>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
                <StatusBadge status={overall} />
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ height: 8, width: 120, background: "#e2e8f0", borderRadius: 99, overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${score}%`, borderRadius: 99, background: score >= 80 ? "#10b981" : score >= 50 ? "#f59e0b" : "#ef4444", transition: "width 0.5s ease" }} />
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 800, color: st.dot }}>{score}/100</span>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0 }}>
              <a href={`https://www.notion.so/${client.notionUrl.replace("https://www.notion.so/", "")}`} target="_blank" rel="noreferrer"
                style={{ fontSize: 11, color: G.sub, textDecoration: "none", fontWeight: 600, background: "#fff", padding: "6px 12px", borderRadius: 8, border: `1px solid ${G.border}`, display: "flex", alignItems: "center", gap: 4 }}>
                📋 Notion
              </a>
              <button onClick={onClose} style={{ background: "#fff", border: `1px solid ${G.border}`, width: 34, height: 34, borderRadius: 9, cursor: "pointer", fontSize: 19, color: G.sub, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
            </div>
          </div>

          {/* Overview strip — all 5 areas at a glance */}
          <div style={{ display: "flex", gap: 8, marginTop: 20 }}>
            {AREAS.map(area => {
              const ast    = STATUS[data.areas[area.key].status];
              const active = activeArea === area.key;
              return (
                <div key={area.key} onClick={() => setActiveArea(area.key)}
                  style={{
                    flex: 1, borderRadius: 12, padding: "10px 8px", cursor: "pointer", textAlign: "center",
                    background: active ? "#fff" : `${ast.bg}99`,
                    border: `2px solid ${active ? ast.color : "transparent"}`,
                    boxShadow: active ? `0 2px 8px ${ast.color}22` : "none",
                    transition: "all 0.15s",
                  }}>
                  <div style={{ fontSize: 18, marginBottom: 4 }}>{area.icon}</div>
                  <div style={{ width: 10, height: 10, borderRadius: "50%", background: ast.dot, margin: "0 auto 4px", boxShadow: active ? `0 0 0 3px ${ast.bg}` : "none" }} />
                  <div style={{ fontSize: 9, fontWeight: 700, color: active ? ast.dot : G.muted, letterSpacing: "0.05em", textTransform: "uppercase" }}>{area.short}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Area editor */}
        <div style={{ padding: "22px 28px 24px" }}>
          <div style={{ background: G.bg, borderRadius: 14, padding: 20, marginBottom: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
              <div style={{ width: 40, height: 40, borderRadius: 12, background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, border: `1px solid ${G.border}` }}>{ca.icon}</div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, color: G.text }}>{ca.label}</div>
                <div style={{ fontSize: 12, color: G.sub, fontWeight: 500 }}>Estado actual: <b style={{ color: cAst.dot }}>{cAst.label}</b></div>
              </div>
            </div>

            <FLabel>Cambiar estado</FLabel>
            <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
              {Object.entries(STATUS).map(([s, ss]) => {
                const sel = cData.status === s;
                return (
                  <button key={s} onClick={() => setAreaField(activeArea, "status", s)} style={{
                    flex: 1, padding: "12px 6px", borderRadius: 12, cursor: "pointer",
                    border: `2px solid ${sel ? ss.color : G.border}`,
                    background: sel ? ss.bg : "#fff",
                    fontFamily: G.font, fontWeight: 700, fontSize: 11, color: sel ? ss.dot : G.sub,
                    display: "flex", flexDirection: "column", alignItems: "center", gap: 6, transition: "all 0.15s",
                  }}>
                    <div style={{ width: 12, height: 12, borderRadius: "50%", background: ss.dot, boxShadow: sel ? `0 0 0 3px ${ss.bg}, 0 0 0 5px ${ss.color}55` : "none", transition: "box-shadow 0.2s" }} />
                    {ss.label}
                  </button>
                );
              })}
            </div>

            <FLabel>Última actividad significativa</FLabel>
            <input placeholder="Ej: Entregamos propuesta creativa · 14/02"
              value={cData.lastActivity || ""} onChange={e => setAreaField(activeArea, "lastActivity", e.target.value)}
              style={{ ...inputSt, marginBottom: 14 }} />

            <FLabel>Notas internas</FLabel>
            <textarea placeholder="Detalles, pendientes, contexto…"
              value={cData.notes || ""} onChange={e => setAreaField(activeArea, "notes", e.target.value)}
              rows={3} style={{ ...inputSt, resize: "vertical" }} />
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <Btn onClick={onClose}>Cancelar</Btn>
            <Btn primary onClick={handleSave} disabled={saving}>
              {saving ? <><span className="spin" style={{ marginRight: 4 }}>↻</span>Guardando…</> : "Guardar en Notion"}
            </Btn>
          </div>
        </div>
      </Sheet>
    </Overlay>
  );
}

/* ─── HISTORY MODAL ───────────────────────────────────────────────────── */
function HistoryModal({ history, onClose }) {
  return (
    <Overlay onClick={onClose}>
      <Sheet onClick={e => e.stopPropagation()} style={{ maxWidth: 520, width: "92vw", maxHeight: "82vh" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, paddingBottom: 16, borderBottom: `1px solid ${G.border}` }}>
          <h2 style={{ fontSize: 16, fontWeight: 800, color: G.text }}>Historial de cambios</h2>
          <button onClick={onClose} style={{ background: G.bg, border: "none", width: 32, height: 32, borderRadius: 8, cursor: "pointer", fontSize: 18, color: G.sub, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
        </div>
        <div style={{ overflowY: "auto", maxHeight: "calc(82vh - 120px)" }}>
          {history.length === 0
            ? <p style={{ color: G.muted, fontSize: 13, textAlign: "center", padding: "40px 0" }}>No hay cambios registrados.</p>
            : <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {history.map(h => (
                  <div key={h.id} style={{ background: G.bg, borderRadius: 12, padding: "14px 16px", border: `1px solid ${G.border}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8, flexWrap: "wrap", gap: 4 }}>
                      <span style={{ fontWeight: 700, fontSize: 13, color: G.text }}>{h.client}</span>
                      <span style={{ fontSize: 11, color: G.muted }}>{h.date}</span>
                    </div>
                    {h.changes.map((c, i) => (
                      <div key={i} style={{ fontSize: 12, color: G.sub, display: "flex", alignItems: "center", gap: 8, marginTop: i > 0 ? 4 : 0 }}>
                        <span style={{ width: 4, height: 4, borderRadius: "50%", background: G.muted, flexShrink: 0 }} />
                        {c}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
          }
        </div>
      </Sheet>
    </Overlay>
  );
}

/* ─── GHL MODAL ───────────────────────────────────────────────────────── */
function GHLModal({ state, setState, onClose, onSave }) {
  const [locs,    setLocs]    = useState([]);
  const [loading, setLoading] = useState(false);
  const [err,     setErr]     = useState("");

  const testConnection = async () => {
    setLoading(true); setErr("");
    try {
      const locations = await ghlGetAllLocations();
      setLocs(locations.filter(l => l.id !== AGENCY_LOCATION_ID));
    } catch(e) {
      setErr("No se pudo conectar. Verificá la API key o CORS del browser.");
    }
    setLoading(false);
  };

  return (
    <Overlay onClick={onClose}>
      <Sheet onClick={e => e.stopPropagation()} style={{ maxWidth: 500, width: "92vw" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, paddingBottom: 16, borderBottom: `1px solid ${G.border}` }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: 800, color: G.text }}>GoHighLevel · Venta automática</h2>
            <p style={{ fontSize: 12, color: G.muted, marginTop: 3 }}>Leyendo oportunidades de cada sub-cuenta de cliente</p>
          </div>
          <button onClick={onClose} style={{ background: G.bg, border: "none", width: 32, height: 32, borderRadius: 8, cursor: "pointer", fontSize: 18, color: G.sub, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
        </div>

        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "12px 14px", marginBottom: 18 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#065f46", marginBottom: 4 }}>✓ Integración configurada</div>
          <div style={{ fontSize: 12, color: "#047857" }}>
            Agencia: <b>Bi.lab</b> · Location ID: <code style={{ background: "#d1fae5", padding: "1px 5px", borderRadius: 4, fontSize: 11 }}>{AGENCY_LOCATION_ID}</code>
          </div>
          <div style={{ fontSize: 12, color: "#047857", marginTop: 4 }}>
            Lógica: opp ganada ≤60d → 🟢 · opp abierta → 🟡 · sin actividad → 🔴
          </div>
        </div>

        <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, padding: "10px 14px", marginBottom: 18, fontSize: 12, color: "#92400e" }}>
          ⚠️ Recordá regenerar la API key en GHL Settings → Private Integrations.
        </div>

        <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
          <Btn primary onClick={testConnection} disabled={loading}>
            {loading ? <><span className="spin">↻</span> Verificando…</> : "Verificar sub-cuentas"}
          </Btn>
        </div>

        {err && <p style={{ fontSize: 12, color: "#ef4444", marginBottom: 12, fontWeight: 600 }}>⚠️ {err}</p>}

        {locs.length > 0 && (
          <div style={{ background: G.bg, borderRadius: 12, padding: 14, maxHeight: 220, overflowY: "auto" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: G.muted, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 10 }}>
              {locs.length} sub-cuentas encontradas
            </div>
            {locs.map(l => (
              <div key={l.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0", borderBottom: `1px solid ${G.border}`, fontSize: 12 }}>
                <span style={{ fontWeight: 600, color: G.text }}>{l.name}</span>
                <code style={{ fontSize: 10, color: G.muted, background: "#e2e8f0", padding: "2px 6px", borderRadius: 4 }}>{l.id.slice(0, 8)}…</code>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
          <Btn onClick={onClose}>Cerrar</Btn>
          <Btn primary onClick={() => { onSave("", ""); }}>
            Sincronizar ahora
          </Btn>
        </div>
      </Sheet>
    </Overlay>
  );
}

/* ─── PRIMITIVES ──────────────────────────────────────────────────────── */
const StatusBadge = ({ status, compact }) => {
  const st = STATUS[status];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: compact ? 4 : 5, background: st.bg, color: st.dot, border: `1px solid ${st.color}44`, borderRadius: 20, padding: compact ? "3px 8px" : "4px 10px", fontSize: compact ? 10 : 11, fontWeight: 700, whiteSpace: "nowrap" }}>
      <span style={{ width: compact ? 5 : 6, height: compact ? 5 : 6, borderRadius: "50%", background: st.dot, display: "inline-block" }} />
      {st.label}
    </span>
  );
};

const Overlay = ({ children, onClick }) => (
  <div onClick={onClick} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 200, padding: 20 }}>
    {children}
  </div>
);

const Sheet = ({ children, onClick, style }) => (
  <div onClick={onClick} style={{ background: "#fff", borderRadius: 20, boxShadow: "0 24px 60px rgba(0,0,0,0.18)", width: "100%", padding: "28px", ...style }}>
    {children}
  </div>
);

const FLabel = ({ children }) => (
  <div style={{ fontSize: 11, fontWeight: 700, color: G.muted, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: 7 }}>{children}</div>
);

const Btn = ({ children, onClick, primary, disabled }) => (
  <button onClick={onClick} disabled={disabled} style={{
    padding: "9px 20px", borderRadius: 10, cursor: disabled ? "not-allowed" : "pointer",
    fontFamily: G.font, fontSize: 13, fontWeight: 700,
    border: primary ? "none" : `1.5px solid ${G.border}`,
    background: primary ? (disabled ? "#94a3b8" : "linear-gradient(135deg, #3b5bdb, #7c3aed)") : "#fff",
    color: primary ? "#fff" : G.sub,
    boxShadow: primary && !disabled ? "0 3px 10px rgba(59,91,219,0.35)" : "none",
    transition: "all 0.15s", display: "flex", alignItems: "center", gap: 6,
  }}>
    {children}
  </button>
);

const TopBtn = ({ children, onClick, disabled }) => (
  <button onClick={onClick} disabled={disabled} style={{
    height: 36, padding: "0 16px", borderRadius: 9, cursor: disabled ? "not-allowed" : "pointer",
    fontFamily: G.font, fontSize: 13, fontWeight: 600,
    border: `1.5px solid ${G.border}`, background: "#fff", color: G.sub,
    transition: "all 0.15s", display: "flex", alignItems: "center", gap: 6,
  }}>
    {children}
  </button>
);

const inputSt = {
  width: "100%", background: "#fff", border: `1.5px solid ${G.border}`, borderRadius: 10, color: G.text,
  padding: "10px 14px", fontFamily: G.font, fontSize: 13, fontWeight: 500, outline: "none", display: "block",
};

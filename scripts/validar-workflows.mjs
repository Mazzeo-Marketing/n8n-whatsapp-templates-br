#!/usr/bin/env node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const CHECK_URLS = process.argv.includes("--check-urls");
const WORKFLOWS_DIR = join(ROOT, "workflows");

const SECRET_PATTERNS = [
  { name: "Anthropic API Key", regex: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "OpenAI API Key", regex: /sk-(?:proj-)?[A-Za-z0-9]{20,}/ },
  { name: "Groq API Key", regex: /gsk_[A-Za-z0-9]{20,}/ },
  { name: "Asaas API Key", regex: /\$aact_[A-Za-z0-9_=-]{20,}/ },
  { name: "Meta Access Token", regex: /EAA[A-Za-z0-9]{30,}/ },
  { name: "GitHub Token", regex: /gh[pousr]_[A-Za-z0-9]{20,}/ },
  { name: "JWT real", regex: /eyJhbGciOi[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/ },
  { name: "Bearer hardcoded", regex: /Bearer\s+[A-Za-z0-9._-]{24,}/ },
  { name: "IP privado hardcoded", regex: /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b/ },
];

const errors = [];
const files = readdirSync(WORKFLOWS_DIR).filter((f) => f.endsWith(".json")).sort();

if (files.length < 5) {
  errors.push(`Esperado ao menos 5 workflows em workflows/, encontrados ${files.length}`);
}

let totalNodes = 0;
let totalEdges = 0;

for (const file of files) {
  const fullPath = join(WORKFLOWS_DIR, file);
  const raw = readFileSync(fullPath, "utf8");

  for (const { name, regex } of SECRET_PATTERNS) {
    if (regex.test(raw)) {
      errors.push(`${file}: possível segredo hardcoded (${name})`);
    }
  }

  let wf;
  try {
    wf = JSON.parse(raw);
  } catch (err) {
    errors.push(`${file}: JSON inválido (${err.message})`);
    continue;
  }

  if (typeof wf.name !== "string" || wf.name.trim().length < 5) {
    errors.push(`${file}: campo 'name' ausente ou inválido`);
  }
  if (wf.active !== false) {
    errors.push(`${file}: templates exportados devem ter active: false`);
  }
  if (!wf.settings || wf.settings.timezone !== "America/Sao_Paulo") {
    errors.push(`${file}: settings.timezone deve ser America/Sao_Paulo`);
  }
  if (!Array.isArray(wf.nodes) || wf.nodes.length < 3) {
    errors.push(`${file}: 'nodes' precisa ter ao menos 3 nós`);
    continue;
  }
  if (!wf.connections || typeof wf.connections !== "object") {
    errors.push(`${file}: campo 'connections' ausente`);
    continue;
  }

  const ids = new Set();
  const names = new Set();
  let hasTrigger = false;

  for (const node of wf.nodes) {
    totalNodes += 1;
    if (!node.id || typeof node.id !== "string") {
      errors.push(`${file}: nó sem id válido (${node.name})`);
    } else if (ids.has(node.id)) {
      errors.push(`${file}: id duplicado (${node.id})`);
    } else {
      ids.add(node.id);
    }

    if (!node.name || typeof node.name !== "string") {
      errors.push(`${file}: nó sem nome`);
    } else if (names.has(node.name)) {
      errors.push(`${file}: nome de nó duplicado (${node.name})`);
    } else {
      names.add(node.name);
    }

    if (!node.type || typeof node.type !== "string" || !node.type.includes(".")) {
      errors.push(`${file}: tipo de nó inválido em '${node.name}'`);
    }
    if (typeof node.typeVersion !== "number") {
      errors.push(`${file}: typeVersion numérico obrigatório em '${node.name}'`);
    }
    if (!Array.isArray(node.position) || node.position.length !== 2 || node.position.some((n) => typeof n !== "number")) {
      errors.push(`${file}: position [x, y] inválido em '${node.name}'`);
    }
    if (!node.parameters || typeof node.parameters !== "object") {
      errors.push(`${file}: parameters ausente em '${node.name}'`);
    }

    if (/(webhook|trigger)/i.test(node.type)) {
      hasTrigger = true;
    }
  }

  if (!hasTrigger) {
    errors.push(`${file}: workflow sem nó gatilho (webhook/scheduleTrigger)`);
  }

  for (const [sourceName, outputs] of Object.entries(wf.connections)) {
    if (!names.has(sourceName)) {
      errors.push(`${file}: connection com origem inexistente '${sourceName}'`);
    }
    const main = outputs?.main;
    if (!Array.isArray(main)) continue;
    for (const branch of main) {
      if (!Array.isArray(branch)) continue;
      for (const edge of branch) {
        totalEdges += 1;
        if (!names.has(edge.node)) {
          errors.push(`${file}: connection aponta para nó inexistente '${edge.node}'`);
        }
      }
    }
  }
}

// Validate README links & zero secrets in README/.env.example
const readme = readFileSync(join(ROOT, "README.md"), "utf8");
const envExample = readFileSync(join(ROOT, ".env.example"), "utf8");
for (const [label, text] of [["README.md", readme], [".env.example", envExample]]) {
  for (const { name, regex } of SECRET_PATTERNS) {
    if (regex.test(text)) {
      errors.push(`${label}: possível segredo (${name})`);
    }
  }
}

const blogUrls = new Set();
for (const m of readme.matchAll(/https:\/\/blog\.mazyos\.com\.br[^\s)"'`<>]*/g)) {
  blogUrls.add(m[0].replace(/[.,;:]+$/, ""));
}
if (blogUrls.size === 0) {
  errors.push("README.md não contém links canônicos para blog.mazyos.com.br");
}

if (CHECK_URLS) {
  for (const url of [...blogUrls].sort()) {
    try {
      const res = await fetch(url, { method: "HEAD", redirect: "manual" });
      const status = res.status === 405 ? (await fetch(url, { redirect: "manual" })).status : res.status;
      if (status !== 200) {
        errors.push(`URL retornou HTTP ${status} (esperado 200): ${url}`);
      }
    } catch (err) {
      errors.push(`Falha ao validar URL ${url}: ${err.message}`);
    }
  }
}

if (errors.length > 0) {
  console.error("Falhas na validação de n8n-whatsapp-templates-br:");
  for (const e of errors) console.error(` - ${e}`);
  process.exit(1);
}

console.log(
  `OK: ${files.length} workflows válidos (${totalNodes} nós, ${totalEdges} conexões, 0 segredos vazados) e ${blogUrls.size} links blog.mazyos.com.br${CHECK_URLS ? " (todos HTTP 200)" : ""}.`
);

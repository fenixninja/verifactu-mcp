import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const serverPath = join(root, "dist", "index.js");

const proc = spawn(process.execPath, [serverPath], {
  stdio: ["pipe", "pipe", "pipe"],
});

let buffer = "";
const pending = new Map();

proc.stdout.setEncoding("utf-8");
proc.stdout.on("data", (chunk) => {
  buffer += chunk;
  const lines = buffer.split("\n");
  buffer = lines.pop() || "";
  for (const line of lines) {
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    if (msg.id !== undefined && pending.has(msg.id)) {
      const resolve = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg);
    }
  }
});

let nextId = 1;
function rpc(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout on ${method}`)), 8000);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      if (msg.error) reject(new Error(`${method} error: ${JSON.stringify(msg.error)}`));
      else resolve(msg.result);
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
}

try {
  const init = await rpc("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "smoke-test", version: "1.0.0" },
  });
  proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  assert.equal(init.serverInfo.name, "verifactu-mcp");

  const tools = await rpc("tools/list");
  assert.equal(tools.tools.length, 14, `Expected 14 tools, got ${tools.tools.length}`);

  const prompts = await rpc("prompts/list");
  assert.equal(prompts.prompts.length, 3, `Expected 3 prompts, got ${prompts.prompts.length}`);

  const resources = await rpc("resources/list");
  assert.ok(resources.resources.length >= 8, "Expected at least 8 static resources");

  // Test FAQ search
  const faqRes = await rpc("tools/call", {
    name: "search_verifactu_faqs",
    arguments: { query: "rectificativa" },
  });
  const faqJson = JSON.parse(faqRes.content[0].text);
  assert.ok(faqJson.total_matches >= 1, "Expected FAQ matches for 'rectificativa'");

  // Test SHA-256 hash calculation
  const hashRes = await rpc("tools/call", {
    name: "calculate_verifactu_hash",
    arguments: {
      record_type: "alta",
      id_emisor_factura: "B12345678",
      num_serie_factura: "FAC-2026/0001",
      fecha_expedicion_factura: "14-12-2026",
      tipo_factura: "F1",
      cuota_total: "21.00",
      importe_total: "121.00",
      fecha_hora_huso_gen_registro: "2026-12-14T23:30:00+01:00",
    },
  });
  const hashJson = JSON.parse(hashRes.content[0].text);
  assert.match(hashJson.huella, /^[A-F0-9]{64}$/);
  assert.equal(hashJson.warnings.length, 0);

  // Test QR URL generation
  const qrRes = await rpc("tools/call", {
    name: "generate_verifactu_qr_url",
    arguments: {
      nif: "B12345678",
      numserie: "FAC-2026/0001",
      fecha: "14-12-2026",
      importe: "121.00",
    },
  });
  const qrJson = JSON.parse(qrRes.content[0].text);
  assert.ok(qrJson.qr_url.includes("ValidarQR?"));

  // Test Invoice breakdown validation (FAQ-19 IRPF retention check)
  const breakRes = await rpc("tools/call", {
    name: "validate_invoice_breakdown",
    arguments: {
      tax_territory: "peninsula_baleares_iva",
      lines: [{ base_imponible: 100, tipo_impositivo: 21, cuota_repercutida: 21 }],
      retencion_irpf: 15,
      declared_cuota_total: 21,
      declared_importe_total: 121,
    },
  });
  const breakJson = JSON.parse(breakRes.content[0].text);
  assert.equal(breakJson.valid, true);
  assert.equal(breakJson.computed.liquido_a_pagar_factura_estimado, 106);

  // Test dynamic resource read
  const resRead = await rpc("resources/read", { uri: "verifactu://faqs/14" });
  assert.ok(resRead.contents[0].text.includes("FAQ-14"));

  // Test codelist lookup (XSD + DsRegistroVeriFactu)
  const codeRes = await rpc("tools/call", {
    name: "lookup_verifactu_codelist",
    arguments: { query: "TipoFactura" },
  });
  const codeJson = JSON.parse(codeRes.content[0].text);
  assert.ok(codeJson.xsd_matches_count >= 1, "Expected XSD matches for TipoFactura");

  // Test XSD field validation
  const xsdRes = await rpc("tools/call", {
    name: "check_verifactu_xsd_field",
    arguments: { type_name: "ClaveTipoFacturaType", value: "F1" },
  });
  const xsdJson = JSON.parse(xsdRes.content[0].text);
  assert.equal(xsdJson.valid, true);

  // Test VeriFactu SOAP error lookup
  const errRes = await rpc("tools/call", {
    name: "lookup_verifactu_error",
    arguments: { code: "4102" },
  });
  const errJson = JSON.parse(errRes.content[0].text);
  assert.equal(errJson.total_matches, 1);
  assert.equal(errJson.errors[0].severity, "rechazo_envio");

  // Test SPFE catalog & UBL example
  const spfeRes = await rpc("tools/call", {
    name: "lookup_spfe_rules_and_services",
    arguments: { include_lifecycle: true },
  });
  const spfeJson = JSON.parse(spfeRes.content[0].text);
  assert.equal(spfeJson.wsdl_services.length, 9);

  const ublRes = await rpc("tools/call", {
    name: "get_spfe_ubl_example",
    arguments: {},
  });
  const ublJson = JSON.parse(ublRes.content[0].text);
  assert.ok(ublJson.ubl_xml.includes("Invoice"));

  // Test onboarding tool & resource
  const onbRes = await rpc("tools/call", {
    name: "onboarding_verifactu",
    arguments: { profile: "saas_erp" },
  });
  const onbJson = JSON.parse(onbRes.content[0].text);
  assert.equal(onbJson.step_by_step_roadmap.length, 6);

  const onbResource = await rpc("resources/read", { uri: "verifactu://onboarding" });
  assert.ok(onbResource.contents[0].text.includes("Onboarding"));

  // Test RegistroEvento hash & XAdES resource
  const evHashRes = await rpc("tools/call", {
    name: "calculate_verifactu_hash",
    arguments: {
      record_type: "evento",
      nif_productor: "B87654321",
      id_sistema_informatico: "VF",
      version: "1.0.0",
      numero_instalacion: "INST-01",
      id_emisor_factura: "B12345678",
      tipo_evento: "01",
      fecha_hora_huso_gen_registro: "2026-12-15T00:15:00+01:00",
    },
  });
  const evHashJson = JSON.parse(evHashRes.content[0].text);
  assert.match(evHashJson.huella, /^[A-F0-9]{64}$/);
  assert.equal(evHashJson.warnings.length, 0);

  const xadesRes = await rpc("resources/read", { uri: "verifactu://specs/xades-and-events" });
  assert.ok(xadesRes.contents[0].text.includes("urn:oid:2.16.724.1.3.1.1.2.1.9"));

  console.log(
    `[PASS] verifactu-mcp v${init.serverInfo.version}: ${tools.tools.length} tools, ${prompts.prompts.length} prompts, ${resources.resources.length} static resources + verifactu://faqs/{number} verified.`
  );
} finally {
  proc.kill();
}

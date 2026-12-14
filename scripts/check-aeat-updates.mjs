import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const manifestPath = join(root, "data", "sources_manifest.json");

const SOURCES = [
  {
    id: "verifactu_faqs_pdf",
    label: "VERI*FACTU — FAQs Desarrolladores (PDF)",
    url: "https://sede.agenciatributaria.gob.es/static_files/AEAT_Desarrolladores/EEDD/IVA/VERI-FACTU/FAQs-Desarrolladores.pdf",
  },
  {
    id: "verifactu_errores_properties",
    label: "VERI*FACTU — Catálogo oficial de códigos de error SOAP (errores.properties)",
    url: "https://prewww2.aeat.es/static_files/common/internet/dep/aplicaciones/es/aeat/tikeV1.0/cont/ws/errores.properties",
  },
  {
    id: "verifactu_suministro_xsd",
    label: "VERI*FACTU — SuministroInformacion.xsd",
    url: "https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tikeV1.0/cont/ws/SuministroInformacion.xsd",
  },
  {
    id: "verifactu_wsdl",
    label: "VERI*FACTU — SistemaFacturacion.wsdl",
    url: "https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tikeV1.0/cont/ws/SistemaFacturacion.wsdl",
  },
  {
    id: "verifactu_hash_pdf",
    label: "VERI*FACTU — Especificaciones técnicas huella/hash (PDF)",
    url: "https://www.agenciatributaria.es/static_files/AEAT_Desarrolladores/EEDD/IVA/VERI-FACTU/Veri-Factu_especificaciones_huella_hash_registros.pdf",
  },
  {
    id: "verifactu_qr_pdf",
    label: "VERI*FACTU — Especificaciones técnicas código QR (PDF)",
    url: "https://www.agenciatributaria.es/static_files/AEAT_Desarrolladores/EEDD/IVA/VERI-FACTU/DetalleEspecificacTecnCodigoQRfactura.pdf",
  },
  {
    id: "verifactu_firma_xades_pdf",
    label: "VERI*FACTU — Especificaciones firma electrónica XAdES-EPES (PDF)",
    url: "https://www.agenciatributaria.es/static_files/AEAT_Desarrolladores/EEDD/IVA/VERI-FACTU/Espec-Tecnicas/EspecTecGenerFirmaElectRfact.pdf",
  },
  {
    id: "spfe_anexo1_pdf",
    label: "SPFE — Anexo I Proyecto OM Factura Electrónica (PDF)",
    url: "https://www.agenciatributaria.es/static_files/AEAT_Desarrolladores/EEDD/Facturacion-electronica/A1-Proyecto-OM-FE.pdf",
  },
  {
    id: "spfe_anexo2_pdf",
    label: "SPFE — Anexo II Estados de pago/cobro UBL (PDF)",
    url: "https://www.agenciatributaria.es/static_files/AEAT_Desarrolladores/EEDD/Facturacion-electronica/A2-Proyecto-OM-FE.pdf",
  },
  {
    id: "spfe_wsdl_xsd_zip",
    label: "SPFE — Esquemas WSDL/XSD (wsdl_xsd.zip)",
    url: "https://www.agenciatributaria.es/static_files/AEAT_Desarrolladores/EEDD/Facturacion-electronica/wsdl_xsd.zip",
  },
];

const args = process.argv.slice(2);
const isInit = args.includes("--init");
const reportIdx = args.indexOf("--report");
const reportPath = reportIdx !== -1 ? args[reportIdx + 1] : null;

async function fetchSnapshot(source) {
  const res = await fetch(source.url, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${source.url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const sha256 = createHash("sha256").update(buf).digest("hex");
  return {
    id: source.id,
    label: source.label,
    url: source.url,
    bytes: buf.length,
    sha256,
    last_modified: res.headers.get("last-modified") ?? null,
    etag: res.headers.get("etag") ?? null,
    checked_at: new Date().toISOString(),
  };
}

const snapshots = [];
for (const s of SOURCES) {
  const snap = await fetchSnapshot(s);
  snapshots.push(snap);
}

if (isInit) {
  const manifest = {
    updated_at: new Date().toISOString(),
    sources: snapshots,
  };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf-8");
  console.log(`[INIT] Saved ${snapshots.length} AEAT source hashes to data/sources_manifest.json`);
  process.exit(0);
}

const existing = JSON.parse(readFileSync(manifestPath, "utf-8"));
const oldById = new Map(existing.sources.map((s) => [s.id, s]));

const changes = [];
for (const snap of snapshots) {
  const prev = oldById.get(snap.id);
  if (!prev) {
    changes.push({ type: "added", snap, prev: null });
  } else if (prev.sha256 !== snap.sha256) {
    changes.push({ type: "modified", snap, prev });
  }
}

if (changes.length === 0) {
  console.log(`[OK] All ${snapshots.length} official AEAT VERI*FACTU & SPFE sources are up to date.`);
  process.exit(0);
}

const lines = [
  `## Actualización detectada en documentación oficial de la AEAT (${new Date().toISOString().slice(0, 10)})`,
  "",
  `Se han detectado **${changes.length}** archivo(s) oficial(es) modificados en la Sede de la AEAT:`,
  "",
  ...changes.map(({ snap, prev }) =>
    `- **${snap.label}** (\`${snap.id}\`)\n  - URL: ${snap.url}\n  - SHA-256 anterior: \`${prev?.sha256?.slice(0, 16) ?? "N/A"}...\` (${prev?.bytes ?? 0} bytes)\n  - SHA-256 nuevo: \`${snap.sha256.slice(0, 16)}...\` (${snap.bytes} bytes)\n  - Last-Modified: \`${snap.last_modified ?? "desconocido"}\``
  ),
  "",
  "### Próximos pasos",
  "1. Descargar los archivos actualizados y regenerar los JSON en `data/` (y `schemas/` si cambió algún XSD/WSDL).",
  "2. Ejecutar `npm run check-updates:init && npm run build && npm test`.",
  "3. Publicar nueva versión del MCP.",
];

const report = lines.join("\n");
console.log(report);
if (reportPath) {
  writeFileSync(reportPath, report + "\n", "utf-8");
}
process.exit(2);

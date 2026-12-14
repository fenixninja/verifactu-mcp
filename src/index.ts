import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  calculateVerifactuHash,
  checkSifArchitecture,
  generateDeclaracionResponsable,
  generateVerifactuQrUrl,
  getVerifactuDeadlines,
  resolveInvoiceErrorProcedure,
  validateInvoiceBreakdown,
} from "./verifactuCore.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "..", "data");

interface FaqItem {
  number: number;
  id: string;
  title: string;
  category: string;
  content: string;
}

interface FaqsDataset {
  source: string;
  url: string;
  version: string;
  date: string;
  total_faqs: number;
  periodo_transitorio: string;
  faqs: FaqItem[];
}

const faqsData: FaqsDataset = JSON.parse(
  readFileSync(join(DATA_DIR, "faqs.json"), "utf-8")
) as FaqsDataset;

interface XsdEnum {
  value: string;
  description: string;
}

interface XsdSimpleType {
  name: string;
  base: string;
  documentation: string;
  length: number | null;
  minLength: number | null;
  maxLength: number | null;
  pattern: string | null;
  enumerations: XsdEnum[];
}

interface XsdTypesDataset {
  source: string;
  total_simple_types: number;
  types: Record<string, XsdSimpleType>;
}

interface RegistroDesignDataset {
  source: string;
  sheets: Record<string, string[][]>;
}

const xsdTypesData: XsdTypesDataset = JSON.parse(
  readFileSync(join(DATA_DIR, "xsd_types.json"), "utf-8")
) as XsdTypesDataset;

const registroDesignData: RegistroDesignDataset = JSON.parse(
  readFileSync(join(DATA_DIR, "registro_design.json"), "utf-8")
) as RegistroDesignDataset;

interface VerifactuErrorItem {
  code: string;
  severity: "rechazo_envio" | "rechazo_registro" | "aceptado_con_errores";
  category_label: string;
  message: string;
  recommended_action: string;
}

interface VerifactuErrorsDataset {
  source: string;
  url: string;
  total_errors: number;
  errors: VerifactuErrorItem[];
}

interface SpfeCatalogDataset {
  source: string;
  url: string;
  standard: string;
  wsdl_services: string[];
  payment_status_lifecycle: Array<{
    status: string;
    actor: string;
    wsdl: string;
    description: string;
  }>;
  total_rules_extracted: number;
  business_rules: Array<{
    code: string;
    source: string;
    description: string;
  }>;
  ubl_example_xml: string;
}

const verifactuErrorsData: VerifactuErrorsDataset = JSON.parse(
  readFileSync(join(DATA_DIR, "verifactu_errors.json"), "utf-8")
) as VerifactuErrorsDataset;

const spfeCatalogData: SpfeCatalogDataset = JSON.parse(
  readFileSync(join(DATA_DIR, "spfe_catalog.json"), "utf-8")
) as SpfeCatalogDataset;

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const server = new McpServer({
  name: "verifactu-mcp",
  version: "1.4.0",
});

// 1. search_verifactu_faqs
server.tool(
  "search_verifactu_faqs",
  "Busca en las 27 Aclaraciones oficiales de la AEAT para desarrolladores de VERI*FACTU / RRSIF (v1.4, 14/12/2026) por palabra clave, categoría o número de FAQ.",
  {
    query: z.string().optional().describe("Palabras clave a buscar (ej. 'rectificativa', 'encadenamiento', 'QR', 'Canarias', 'borrador')."),
    faq_number: z.number().int().min(1).max(27).optional().describe("Número exacto de FAQ (1 a 27)."),
    category: z
      .string()
      .optional()
      .describe("Categoría opcional (plazos, arquitectura_sif, identificacion_sif, numeracion, certificacion, borradores, responsabilidad, encadenamiento, representacion, errores_rectificacion, importes_impuestos, canarias_igic, criterio_caja, facturas_simplificadas, impuestos_claves)."),
    include_full_text: z.boolean().optional().default(false).describe("Si es true devuelve el texto íntegro de cada FAQ encontrada."),
  },
  async ({ query, faq_number, category, include_full_text }) => {
    let matches = faqsData.faqs;

    if (faq_number !== undefined) {
      matches = matches.filter((f) => f.number === faq_number);
    }
    if (category) {
      const catNorm = normalizeText(category);
      matches = matches.filter((f) => normalizeText(f.category).includes(catNorm));
    }
    if (query && query.trim().length > 0) {
      const terms = normalizeText(query).split(/\s+/).filter(Boolean);
      matches = matches
        .map((f) => {
          const hayTitle = normalizeText(f.title);
          const hayBody = normalizeText(f.content);
          let score = 0;
          for (const t of terms) {
            if (hayTitle.includes(t)) score += 5;
            if (hayBody.includes(t)) score += 2;
          }
          return { faq: f, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.faq);
    }

    const results = matches.slice(0, 10).map((f) => ({
      id: f.id,
      number: f.number,
      category: f.category,
      title: f.title,
      excerpt: include_full_text || faq_number !== undefined ? f.content : `${f.content.slice(0, 600)}${f.content.length > 600 ? "..." : ""}`,
    }));

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              source: faqsData.source,
              version: faqsData.version,
              date: faqsData.date,
              total_matches: matches.length,
              returned: results.length,
              results,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// 2. get_verifactu_deadlines
server.tool(
  "get_verifactu_deadlines",
  "Devuelve los plazos legales vigentes de VERI*FACTU / RD 1007/2023 actualizados con el RD-ley 43/2026 (obligatoriedad 06/10/2028), puesta en producción AEAT (23/04/2025) y reglas de conservación.",
  {},
  async () => ({
    content: [{ type: "text", text: JSON.stringify(getVerifactuDeadlines(), null, 2) }],
  })
);

// 3. calculate_verifactu_hash
server.tool(
  "calculate_verifactu_hash",
  "Calcula y/o verifica de forma determinista la huella SHA-256 oficial de un Registro de Facturación de Alta, Anulación o Registro de Evento (NO VERI*FACTU) según OM HAC/1177/2024.",
  {
    record_type: z.enum(["alta", "anulacion", "evento"]).describe("Tipo de registro: 'alta', 'anulacion' o 'evento' (RegistroEvento NO VERI*FACTU)."),
    id_emisor_factura: z.string().optional().describe("Para 'alta'/'anulacion': NIF del emisor de la factura (ej. B12345678)."),
    num_serie_factura: z.string().optional().describe("Para 'alta'/'anulacion': número y serie de la factura (ej. FAC-2026/0001)."),
    fecha_expedicion_factura: z.string().optional().describe("Para 'alta'/'anulacion': fecha de expedición en formato DD-MM-YYYY."),
    tipo_factura: z.string().optional().describe("Para 'alta': F1, F2, R1, R2, R3, R4, R5 o F3."),
    cuota_total: z.string().optional().describe("Para 'alta': cuota total con punto decimal (ej. 21.00)."),
    importe_total: z.string().optional().describe("Para 'alta': importe total del RF con punto decimal (ej. 121.00)."),
    huella_anterior: z.string().optional().describe("Huella SHA-256 del registro o evento anterior en la cadena (vacío si es el primero)."),
    fecha_hora_huso_gen_registro: z.string().describe("Timestamp ISO-8601 con huso horario (ej. 2026-12-14T23:30:00+01:00). En 'evento' equivale a FechaHoraHusoGenEvento."),
    nif_productor: z.string().optional().describe("Para 'evento': NIF del productor del SIF."),
    id_otro_productor: z.string().optional().describe("Para 'evento': IDOtro del productor si no tiene NIF español."),
    id_sistema_informatico: z.string().optional().describe("Para 'evento': código IdSistemaInformatico (2 chars)."),
    version: z.string().optional().describe("Para 'evento': versión del SIF."),
    numero_instalacion: z.string().optional().describe("Para 'evento': NumeroInstalacion del SIF."),
    tipo_evento: z.string().optional().describe("Para 'evento': código TipoEvento (01..11, 90)."),
    expected_hash: z.string().optional().describe("Huella esperada (64 hex) para verificar coincidencia."),
  },
  async (args) => {
    if (args.record_type === "evento") {
      const result = calculateVerifactuHash(
        {
          record_type: "evento",
          nif_productor: args.nif_productor,
          id_otro_productor: args.id_otro_productor,
          id_sistema_informatico: args.id_sistema_informatico ?? "",
          version: args.version ?? "",
          numero_instalacion: args.numero_instalacion ?? "",
          nif_obligado_emision: args.id_emisor_factura ?? "",
          tipo_evento: args.tipo_evento ?? "01",
          huella_evento_anterior: args.huella_anterior,
          fecha_hora_huso_gen_evento: args.fecha_hora_huso_gen_registro,
        },
        args.expected_hash
      );
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }

    if (args.record_type === "alta") {
      const result = calculateVerifactuHash(
        {
          record_type: "alta",
          id_emisor_factura: args.id_emisor_factura ?? "",
          num_serie_factura: args.num_serie_factura ?? "",
          fecha_expedicion_factura: args.fecha_expedicion_factura ?? "",
          tipo_factura: args.tipo_factura ?? "F1",
          cuota_total: args.cuota_total ?? "0.00",
          importe_total: args.importe_total ?? "0.00",
          huella_anterior: args.huella_anterior,
          fecha_hora_huso_gen_registro: args.fecha_hora_huso_gen_registro,
        },
        args.expected_hash
      );
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }

    const result = calculateVerifactuHash(
      {
        record_type: "anulacion",
        id_emisor_factura: args.id_emisor_factura ?? "",
        num_serie_factura: args.num_serie_factura ?? "",
        fecha_expedicion_factura: args.fecha_expedicion_factura ?? "",
        huella_anterior: args.huella_anterior,
        fecha_hora_huso_gen_registro: args.fecha_hora_huso_gen_registro,
      },
      args.expected_hash
    );
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  }
);

// 4. generate_verifactu_qr_url
server.tool(
  "generate_verifactu_qr_url",
  "Genera y valida la URL oficial del código QR tributario de la AEAT (producción o preproducción, VERI*FACTU o NO VERI*FACTU) según OM HAC/1177/2024.",
  {
    nif: z.string().describe("NIF del emisor de la factura."),
    numserie: z.string().describe("Número de serie y factura."),
    fecha: z.string().describe("Fecha de expedición en formato DD-MM-YYYY."),
    importe: z.string().describe("Importe total de la factura con punto decimal (ej. 121.00)."),
    environment: z.enum(["production", "preproduction"]).optional().default("production"),
    mode: z.enum(["verifactu", "no_verifactu"]).optional().default("verifactu"),
  },
  async (args) => ({
    content: [{ type: "text", text: JSON.stringify(generateVerifactuQrUrl(args), null, 2) }],
  })
);

// 5. check_sif_architecture
server.tool(
  "check_sif_architecture",
  "Evalúa la arquitectura de un Sistema Informático de Facturación (SIF) frente a las FAQs AEAT (identificación, multi-componente, multi-tenant, personalización, importación, borradores y representación).",
  {
    mode: z.enum(["verifactu", "no_verifactu", "dual"]).describe("Modalidad de operación del SIF."),
    multi_tenant: z.boolean().describe("Si gestiona facturación de múltiples obligados tributarios (OEF)."),
    multi_component: z.boolean().describe("Si separa módulos (ej. ERP/TPV + servicio externo de firma/envío)."),
    customizable_by_client: z.boolean().describe("Si el cliente o terceros pueden personalizar código del SIF."),
    imports_external_invoices: z.boolean().describe("Si importa facturas generadas en otros sistemas."),
    uses_drafts_or_proformas: z.boolean().describe("Si maneja borradores, pre-facturas, proformas o albaranes."),
    submits_on_behalf_of_clients: z.boolean().describe("Si el fabricante/SaaS remite registros a la AEAT en nombre de sus clientes."),
  },
  async (args) => ({
    content: [{ type: "text", text: JSON.stringify(checkSifArchitecture(args), null, 2) }],
  })
);

// 6. resolve_invoice_error_procedure
server.tool(
  "resolve_invoice_error_procedure",
  "Determina el procedimiento correcto ante un error de facturación en VERI*FACTU (rectificativa vs. subsanación vs. anulación vs. sustitución F3) citando FAQs 10, 16, 18 y 26.",
  {
    scenario: z
      .enum([
        "importe_o_base_incorrecta",
        "destinatario_incorrecto",
        "factura_emitida_por_error_no_realizada",
        "error_tecnico_datos_no_fiscales_o_subsanacion",
        "rappel_descuento_posterior",
        "sustitucion_factura_simplificada",
        "borrador_o_proforma_con_error",
      ])
      .describe("Escenario de error o modificación."),
    already_sent_to_aeat: z.boolean().default(true).describe("Si el registro original ya fue remitido a la AEAT."),
  },
  async ({ scenario, already_sent_to_aeat }) => ({
    content: [
      {
        type: "text",
        text: JSON.stringify(resolveInvoiceErrorProcedure(scenario, already_sent_to_aeat), null, 2),
      },
    ],
  })
);

// 7. validate_invoice_breakdown
server.tool(
  "validate_invoice_breakdown",
  "Valida desgloses de impuestos, CuotaTotal e ImporteTotal del Registro de Facturación (incluyendo retenciones IRPF, suplidos, IVA/IGIC/IPSI y criterio de caja) según FAQs 19, 22, 23, 24 y 25.",
  {
    tax_territory: z
      .enum(["peninsula_baleares_iva", "canarias_igic", "ceuta_melilla_ipsi"])
      .default("peninsula_baleares_iva"),
    lines: z
      .array(
        z.object({
          base_imponible: z.number(),
          tipo_impositivo: z.number(),
          cuota_repercutida: z.number(),
          recargo_equivalencia: z.number().optional(),
        })
      )
      .min(1),
    retencion_irpf: z.number().optional(),
    suplidos: z.number().optional(),
    declared_cuota_total: z.number(),
    declared_importe_total: z.number(),
    criterio_caja: z.boolean().optional(),
  },
  async (args) => ({
    content: [{ type: "text", text: JSON.stringify(validateInvoiceBreakdown(args), null, 2) }],
  })
);

// 8. generate_declaracion_responsable
server.tool(
  "generate_declaracion_responsable",
  "Genera una plantilla Markdown lista para completar y firmar de la Declaración Responsable del fabricante del SIF (Art. 13 RD 1007/2023 y Art. 15 OM HAC/1177/2024).",
  {
    producer_name: z.string().describe("Razón social o nombre del fabricante del SIF."),
    producer_nif: z.string().describe("NIF del fabricante."),
    producer_address: z.string().describe("Dirección postal completa del fabricante."),
    sif_name: z.string().describe("Nombre comercial del software de facturación."),
    sif_id: z.string().min(1).max(2).describe("Código identificador del SIF (2 caracteres, ej. 'VF')."),
    sif_version: z.string().describe("Versión del SIF (ej. '1.0.0')."),
    only_verifactu: z.boolean().default(true).describe("True si solo opera en modalidad VERI*FACTU."),
    multi_ot: z.boolean().default(true).describe("True si soporta múltiples obligados tributarios."),
    signature_place: z.string().describe("Ciudad/lugar de firma."),
    signature_date: z.string().optional().describe("Fecha de firma YYYY-MM-DD (por defecto hoy)."),
  },
  async (args) => ({
    content: [{ type: "text", text: generateDeclaracionResponsable(args) }],
  })
);

// 9. lookup_verifactu_codelist
server.tool(
  "lookup_verifactu_codelist",
  "Busca en los 65 tipos XSD oficiales de SuministroInformacion.xsd (enumeraciones L1-L17, TipoFactura, Impuesto, ClaveRegimen, etc.) y en las hojas de DsRegistroVeriFactu.xlsx (Alta, Anulación, Eventos, SistemaInformatico, Listas y Comprobaciones).",
  {
    query: z.string().describe("Nombre de tipo XSD, código o palabra clave (ej. 'TipoFactura', 'Regimen', 'Exenta', 'L10', 'Evento', 'Huella')."),
    sheet: z
      .enum(["all", "xsd_only", "alta", "anulacion", "evento", "sistema", "listas", "comprobaciones"])
      .optional()
      .default("all")
      .describe("Ámbito de búsqueda."),
  },
  async ({ query, sheet }) => {
    const q = normalizeText(query.trim());
    const xsdMatches = Object.values(xsdTypesData.types)
      .filter((t) => {
        const hay = normalizeText(
          `${t.name} ${t.documentation} ${t.enumerations.map((e) => `${e.value} ${e.description}`).join(" ")}`
        );
        return hay.includes(q);
      })
      .slice(0, 12);

    const sheetMatches: Record<string, string[][]> = {};
    if (sheet !== "xsd_only") {
      const sheetKeyFilter: Record<string, string> = {
        alta: "2)D.",
        anulacion: "3)D.",
        evento: "4)Diseño",
        sistema: "5)Definición",
        listas: "6)Listas",
        comprobaciones: "Comprobaciones",
      };
      for (const [sheetName, rows] of Object.entries(registroDesignData.sheets)) {
        if (sheet !== "all" && !sheetName.includes(sheetKeyFilter[sheet])) continue;
        const matchedRows = rows.filter((r) => normalizeText(r.join(" ")).includes(q)).slice(0, 25);
        if (matchedRows.length > 0) {
          sheetMatches[sheetName] = matchedRows;
        }
      }
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              query,
              xsd_source: xsdTypesData.source,
              design_source: registroDesignData.source,
              xsd_matches_count: xsdMatches.length,
              xsd_matches: xsdMatches,
              design_sheet_matches: sheetMatches,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// 10. check_verifactu_xsd_field
server.tool(
  "check_verifactu_xsd_field",
  "Valida de forma determinista un valor concreto contra un tipo oficial de SuministroInformacion.xsd (enumeraciones, longitud exacta/máxima/mínima y regex oficial AEAT).",
  {
    type_name: z.string().describe("Nombre exacto del simpleType XSD (ej. 'ClaveTipoFacturaType', 'NIFType', 'ImporteSgn12.2Type', 'fecha', 'TextMax60Type')."),
    value: z.string().describe("Valor a validar."),
  },
  async ({ type_name, value }) => {
    const exact =
      xsdTypesData.types[type_name] ??
      Object.values(xsdTypesData.types).find((t) => t.name.toLowerCase() === type_name.toLowerCase());

    if (!exact) {
      const suggestions = Object.keys(xsdTypesData.types)
        .filter((k) => k.toLowerCase().includes(type_name.toLowerCase()))
        .slice(0, 10);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                valid: false,
                error: `Tipo XSD '${type_name}' no encontrado en SuministroInformacion.xsd.`,
                suggestions,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    const errors: string[] = [];
    if (exact.length !== null && value.length !== exact.length) {
      errors.push(`Longitud debe ser exactamente ${exact.length} caracteres (recibido: ${value.length}).`);
    }
    if (exact.minLength !== null && value.length < exact.minLength) {
      errors.push(`Longitud mínima ${exact.minLength} caracteres (recibido: ${value.length}).`);
    }
    if (exact.maxLength !== null && value.length > exact.maxLength) {
      errors.push(`Longitud máxima ${exact.maxLength} caracteres (recibido: ${value.length}).`);
    }
    if (exact.enumerations.length > 0) {
      const allowed = exact.enumerations.map((e) => e.value);
      if (!allowed.includes(value)) {
        errors.push(`Valor '${value}' no está en la enumeración permitida: ${allowed.join(", ")}.`);
      }
    }
    if (exact.pattern) {
      try {
        const re = new RegExp(`^(?:${exact.pattern})$`);
        if (!re.test(value)) {
          errors.push(`Valor '${value}' no cumple el patrón XSD oficial: ${exact.pattern}`);
        }
      } catch {
        // Ignore non-JS regex edge cases
      }
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              valid: errors.length === 0,
              type_name: exact.name,
              value,
              constraints: {
                base: exact.base,
                length: exact.length,
                minLength: exact.minLength,
                maxLength: exact.maxLength,
                pattern: exact.pattern,
                enumerations_count: exact.enumerations.length,
              },
              errors,
              source: xsdTypesData.source,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// 11. lookup_verifactu_error
server.tool(
  "lookup_verifactu_error",
  "Busca por código exacto (ej. '4102', '1100', '2000', '3000') o palabra clave en los 247 códigos de error oficiales del servicio SOAP VERI*FACTU (AEAT errores.properties), indicando severidad y acción recomendada.",
  {
    code: z.string().optional().describe("Código numérico de error AEAT (ej. '4102')."),
    query: z.string().optional().describe("Palabra clave en la descripción del error (ej. 'huella', 'certificado', 'NIF', 'cuota')."),
    severity: z
      .enum(["all", "rechazo_envio", "rechazo_registro", "aceptado_con_errores"])
      .optional()
      .default("all")
      .describe("Filtrar por severidad del error."),
  },
  async ({ code, query, severity }) => {
    let matches = verifactuErrorsData.errors;
    if (severity !== "all") {
      matches = matches.filter((e) => e.severity === severity);
    }
    if (code && code.trim().length > 0) {
      const c = code.trim();
      matches = matches.filter((e) => e.code === c || e.code.includes(c));
    }
    if (query && query.trim().length > 0) {
      const q = normalizeText(query.trim());
      matches = matches.filter((e) => normalizeText(`${e.code} ${e.message} ${e.category_label}`).includes(q));
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              source: verifactuErrorsData.source,
              total_catalog_errors: verifactuErrorsData.total_errors,
              total_matches: matches.length,
              returned: Math.min(matches.length, 20),
              errors: matches.slice(0, 20),
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// 12. lookup_spfe_rules_and_services
server.tool(
  "lookup_spfe_rules_and_services",
  "Consulta la Solución Pública de Facturación Electrónica (SPFE / Ley Crea y Crece): los 9 WSDL oficiales, el ciclo de estados de pago/cobro/rechazo/impago (Anexo II UBL) y búsqueda en las 114 reglas de negocio/validación SPFE.",
  {
    query: z.string().optional().describe("Código de regla (ej. 'BR-ES', 'BR-CO') o palabra clave a buscar en las reglas de negocio SPFE."),
    include_lifecycle: z.boolean().optional().default(true).describe("Incluir el ciclo oficial de estados de pago/cobro/rechazo/impago."),
  },
  async ({ query, include_lifecycle }) => {
    let rules = spfeCatalogData.business_rules;
    if (query && query.trim().length > 0) {
      const q = normalizeText(query.trim());
      rules = rules.filter((r) => normalizeText(`${r.code} ${r.source} ${r.description}`).includes(q));
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              source: spfeCatalogData.source,
              standard: spfeCatalogData.standard,
              wsdl_services: spfeCatalogData.wsdl_services,
              payment_status_lifecycle: include_lifecycle ? spfeCatalogData.payment_status_lifecycle : undefined,
              total_rules_matched: rules.length,
              rules: rules.slice(0, 25),
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// 13. get_spfe_ubl_example
server.tool(
  "get_spfe_ubl_example",
  "Devuelve el ejemplo oficial de factura electrónica UBL (factura.xml) publicado por la AEAT para la SPFE junto con los endpoints WSDL asociados.",
  {},
  async () => ({
    content: [
      {
        type: "text",
        text: JSON.stringify(
          {
            source: spfeCatalogData.source,
            standard: spfeCatalogData.standard,
            recommended_wsdls: [
              "SendInvoice.wsdl (envío de factura electrónica UBL)",
              "ValidationInvoice.wsdl (validación previa sintáctica/semántica)",
              "CustomerInvoiceEvents.wsdl (aceptación, rechazo y pago por el cliente)",
              "SupplierInvoiceEvents.wsdl (cobro e impago por el proveedor)",
            ],
            ubl_xml: spfeCatalogData.ubl_example_xml,
          },
          null,
          2
        ),
      },
    ],
  })
);

// 14. onboarding_verifactu
server.tool(
  "onboarding_verifactu",
  "Guía de inicio paso a paso (onboarding) para el agente y el desarrollador: devuelve los requisitos previos, preguntas mínimas de arranque y el orden exacto de tools a usar según el tipo de proyecto.",
  {
    profile: z
      .enum(["saas_erp", "software_propio", "integracion_spfe", "auditoria"])
      .optional()
      .default("saas_erp")
      .describe("Tipo de proyecto: 'saas_erp' (software comercial/multi-cliente), 'software_propio' (ERP interno), 'integracion_spfe' (factura electrónica B2B UBL) o 'auditoria'."),
  },
  async ({ profile }) => {
    const onboarding = {
      profile,
      quick_start_for_agent: [
        "1. Pide al dev solo 4 datos básicos: (a) si es VERI*FACTU, NO VERI*FACTU o dual; (b) si es multi-cliente (multi-OEF); (c) territorio fiscal (IVA/IGIC/IPSI); (d) si además necesita SPFE B2B (UBL).",
        "2. Ejecuta `get_verifactu_deadlines` y `check_sif_architecture` para fijar el alcance y riesgos antes de escribir código.",
        "3. Usa las tools deterministas (`calculate_verifactu_hash`, `generate_verifactu_qr_url`, `validate_invoice_breakdown`, `check_verifactu_xsd_field`) en lugar de calcular hashes o validar reglas de memoria.",
        "4. Cuando haya errores de envío SOAP, consulta `lookup_verifactu_error` con el código exacto AEAT.",
      ],
      prerequisites_for_dev: [
        "Certificado electrónico cualificado de pruebas/producción (o adhesión al Convenio de Colaboración Social 17 si remites en nombre de clientes — FAQ-15).",
        "Acceso al entorno de preproducción de la AEAT (`prewww1.aeat.es` / `prewww2.aeat.es`) para pruebas SOAP y QR.",
        "Definir `IdSistemaInformatico` (2 caracteres, ej. 'VF'), `Version` y `NumeroInstalacion` único por instancia (FAQ-03).",
        "Base de datos con secuencia de numeración inmutable y sin duplicados por obligado tributario (NIF + serie/número + fecha — FAQ-05).",
        "Reloj sincronizado (NTP) con huso horario ISO-8601 (`+01:00` / `+02:00` / Canarias `Z` o `+00:00`) para `FechaHoraHusoGenRegistro`.",
      ],
      step_by_step_roadmap: [
        {
          step: 1,
          title: "Confirmar plazos y modalidad",
          dev_action: "Decidir modalidad VERI*FACTU (recomendada) vs. NO VERI*FACTU (requiere firma XAdES + Registro de Eventos).",
          agent_tool: "get_verifactu_deadlines",
        },
        {
          step: 2,
          title: "Validar arquitectura del software (SIF)",
          dev_action: "Revisar multi-OEF, borradores/proformas, importación y representación.",
          agent_tool: "check_sif_architecture",
        },
        {
          step: 3,
          title: "Diseñar campos XML y desgloses fiscales",
          dev_action: "Mapear facturas a `SuministroInformacion.xsd` y comprobar `ImporteTotal` (sin restar IRPF ni sumar suplidos).",
          agent_tool: "lookup_verifactu_codelist + check_verifactu_xsd_field + validate_invoice_breakdown",
        },
        {
          step: 4,
          title: "Implementar huella SHA-256 encadenada y QR tributario",
          dev_action: "Generar cadena canónica UTF-8, encadenar con huella anterior y pintar QR 30–40mm con leyenda oficial.",
          agent_tool: "calculate_verifactu_hash + generate_verifactu_qr_url",
        },
        {
          step: 5,
          title: "Probar en preproducción y manejar errores/rectificativas",
          dev_action: "Enviar lotes de prueba, gestionar rechazos/subsanaciones y flujo de rectificativas (R1–R5) / anulaciones.",
          agent_tool: "lookup_verifactu_error + resolve_invoice_error_procedure",
        },
        {
          step: 6,
          title: "Cerrar cumplimiento (Declaración Responsable + SPFE opcional)",
          dev_action:
            profile === "integracion_spfe"
              ? "Integrar `SendInvoice.wsdl` / `ValidationInvoice.wsdl` en UBL y estados de cobro/pago del Anexo II."
              : "Incrustar la Declaración Responsable en cada versión del SIF y, si aplica B2B, preparar SPFE (UBL).",
          agent_tool:
            profile === "integracion_spfe"
              ? "lookup_spfe_rules_and_services + get_spfe_ubl_example"
              : "generate_declaracion_responsable + lookup_spfe_rules_and_services",
        },
      ],
      next_recommended_prompt:
        "Empieza ejecutando `check_sif_architecture` con los datos de mi proyecto o pégame una factura de ejemplo para validar hash, QR e ImporteTotal.",
    };

    return {
      content: [{ type: "text", text: JSON.stringify(onboarding, null, 2) }],
    };
  }
);

// MCP Resources
server.resource(
  "verifactu-faqs-catalog",
  "verifactu://faqs/catalog",
  async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(
          {
            source: faqsData.source,
            version: faqsData.version,
            date: faqsData.date,
            total_faqs: faqsData.total_faqs,
            faqs: faqsData.faqs.map((f) => ({
              id: f.id,
              number: f.number,
              category: f.category,
              title: f.title,
            })),
          },
          null,
          2
        ),
      },
    ],
  })
);

server.resource(
  "verifactu-faq-by-number",
  new ResourceTemplate("verifactu://faqs/{number}", { list: undefined }),
  async (uri, { number }) => {
    const num = Number(number);
    const faq = faqsData.faqs.find((f) => f.number === num);
    if (!faq) {
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/plain",
            text: `FAQ ${number} no encontrada (rango válido: 1..${faqsData.total_faqs}).`,
          },
        ],
      };
    }
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: "text/markdown",
          text: `# ${faq.id}: ${faq.title}\n\n- **Categoría:** \`${faq.category}\`\n- **Fuente:** ${faqsData.source} (v${faqsData.version}, ${faqsData.date})\n\n${faq.content}\n`,
        },
      ],
    };
  }
);

server.resource(
  "verifactu-deadlines",
  "verifactu://deadlines",
  async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(getVerifactuDeadlines(), null, 2),
      },
    ],
  })
);

server.resource(
  "verifactu-specs-hash-and-qr",
  "verifactu://specs/hash-and-qr",
  async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: "text/markdown",
        text: `# Especificaciones técnicas rápidas VERI*FACTU (Huella SHA-256 y QR)

## 1. Huella SHA-256 — Registro de Alta
Concatenación exacta (UTF-8, sin espacios adicionales):
\`\`\`
IDEmisorFactura=<NIF>&NumSerieFactura=<NUM>&FechaExpedicionFactura=<DD-MM-YYYY>&TipoFactura=<F1|F2|R1..R5|F3>&CuotaTotal=<0.00>&ImporteTotal=<0.00>&Huella=<HUELLA_ANTERIOR_O_VACIO>&FechaHoraHusoGenRegistro=<ISO8601_CON_HUSO>
\`\`\`
Hash: **SHA-256 hexadecimal en mayúsculas (64 caracteres)**.

## 2. Huella SHA-256 — Registro de Anulación
\`\`\`
IDEmisorFacturaAnulada=<NIF>&NumSerieFacturaAnulada=<NUM>&FechaExpedicionFacturaAnulada=<DD-MM-YYYY>&Huella=<HUELLA_ANTERIOR_O_VACIO>&FechaHoraHusoGenRegistro=<ISO8601_CON_HUSO>
\`\`\`

## 3. URL del Código QR tributario
- **Producción VERI*FACTU:** \`https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQR?nif=...&numserie=...&fecha=DD-MM-YYYY&importe=0.00\`
- **Preproducción VERI*FACTU:** \`https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR?nif=...&numserie=...&fecha=DD-MM-YYYY&importe=0.00\`
- **NO VERI*FACTU:** sustituir \`ValidarQR\` por \`ValidarQRNoVerifactu\`.
`,
      },
    ],
  })
);

server.resource(
  "verifactu-xsd-types",
  "verifactu://xsd/types",
  async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(
          {
            source: xsdTypesData.source,
            total_simple_types: xsdTypesData.total_simple_types,
            type_names: Object.keys(xsdTypesData.types).sort(),
          },
          null,
          2
        ),
      },
    ],
  })
);

server.resource(
  "verifactu-errors-catalog",
  "verifactu://errors/catalog",
  async (uri) => {
    const bySeverity = {
      rechazo_envio: verifactuErrorsData.errors.filter((e) => e.severity === "rechazo_envio").length,
      rechazo_registro: verifactuErrorsData.errors.filter((e) => e.severity === "rechazo_registro").length,
      aceptado_con_errores: verifactuErrorsData.errors.filter((e) => e.severity === "aceptado_con_errores").length,
    };
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(
            {
              source: verifactuErrorsData.source,
              total_errors: verifactuErrorsData.total_errors,
              counts_by_severity: bySeverity,
              sample_codes: verifactuErrorsData.errors.slice(0, 15),
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

server.resource(
  "verifactu-spfe-overview",
  "verifactu://spfe/overview",
  async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(
          {
            source: spfeCatalogData.source,
            url: spfeCatalogData.url,
            standard: spfeCatalogData.standard,
            wsdl_services: spfeCatalogData.wsdl_services,
            payment_status_lifecycle: spfeCatalogData.payment_status_lifecycle,
            total_rules_extracted: spfeCatalogData.total_rules_extracted,
          },
          null,
          2
        ),
      },
    ],
  })
);

server.resource(
  "verifactu-specs-xades-and-events",
  "verifactu://specs/xades-and-events",
  async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: "text/markdown",
        text: `# Firma Electrónica XAdES y Registro de Eventos (SIF NO VERI*FACTU)

> Fuente oficial: AEAT \`EspecTecGenerFirmaElectRfact.pdf\` + OM HAC/1177/2024 Art. 14 y Anexo.

## 1. Cuándo es obligatoria la firma XAdES
- **SIF VERI*FACTU:** **NO** requiere firma electrónica XAdES de cada registro de facturación ni Registro de Eventos (la remisión autenticada en tiempo real a la AEAT sustituye la firma local).
- **SIF NO VERI*FACTU:** **SÍ** es obligatoria en cada \`RegistroAlta\`, \`RegistroAnulacion\` y \`RegistroEvento\`.

## 2. Perfil técnico oficial XAdES
- **Formato:** \`XAdES Enveloped signature\` conforme a **ETSI EN 319 132**.
- **Clase:** **XAdES-EPES** (opcionalmente **XAdES-T** si se añade sellado de tiempo TSA).
- **Política de firma AGE:** \`https://sede.administracion.gob.es/politica_de_firma_anexo_1.pdf\`
- **OID de política:** \`urn:oid:2.16.724.1.3.1.1.2.1.9\`
- **Algoritmo de hash del registro:** **SHA-256** (SHA-1 solo aplica al digest de la propia política AGE si lo requiere dicha política).
- **Certificado:** Certificado electrónico cualificado en vigor y no revocado.

## 3. Huella SHA-256 del Registro de Evento (\`RegistroEvento\`)
Concatenación exacta UTF-8 (usar \`calculate_verifactu_hash\` con \`record_type: "evento"\`):
\`\`\`
NIF=<NIFProductor>&IdSistemaInformatico=<IdSIF>&Version=<Ver>&NumeroInstalacion=<NumInst>&NIF=<NIFObligadoEmision>&TipoEvento=<01..11|90>&HuellaEvento=<HuellaAnteriorOVacio>&FechaHoraHusoGenEvento=<ISO8601ConHuso>
\`\`\`
*(Si el productor no tiene NIF español, sustituir el primer \`NIF=\` por \`ID=<IDOtro>\`.)*

## 4. Tipos de evento habituales (\`TipoEvento\`)
- \`01\`: Inicio de funcionamiento del SIF como NO VERI*FACTU.
- \`02\`: Fin de funcionamiento del SIF como NO VERI*FACTU.
- \`03\`: Lanzamiento de proceso de detección de anomalías en registros de facturación.
- \`04\`: Detección de anomalías en la integridad/inmutabilidad/trazabilidad de RF.
- \`05\`: Lanzamiento de proceso de detección de anomalías en registros de evento.
- \`06\`: Detección de anomalías en registros de evento.
- \`07\`: Restauración de copia de seguridad.
- \`08\`: Exportación de registros de facturación generados en un periodo.
- \`09\`: Exportación de registros de eventos generados en un periodo.
- \`10\`: Registro resumen de eventos (al menos cada 6 horas de funcionamiento).
- \`90\`: Otros tipos de eventos a registrar.
`,
      },
    ],
  })
);

server.resource(
  "verifactu-onboarding",
  "verifactu://onboarding",
  async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: "text/markdown",
        text: `# Onboarding rápido VERI*FACTU + SPFE (para Agentes y Devs)

## Qué necesita el desarrollador antes de empezar
1. **Certificado electrónico cualificado** (o Convenio de Colaboración Social 17 si remite por clientes).
2. **Identificador de SIF** (\`IdSistemaInformatico\` de 2 caracteres + \`Version\` + \`NumeroInstalacion\`).
3. **Numeración sin duplicados** por obligado tributario (NIF + serie/número + fecha).
4. **Reloj sincronizado (NTP)** con huso horario ISO-8601 (\`+01:00\` / \`+02:00\`).

## Orden recomendado de tools para el agente
1. \`onboarding_verifactu\` → Checklist personalizado según tipo de proyecto.
2. \`get_verifactu_deadlines\` → Confirmar fechas límite (obligatoriedad 06/10/2028).
3. \`check_sif_architecture\` → Detectar riesgos de arquitectura (multi-OEF, borradores, importación).
4. \`lookup_verifactu_codelist\` + \`check_verifactu_xsd_field\` → Validar campos contra \`SuministroInformacion.xsd\`.
5. \`validate_invoice_breakdown\` + \`calculate_verifactu_hash\` + \`generate_verifactu_qr_url\` → Verificar cálculos, huella SHA-256 y QR.
6. \`lookup_verifactu_error\` + \`resolve_invoice_error_procedure\` → Depurar errores SOAP y rectificativas.
7. \`generate_declaracion_responsable\` → Generar la Declaración Responsable del SIF.
8. \`lookup_spfe_rules_and_services\` + \`get_spfe_ubl_example\` → Añadir factura electrónica B2B (SPFE UBL).
`,
      },
    ],
  })
);

// MCP Prompts
server.prompt(
  "empezar-con-verifactu",
  "Onboarding guiado paso a paso para arrancar una integración de VERI*FACTU / SPFE desde cero.",
  {
    profile: z
      .enum(["saas_erp", "software_propio", "integracion_spfe", "auditoria"])
      .optional()
      .describe("Tipo de proyecto a iniciar."),
  },
  ({ profile }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Quiero empezar a implementar VERI*FACTU${profile ? ` (perfil: ${profile})` : ""}. Ejecuta primero \`onboarding_verifactu\`, dime de forma clara y ordenada qué requisitos previos necesito tener listos y hazme las 4 preguntas mínimas para arrancar el Paso 1.`,
        },
      },
    ],
  })
);
server.prompt(
  "auditar-sif-verifactu",
  "Flujo guiado para auditar un repositorio de software de facturación contra RD 1007/2023, OM HAC/1177/2024 y las 27 FAQs oficiales de la AEAT.",
  {
    project_description: z.string().optional().describe("Breve descripción del ERP/SaaS de facturación a auditar."),
  },
  ({ project_description }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Audita este sistema de facturación frente a VERI*FACTU (RD 1007/2023, OM HAC/1177/2024 y FAQs AEAT v1.4).${
            project_description ? `\n\nContexto del proyecto: ${project_description}` : ""
          }\n\nSigue estos pasos usando las tools de verifactu-mcp:\n1. Consulta los plazos vigentes con \`get_verifactu_deadlines\`.\n2. Evalúa la arquitectura con \`check_sif_architecture\`.\n3. Revisa si hay borradores, importación, rectificativas o multi-OEF usando \`search_verifactu_faqs\`.\n4. Comprueba el cálculo de \`ImporteTotal\`, huella SHA-256 y URL QR con las tools deterministas.\n5. Propón un plan de remediación priorizado y genera el borrador de Declaración Responsable con \`generate_declaracion_responsable\`.`,
        },
      },
    ],
  })
);

server.prompt(
  "validar-encadenamiento-y-qr",
  "Verifica de forma determinista el encadenamiento SHA-256 de una secuencia de facturas y sus URLs de QR tributario.",
  {},
  () => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: "Pídeme los datos de 1 o varias facturas consecutivas (emisor, serie/número, fecha DD-MM-YYYY, tipo, cuota, importe total y timestamp ISO-8601 con huso horario) y valida con `calculate_verifactu_hash`, `validate_invoice_breakdown` y `generate_verifactu_qr_url` que el encadenamiento SHA-256, los importes y los QR cumplen exactamente con OM HAC/1177/2024.",
        },
      },
    ],
  })
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Fatal error in verifactu-mcp:", err);
  process.exit(1);
});

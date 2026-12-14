import { createHash } from "node:crypto";

export interface VerifactuDeadlines {
  version: string;
  updated_at: string;
  summary: string;
  milestones: Array<{
    date: string;
    label: string;
    regulation: string;
    applies_to: string;
    status: "vigente" | "en_produccion" | "pendiente";
  }>;
  retention: {
    verifactu_records: string;
    no_verifactu_records: string;
    event_logs: string;
  };
  official_portal: string;
}

export function getVerifactuDeadlines(): VerifactuDeadlines {
  return {
    version: "1.4",
    updated_at: "2026-12-14",
    summary:
      "Los servicios VERI*FACTU de la AEAT están en producción desde el 23/04/2025 para adhesión voluntaria. Tras el RD-ley 43/2026, de 24 de noviembre, el uso obligatorio de sistemas adaptados al RD 1007/2023 (RRSIF) para los obligados tributarios (OEF) se fija en el 06/10/2028.",
    milestones: [
      {
        date: "2023-12-06",
        label: "Aprobación del RRSIF (RD 1007/2023)",
        regulation: "Real Decreto 1007/2023, de 5 de diciembre",
        applies_to: "Marco general de Sistemas Informáticos de Facturación (SIF)",
        status: "vigente",
      },
      {
        date: "2024-10-28",
        label: "Publicación de la Orden Ministerial técnica",
        regulation: "Orden HAC/1177/2024, de 17 de octubre",
        applies_to: "Especificaciones técnicas de huella, QR, XML, registro de eventos y declaración responsable",
        status: "vigente",
      },
      {
        date: "2025-04-23",
        label: "Puesta en producción de los servicios VERI*FACTU de la AEAT",
        regulation: "AEAT (FAQ-01 v1.4)",
        applies_to: "Remisión voluntaria de RF, cotejo de QR tributario y consulta de datos",
        status: "en_produccion",
      },
      {
        date: "2025-07-29",
        label: "Plazo de adaptación para fabricantes y comercializadores de SIF (9 meses tras OM HAC/1177/2024)",
        regulation: "Disposición final 4ª RD 1007/2023 (mod. RD 254/2025)",
        applies_to: "Productores y comercializadores de software de facturación (Art. 3.2 RRSIF)",
        status: "vigente",
      },
      {
        date: "2028-10-06",
        label: "Uso obligatorio definitivo de SIF adaptados al RRSIF",
        regulation: "Real Decreto-ley 43/2026, de 24 de noviembre (FAQ-01 v1.4)",
        applies_to: "Empresarios y profesionales obligados a emitir facturas (OEF) sujetos al RRSIF",
        status: "pendiente",
      },
    ],
    retention: {
      verifactu_records:
        "En modalidad VERI*FACTU la conservación de los registros remitidos recae en la AEAT, sin perjuicio de la obligación general de conservar facturas y libros registro (4 años de prescripción tributaria, LGT; 6 años Código de Comercio). Ver FAQ-12.",
      no_verifactu_records:
        "En modalidad NO VERI*FACTU el obligado tributario debe conservar íntegros los registros de facturación firmados y encadenados durante el plazo legal de prescripción (mínimo 4 años fiscales) y responder a requerimientos de la AEAT (FAQ-17).",
      event_logs:
        "Los SIF en modalidad NO VERI*FACTU deben generar y conservar un Registro de Eventos encadenado y firmado (arranque, parada, anomalías, exportación, resumen cada 6h).",
    },
    official_portal:
      "https://sede.agenciatributaria.gob.es/Sede/iva/sistemas-informaticos-facturacion-verifactu.html",
  };
}

export interface AltaHashInput {
  record_type: "alta";
  id_emisor_factura: string;
  num_serie_factura: string;
  fecha_expedicion_factura: string; // DD-MM-YYYY
  tipo_factura: string; // F1, F2, R1..R5, F3
  cuota_total: string;
  importe_total: string;
  huella_anterior?: string;
  fecha_hora_huso_gen_registro: string; // ISO-8601 con huso horario, ej. 2026-12-14T23:30:00+01:00
}

export interface AnulacionHashInput {
  record_type: "anulacion";
  id_emisor_factura: string;
  num_serie_factura: string;
  fecha_expedicion_factura: string; // DD-MM-YYYY
  huella_anterior?: string;
  fecha_hora_huso_gen_registro: string;
}

export interface EventoHashInput {
  record_type: "evento";
  nif_productor?: string;
  id_otro_productor?: string;
  id_sistema_informatico: string;
  version: string;
  numero_instalacion: string;
  nif_obligado_emision: string;
  tipo_evento: string; // 01..11, 90
  huella_evento_anterior?: string;
  fecha_hora_huso_gen_evento: string;
}

export type HashInput = AltaHashInput | AnulacionHashInput | EventoHashInput;

const DATE_DD_MM_YYYY = /^\d{2}-\d{2}-\d{4}$/;
const ISO_WITH_TZ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:[+-]\d{2}:\d{2}|Z)$/;
const DECIMAL_RE = /^-?\d+(?:\.\d{1,2})?$/;

export function calculateVerifactuHash(input: HashInput, expectedHash?: string) {
  const warnings: string[] = [];

  let canonicalString = "";
  let prevHash = "";

  if (input.record_type === "evento") {
    const nifProd = (input.nif_productor ?? "").trim().toUpperCase();
    const idOtroProd = (input.id_otro_productor ?? "").trim();
    const idSif = input.id_sistema_informatico.trim();
    const ver = input.version.trim();
    const numInst = input.numero_instalacion.trim();
    const nifOblig = input.nif_obligado_emision.trim().toUpperCase();
    const tipoEv = input.tipo_evento.trim();
    prevHash = (input.huella_evento_anterior ?? "").trim().toUpperCase();
    const ts = input.fecha_hora_huso_gen_evento.trim();

    if (!nifProd && !idOtroProd) {
      warnings.push("Debe informarse nif_productor o id_otro_productor del SistemaInformatico.");
    }
    if (!ISO_WITH_TZ.test(ts)) {
      warnings.push(
        `FechaHoraHusoGenEvento ('${ts}') debe usar ISO-8601 con huso horario (ej. 2026-12-14T23:30:00+01:00).`
      );
    }
    if (prevHash && !/^[A-F0-9]{64}$/.test(prevHash)) {
      warnings.push(
        "huella_evento_anterior no tiene formato SHA-256 hexadecimal de 64 caracteres en mayúsculas."
      );
    }

    const parts: string[] = [];
    if (nifProd) parts.push(`NIF=${nifProd}`);
    else parts.push(`ID=${idOtroProd}`);
    parts.push(
      `IdSistemaInformatico=${idSif}`,
      `Version=${ver}`,
      `NumeroInstalacion=${numInst}`,
      `NIF=${nifOblig}`,
      `TipoEvento=${tipoEv}`,
      `HuellaEvento=${prevHash}`,
      `FechaHoraHusoGenEvento=${ts}`
    );
    canonicalString = parts.join("&");
  } else {
    const nif = input.id_emisor_factura.trim().toUpperCase();
    const numSerie = input.num_serie_factura.trim();
    const fechaExp = input.fecha_expedicion_factura.trim();
    prevHash = (input.huella_anterior ?? "").trim().toUpperCase();
    const ts = input.fecha_hora_huso_gen_registro.trim();

    if (!DATE_DD_MM_YYYY.test(fechaExp)) {
      warnings.push(
        `FechaExpedicionFactura ('${fechaExp}') debe usar formato DD-MM-YYYY según la especificación AEAT.`
      );
    }
    if (!ISO_WITH_TZ.test(ts)) {
      warnings.push(
        `FechaHoraHusoGenRegistro ('${ts}') debe usar ISO-8601 con huso horario (ej. 2026-12-14T23:30:00+01:00).`
      );
    }
    if (prevHash && !/^[A-F0-9]{64}$/.test(prevHash)) {
      warnings.push(
        "huella_anterior no tiene formato SHA-256 hexadecimal de 64 caracteres en mayúsculas."
      );
    }

    if (input.record_type === "alta") {
      const tipo = input.tipo_factura.trim().toUpperCase();
      const cuota = input.cuota_total.trim();
      const importe = input.importe_total.trim();
      if (!DECIMAL_RE.test(cuota)) {
        warnings.push(`CuotaTotal ('${cuota}') debe ser numérico con punto decimal y hasta 2 decimales.`);
      }
      if (!DECIMAL_RE.test(importe)) {
        warnings.push(`ImporteTotal ('${importe}') debe ser numérico con punto decimal y hasta 2 decimales.`);
      }
      canonicalString = [
        `IDEmisorFactura=${nif}`,
        `NumSerieFactura=${numSerie}`,
        `FechaExpedicionFactura=${fechaExp}`,
        `TipoFactura=${tipo}`,
        `CuotaTotal=${cuota}`,
        `ImporteTotal=${importe}`,
        `Huella=${prevHash}`,
        `FechaHoraHusoGenRegistro=${ts}`,
      ].join("&");
    } else {
      canonicalString = [
        `IDEmisorFacturaAnulada=${nif}`,
        `NumSerieFacturaAnulada=${numSerie}`,
        `FechaExpedicionFacturaAnulada=${fechaExp}`,
        `Huella=${prevHash}`,
        `FechaHoraHusoGenRegistro=${ts}`,
      ].join("&");
    }
  }

  const hash = createHash("sha256").update(canonicalString, "utf8").digest("hex").toUpperCase();
  const matchesExpected = expectedHash
    ? hash === expectedHash.trim().toUpperCase()
    : undefined;

  return {
    record_type: input.record_type,
    is_first_record_in_chain: prevHash.length === 0,
    algorithm: "SHA-256 (UTF-8, HEX uppercase)",
    canonical_string: canonicalString,
    huella: hash,
    expected_match: matchesExpected,
    warnings,
    spec_reference:
      "OM HAC/1177/2024 Art. 13 + Documento técnico AEAT 'Detalle de las especificaciones técnicas para generación de la huella o hash de los registros de facturación' + FAQ-14.",
  };
}

export interface QrUrlInput {
  nif: string;
  numserie: string;
  fecha: string; // DD-MM-YYYY
  importe: string;
  environment?: "production" | "preproduction";
  mode?: "verifactu" | "no_verifactu";
}

export function generateVerifactuQrUrl(input: QrUrlInput) {
  const env = input.environment ?? "production";
  const mode = input.mode ?? "verifactu";
  const warnings: string[] = [];

  const nif = input.nif.trim().toUpperCase();
  const numserie = input.numserie.trim();
  const fecha = input.fecha.trim();
  const importe = input.importe.trim();

  if (nif.length !== 9) {
    warnings.push(`El NIF '${nif}' normalmente debe tener 9 caracteres.`);
  }
  if (numserie.length === 0 || numserie.length > 60) {
    warnings.push("numserie debe tener entre 1 y 60 caracteres ASCII imprimibles.");
  }
  if (!DATE_DD_MM_YYYY.test(fecha)) {
    warnings.push(`fecha ('${fecha}') debe tener formato DD-MM-YYYY.`);
  }
  if (!DECIMAL_RE.test(importe)) {
    warnings.push(`importe ('${importe}') debe usar punto decimal (ej. 121.00).`);
  }

  const baseHost =
    env === "production"
      ? "https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT"
      : "https://prewww2.aeat.es/wlpl/TIKE-CONT";
  const endpoint = mode === "verifactu" ? "ValidarQR" : "ValidarQRNoVerifactu";

  const params = new URLSearchParams({
    nif,
    numserie,
    fecha,
    importe,
  });

  const url = `${baseHost}/${endpoint}?${params.toString()}`;
  const legend =
    mode === "verifactu"
      ? "QR tributario + leyenda obligatoria 'Factura verificable en la sede electrónica de la AEAT' o 'VERI*FACTU'"
      : "QR tributario (sin leyenda VERI*FACTU; prohibido mostrar 'VERI*FACTU' si el SIF no remite en tiempo real)";

  return {
    environment: env,
    mode,
    qr_url: url,
    url_length: url.length,
    recommended_qr_size_mm: "30x30 mm a 40x40 mm (corrección de error nivel M, ISO/IEC 18004)",
    required_invoice_legend: legend,
    warnings,
    spec_reference: "OM HAC/1177/2024 Arts. 20–21 + FAQ-01 / FAQ-04.",
  };
}

export interface SifArchitectureInput {
  mode: "verifactu" | "no_verifactu" | "dual";
  multi_tenant: boolean;
  multi_component: boolean;
  customizable_by_client: boolean;
  imports_external_invoices: boolean;
  uses_drafts_or_proformas: boolean;
  submits_on_behalf_of_clients: boolean;
}

export function checkSifArchitecture(input: SifArchitectureInput) {
  const obligations: string[] = [];
  const risks: string[] = [];
  const relatedFaqs: string[] = ["FAQ-02", "FAQ-03", "FAQ-04", "FAQ-13"];

  obligations.push(
    "Asignar un IdSistemaInformatico (2 caracteres) + Version + NumeroInstalacion único por cada instancia/instalación operativa del SIF (FAQ-03)."
  );
  obligations.push(
    "Garantizar la prohibición de numeración duplicada por obligado tributario (NIF emisor + serie/número + fecha) y validar el encadenamiento SHA-256 de forma automática (FAQ-05, FAQ-14)."
  );
  obligations.push(
    "Incluir la Declaración Responsable accesible dentro del propio SIF (Art. 13 RD 1007/2023, FAQ-02, FAQ-13)."
  );

  if (input.mode === "no_verifactu" || input.mode === "dual") {
    obligations.push(
      "Implementar firma electrónica XAdES de los registros de facturación y Registro de Eventos encadenado/firmado (arranque, parada, anomalías, resumen 6h), además de exportación para requerimientos AEAT (FAQ-17)."
    );
    relatedFaqs.push("FAQ-17");
  }

  if (input.multi_tenant) {
    obligations.push(
      "Separar estrictamente las cadenas de encadenamiento (huella anterior) por cada Obligado a Expedir Factura (OEF) y garantizar el aislamiento de visualización entre usuarios (FAQ-03, FAQ-06)."
    );
    relatedFaqs.push("FAQ-06");
  }

  if (input.multi_component) {
    obligations.push(
      "Si el SIF combina un módulo de introducción/expedición y otro de remisión/encadenamiento, coordinar las Declaraciones Responsables de cada componente o certificar el conjunto de forma explícita (FAQ-04, FAQ-07)."
    );
    risks.push(
      "Riesgo de desincronización o duplicidad de numeración si varios componentes/TPVs emiten facturas sin secuenciador centralizado o series diferenciadas (FAQ-04, FAQ-05)."
    );
    relatedFaqs.push("FAQ-05", "FAQ-07");
  }

  if (input.customizable_by_client) {
    risks.push(
      "Cualquier personalización que altere el núcleo de generación, encadenamiento, QR o remisión exige nueva Declaración Responsable por quien realice la modificación (FAQ-08, FAQ-13)."
    );
    relatedFaqs.push("FAQ-08");
  }

  if (input.imports_external_invoices) {
    risks.push(
      "La importación de facturas emitidas en otro sistema NO debe duplicar registros ya generados por el SIF origen; delimitar si se importan solo datos contables o si este SIF asume la expedición (FAQ-09)."
    );
    relatedFaqs.push("FAQ-09");
  }

  if (input.uses_drafts_or_proformas) {
    obligations.push(
      "Los borradores, pre-facturas, proformas y albaranes NO generan Registro de Facturación ni QR tributario; deben distinguirse claramente de la factura definitiva para no inducir a error (FAQ-10)."
    );
    relatedFaqs.push("FAQ-10");
  }

  if (input.submits_on_behalf_of_clients) {
    obligations.push(
      "Para remitir RF en nombre de clientes (OEF), la empresa de software debe actuar mediante apoderamiento registrado en la AEAT o adherirse al Convenio de Colaboración Social (Colaborador Social / Convenio 17) (FAQ-15)."
    );
    relatedFaqs.push("FAQ-15");
  }

  return {
    architecture_profile: input,
    obligations,
    key_risks: risks,
    related_faqs: [...new Set(relatedFaqs)].sort(),
  };
}

export type ErrorScenario =
  | "importe_o_base_incorrecta"
  | "destinatario_incorrecto"
  | "factura_emitida_por_error_no_realizada"
  | "error_tecnico_datos_no_fiscales_o_subsanacion"
  | "rappel_descuento_posterior"
  | "sustitucion_factura_simplificada"
  | "borrador_o_proforma_con_error";

export function resolveInvoiceErrorProcedure(scenario: ErrorScenario, alreadySentToAeat: boolean) {
  switch (scenario) {
    case "borrador_o_proforma_con_error":
      return {
        scenario,
        recommended_action: "Modificar o eliminar libremente antes de expedir la factura definitiva.",
        register_type: "NINGUNO (no existe Registro de Facturación todavía)",
        explanation:
          "Los borradores, pre-facturas y proformas no son facturas expedidas ni generan RF encadenado ni QR tributario.",
        related_faqs: ["FAQ-10"],
      };
    case "importe_o_base_incorrecta":
      return {
        scenario,
        recommended_action: "Emitir Factura Rectificativa (R1–R5) por sustitución o por diferencias.",
        register_type: "RegistroFacturacionAlta (TipoFactura R1, R2, R3, R4 o R5)",
        explanation:
          "Una vez expedida la factura con error en base imponible, tipo impositivo o cuota, nunca se borra ni se reescribe el RF original: se expide una factura rectificativa conforme al Reglamento de Facturación (RD 1619/2006).",
        already_sent_note: alreadySentToAeat
          ? "Al estar ya remitida a la AEAT, el RF de alta rectificativa quedará encadenado detrás del último RF."
          : "Incluso si aún no se ha remitido, el RF original ya está encadenado; procede rectificativa.",
        related_faqs: ["FAQ-16"],
      };
    case "destinatario_incorrecto":
      return {
        scenario,
        recommended_action: "Emitir Factura Rectificativa (habitualmente R1/R4 por sustitución) o anulación + nueva emisión solo si la factura nunca llegó a expedirse al destinatario.",
        register_type: "RegistroFacturacionAlta rectificativo (preferente si ya se expidió)",
        explanation:
          "Si la factura ya fue expedida/entregada al cliente, debe rectificarse con factura rectificativa. El Registro de Anulación se reserva para facturas expedidas por error cuya operación no existió o que nunca debieron emitirse.",
        related_faqs: ["FAQ-16"],
      };
    case "factura_emitida_por_error_no_realizada":
      return {
        scenario,
        recommended_action: "Generar Registro de Facturación de Anulación.",
        register_type: "RegistroFacturacionAnulacion",
        explanation:
          "Cuando se genera un RF de alta por error material (p. ej. operación inexistente o factura generada accidentalmente que no se entrega), se genera un Registro de Anulación encadenado que deja constancia de la anulación sin borrar el RF original.",
        related_faqs: ["FAQ-16"],
      };
    case "error_tecnico_datos_no_fiscales_o_subsanacion":
      return {
        scenario,
        recommended_action: "Enviar Registro de Facturación de Alta marcado con Subsanacion='S' (y RechazoPrevio='S'/'X' si fue rechazado por la AEAT).",
        register_type: "RegistroFacturacionAlta (Subsanacion='S')",
        explanation:
          "La subsanación corrige errores en el registro enviado a la AEAT (por ejemplo, claves de régimen, campos informáticos o rechazos previos de validación) cuando la factura expedida al cliente es correcta y no requiere nueva factura rectificativa.",
        related_faqs: ["FAQ-16"],
      };
    case "rappel_descuento_posterior":
      return {
        scenario,
        recommended_action: "Emitir Factura Rectificativa (R1/R4) reflejando el rappel o descuento por volumen.",
        register_type: "RegistroFacturacionAlta (TipoFactura rectificativa)",
        explanation:
          "Los rappels y descuentos concedidos con posterioridad al devengo modifican la base imponible y deben documentarse mediante factura rectificativa conforme al art. 15 del Reglamento de Facturación.",
        related_faqs: ["FAQ-18", "FAQ-16"],
      };
    case "sustitucion_factura_simplificada":
      return {
        scenario,
        recommended_action: "Emitir Factura Completa en sustitución de simplificadas (TipoFactura='F3') referenciando las F2 sustituidas.",
        register_type: "RegistroFacturacionAlta (TipoFactura='F3' + FacturasSustituidas)",
        explanation:
          "Las facturas expedidas en sustitución de facturas simplificadas previamente registradas se declaran con TipoFactura F3 sin anular las F2 originales, evitando duplicidad de ingresos.",
        related_faqs: ["FAQ-26"],
      };
  }
}

export interface InvoiceBreakdownInput {
  tax_territory: "peninsula_baleares_iva" | "canarias_igic" | "ceuta_melilla_ipsi";
  lines: Array<{
    base_imponible: number;
    tipo_impositivo: number;
    cuota_repercutida: number;
    recargo_equivalencia?: number;
  }>;
  retencion_irpf?: number;
  suplidos?: number;
  declared_cuota_total: number;
  declared_importe_total: number;
  criterio_caja?: boolean;
}

export function validateInvoiceBreakdown(input: InvoiceBreakdownInput) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const relatedFaqs: string[] = ["FAQ-19", "FAQ-25"];

  let sumBase = 0;
  let sumCuota = 0;
  let sumRecargo = 0;

  input.lines.forEach((line, idx) => {
    sumBase += line.base_imponible;
    sumCuota += line.cuota_repercutida;
    sumRecargo += line.recargo_equivalencia ?? 0;

    const expectedCuota = Number(((line.base_imponible * line.tipo_impositivo) / 100).toFixed(2));
    if (Math.abs(expectedCuota - line.cuota_repercutida) > 0.02) {
      errors.push(
        `Línea ${idx + 1}: cuota_repercutida (${line.cuota_repercutida}) difiere del cálculo base*tipo (${expectedCuota}).`
      );
    }
  });

  const computedCuotaTotal = Number((sumCuota + sumRecargo).toFixed(2));
  // Per FAQ-19: ImporteTotal = Base + Cuota + Recargo (NO se restan retenciones IRPF ni se suman suplidos)
  const computedImporteTotal = Number((sumBase + computedCuotaTotal).toFixed(2));

  if (Math.abs(computedCuotaTotal - input.declared_cuota_total) > 0.02) {
    errors.push(
      `CuotaTotal declarada (${input.declared_cuota_total}) no coincide con la suma de cuotas+recargos (${computedCuotaTotal}).`
    );
  }

  if (Math.abs(computedImporteTotal - input.declared_importe_total) > 0.02) {
    errors.push(
      `ImporteTotal declarado (${input.declared_importe_total}) no coincide con Base + CuotaTotal (${computedImporteTotal}). Recuerda (FAQ-19): en VERI*FACTU el ImporteTotal NO descuenta retenciones de IRPF ni incluye suplidos.`
    );
  }

  if ((input.retencion_irpf ?? 0) > 0) {
    warnings.push(
      "Retención IRPF detectada: debe figurar en la factura al cliente, pero NO se resta del campo ImporteTotal del Registro de Facturación (FAQ-19)."
    );
  }
  if ((input.suplidos ?? 0) > 0) {
    warnings.push(
      "Suplidos detectados: los gastos suplidos quedan fuera de la base imponible y del ImporteTotal del RF (FAQ-19 / FAQ-22)."
    );
  }

  let impuestoCode = "01 (IVA)";
  if (input.tax_territory === "canarias_igic") {
    impuestoCode = "03 (IGIC)";
    relatedFaqs.push("FAQ-22", "FAQ-24");
    warnings.push(
      "Operación en Canarias (IGIC): usar código de impuesto 03 y consultar las causas de exención L10 SII-IGIC (FAQ-22, FAQ-24)."
    );
  } else if (input.tax_territory === "ceuta_melilla_ipsi") {
    impuestoCode = "02 (IPSI)";
    warnings.push("Operación en Ceuta/Melilla (IPSI): usar código de impuesto 02 (FAQ-25).");
  }

  if (input.criterio_caja) {
    relatedFaqs.push("FAQ-23");
    warnings.push(
      "Régimen Especial del Criterio de Caja (RECC): indicar ClaveRegimen='07' en el desglose; el RF se remite al expedir la factura aunque el devengo del IVA se difiera al cobro (FAQ-23)."
    );
  }

  return {
    valid: errors.length === 0,
    impuesto_code: impuestoCode,
    computed: {
      base_total: Number(sumBase.toFixed(2)),
      cuota_total: computedCuotaTotal,
      importe_total_rf: computedImporteTotal,
      liquido_a_pagar_factura_estimado: Number(
        (computedImporteTotal - (input.retencion_irpf ?? 0) + (input.suplidos ?? 0)).toFixed(2)
      ),
    },
    errors,
    warnings,
    related_faqs: [...new Set(relatedFaqs)].sort(),
  };
}

export interface DeclaracionResponsableInput {
  producer_name: string;
  producer_nif: string;
  producer_address: string;
  sif_name: string;
  sif_id: string; // 2 chars
  sif_version: string;
  only_verifactu: boolean;
  multi_ot: boolean;
  signature_place: string;
  signature_date?: string;
}

export function generateDeclaracionResponsable(input: DeclaracionResponsableInput): string {
  const date = input.signature_date ?? new Date().toISOString().slice(0, 10);
  const modeText = input.only_verifactu
    ? "SÍ (opera exclusivamente como sistema VERI*FACTU)"
    : "NO (admite funcionamiento en modalidad NO VERI*FACTU y/o dual)";
  const multiOtText = input.multi_ot
    ? "SÍ (permite gestionar la facturación de múltiples obligados tributarios con cadenas independientes)"
    : "NO (monousuario / único obligado tributario por instalación)";

  return `# Declaración Responsable del Sistema Informático de Facturación (SIF)

> Conforme al **artículo 13 del Real Decreto 1007/2023, de 5 de diciembre** (RRSIF) y al **artículo 15 de la Orden HAC/1177/2024, de 17 de octubre**.

## 1. Identificación del Sistema Informático de Facturación (SIF)
- **Nombre del sistema informático:** ${input.sif_name}
- **Código identificador del SIF (\`IdSistemaInformatico\`):** \`${input.sif_id}\`
- **Versión del sistema informático:** \`${input.sif_version}\`
- **Modalidad exclusiva VERI*FACTU:** ${modeText}
- **Soporte multi-obligado tributario (multi-OEF):** ${multiOtText}

## 2. Identificación de la entidad productora / fabricante
- **Razón social / Nombre y apellidos:** ${input.producer_name}
- **NIF:** ${input.producer_nif}
- **Dirección postal completa:** ${input.producer_address}

## 3. Declaración de cumplimiento normativo
La entidad productora arriba identificada **DECLARA RESPONSABLEMENTE** que el sistema informático de facturación **${input.sif_name}** (código \`${input.sif_id}\`, versión \`${input.sif_version}\`):

1. Cumple con lo dispuesto en el artículo 29.2.j) de la Ley 58/2003, de 17 de diciembre, General Tributaria.
2. Cumple con todos los requisitos establecidos en el Reglamento aprobado por el **Real Decreto 1007/2023, de 5 de diciembre**, y en la **Orden HAC/1177/2024, de 17 de octubre**, garantizando la integridad, conservación, accesibilidad, legibilidad, trazabilidad e inalterabilidad de los registros de facturación.
3. Genera registros de facturación de alta y anulación encadenados mediante huella SHA-256 verificable automáticamente (FAQ-14), impide la numeración duplicada por obligado tributario (FAQ-05) e incorpora el código QR tributario conforme a las especificaciones oficiales de la AEAT.
4. No dispone de funcionalidades ocultas que permitan llevar contabilidades paralelas, alterar registros ya emitidos o borrar el rastro de facturación sin el correspondiente registro de anulación o rectificación.

## 4. Lugar, fecha y firma
- **Lugar:** ${input.signature_place}
- **Fecha:** ${date}
- **Firmado por:** ${input.producer_name} (NIF: ${input.producer_nif})

---
*Nota de implantación (Art. 15 OM HAC/1177/2024 y FAQ-13): Esta Declaración Responsable debe constar por escrito, de modo visible y accesible dentro del propio sistema informático en cada versión comercializada, así como entregarse al cliente/comercializador.*
`;
}

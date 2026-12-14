# verifactu-mcp — Servidor MCP de VERI*FACTU + SPFE (`fenix.ninja`)

Servidor **Model Context Protocol (MCP)** 100% local (`stdio`), determinista y sin envío de datos a terceros para desarrolladores y auditores de **Sistemas Informáticos de Facturación (SIF)** y **SaaS de contabilidad/ERP** en España.

Integra en un único servidor las dos mitades de la facturación electrónica oficial de la AEAT:
- **VERI\*FACTU / RRSIF** (RD 1007/2023, OM HAC/1177/2024, **27 FAQs oficiales v1.4** del 14/12/2026, **247 códigos de error SOAP** de `errores.properties`, `DsRegistroVeriFactu.xlsx` y los **65 tipos XSD** de `SuministroInformacion.xsd`).
- **SPFE — Solución Pública de Facturación Electrónica (Ley Crea y Crece)** (Anexo I, Anexo II de estados de pago/cobro/rechazo/impago en **UBL**, **9 WSDL oficiales**, **114 reglas de negocio/validación** y ejemplo oficial UBL `factura.xml`).

---

## Instalación

### Opción A — Directo desde GitHub (en 10 segundos, sin clonar ni compilar)

```json
{
  "mcpServers": {
    "verifactu": {
      "command": "npx",
      "args": ["-y", "github:fenixninja/verifactu-mcp"]
    }
  }
}
```

### Opción B — Instalación local (instantáneo, sin esperar a `npx`)

```bash
git clone https://github.com/fenixninja/verifactu-mcp.git
cd verifactu-mcp
npm install && npm run build
```

```json
{
  "mcpServers": {
    "verifactu": {
      "command": "node",
      "args": ["/ruta/absoluta/a/verifactu-mcp/dist/index.js"]
    }
  }
}
```

### Dónde pegar la configuración según tu cliente
- **Antigravity:** `mcp_config.json` (*MCP Servers → Manage MCP Servers → View raw config*).
- **Cursor:** `~/.cursor/mcp.json` (global) o `.cursor/mcp.json` (por proyecto).
- **Claude Desktop:** `claude_desktop_config.json` (*Settings → Developer → Edit Config*).
- **VS Code (Copilot):** `.vscode/mcp.json` (usando `"servers"` en lugar de `"mcpServers"`).
- **Windsurf:** `~/.codeium/windsurf/mcp_config.json`.

Tras guardar, recarga los servidores MCP y verás **13 tools**, **7 resources** y **2 prompts** disponibles.

---

## Casos de uso reales

### 1. Adaptar un SaaS de contabilidad / ERP multi-tenant a VERI\*FACTU
- **Problema:** Tu SaaS gestiona cientos de clientes (OEF), tiene borradores/proformas, importa facturas externas y remite registros a la AEAT en nombre de clientes.
- **Cómo ayuda el MCP:**
  - `check_sif_architecture` detecta riesgos de numeración duplicada (FAQ-05), separación de cadenas por OEF (FAQ-03/06), tratamiento de borradores sin RF ni QR (FAQ-10) y requisito de Convenio de Colaboración Social (FAQ-15).
  - `get_verifactu_deadlines` confirma el calendario vigente (producción voluntaria desde 23/04/2025; obligatoriedad **06/10/2028** según RD-ley 43/2026).
  - `generate_declaracion_responsable` redacta la Declaración Responsable lista para incrustar en tu software.

### 2. Depurar errores SOAP de la AEAT en segundos
- **Problema:** En preproducción o producción la AEAT devuelve un código como `4102`, `1100`, `2000` o `3000` y no sabes si se rechazó todo el lote, solo una factura o si se aceptó con errores subsanables.
- **Cómo ayuda el MCP:**
  - `lookup_verifactu_error` consulta los **247 códigos oficiales** de `errores.properties`, indica la severidad exacta (`rechazo_envio`, `rechazo_registro` o `aceptado_con_errores`) y qué flags (`Subsanacion='S'`, `RechazoPrevio`) usar al reenviar.
  - `resolve_invoice_error_procedure` aclara si corresponde factura rectificativa (`R1`–`R5`), subsanación, registro de anulación o sustitución `F3`.

### 3. Verificar encadenamiento SHA-256, QR tributario e `ImporteTotal` (trampa del IRPF)
- **Problema:** Un solo carácter mal formateado rompe la cadena SHA-256 o genera un QR inválido; además, muchos ERPs restan por error la retención de IRPF en `ImporteTotal`.
- **Cómo ayuda el MCP:**
  - `calculate_verifactu_hash` construye la cadena canónica exacta y verifica el hash SHA-256 oficial de alta y anulación.
  - `generate_verifactu_qr_url` genera la URL oficial de `ValidarQR` / `ValidarQRNoVerifactu` (producción o preproducción) y avisa de la leyenda obligatoria.
  - `validate_invoice_breakdown` comprueba bases, cuotas, retenciones IRPF, suplidos, IVA/IGIC/IPSI y criterio de caja (RECC) según FAQ-19, 22, 23 y 25.

### 4. Validar campos XML y listas oficiales L1–L17 sin bucear en XSDs
- **Problema:** Necesitas saber qué valores acepta `ClaveTipoFacturaType`, `ClaveTipoRegimen` o el formato exacto de `ImporteSgn12.2Type` o `fecha`.
- **Cómo ayuda el MCP:**
  - `lookup_verifactu_codelist` busca simultáneamente en los **65 tipos de `SuministroInformacion.xsd`** y en las hojas de **`DsRegistroVeriFactu.xlsx`** (Alta, Anulación, Eventos, Listas y Comprobaciones).
  - `check_verifactu_xsd_field` valida un valor concreto contra enumeraciones, longitudes y regex oficiales de la AEAT.

### 5. Preparar tu SaaS para la factura electrónica B2B (SPFE / Ley Crea y Crece)
- **Problema:** Además de VERI\*FACTU, tu software debe emitir/recibir facturas electrónicas en formato **UBL** y comunicar estados de aceptación, rechazo, pago, cobro e impago a la **SPFE**.
- **Cómo ayuda el MCP:**
  - `lookup_spfe_rules_and_services` expone los **9 WSDL oficiales** (`SendInvoice`, `ValidationInvoice`, `CustomerInvoiceEvents`, `SupplierInvoiceEvents`, etc.), el ciclo de estados del Anexo II y **114 reglas de negocio/validación SPFE**.
  - `get_spfe_ubl_example` devuelve el ejemplo oficial UBL (`factura.xml`) de la AEAT listo para usar como plantilla de integración y tests.

---

## 13 Tools Deterministas incluidas
1. **`search_verifactu_faqs`** — Busca en las **27 FAQs oficiales de la AEAT (v1.4)** por palabra clave, categoría o número exacto.
2. **`get_verifactu_deadlines`** — Plazos legales vigentes (RD-ley 43/2026: obligatoriedad **06/10/2028**, producción AEAT **23/04/2025**) y reglas de conservación.
3. **`calculate_verifactu_hash`** — Cálculo y verificación determinista de la **huella SHA-256** oficial de `RegistroAlta` y `RegistroAnulacion`.
4. **`generate_verifactu_qr_url`** — Genera y valida la URL oficial del **código QR tributario** (producción y preproducción, VERI\*FACTU y NO VERI\*FACTU).
5. **`check_sif_architecture`** — Evalúa la arquitectura de un SIF (multi-OEF, multi-componente, personalizaciones, importaciones, borradores y Convenio 17).
6. **`resolve_invoice_error_procedure`** — Determina el procedimiento exacto ante errores (rectificativa `R1`–`R5`, `Subsanacion='S'`, anulación o sustitución `F3`).
7. **`validate_invoice_breakdown`** — Valida desgloses, `CuotaTotal` e `ImporteTotal` (IRPF, suplidos, IVA/IGIC/IPSI y criterio de caja).
8. **`generate_declaracion_responsable`** — Plantilla Markdown lista para firmar de la **Declaración Responsable del fabricante del SIF**.
9. **`lookup_verifactu_codelist`** — Busca en los **65 tipos XSD** de `SuministroInformacion.xsd` y en `DsRegistroVeriFactu.xlsx` (Alta, Anulación, Eventos, Listas L1–L17 y Comprobaciones).
10. **`check_verifactu_xsd_field`** — Valida un valor concreto contra las restricciones oficiales de `SuministroInformacion.xsd`.
11. **`lookup_verifactu_error`** — Traduce cualquiera de los **247 códigos de error SOAP** de la AEAT (`errores.properties`) con severidad y remediación.
12. **`lookup_spfe_rules_and_services`** — Catálogo SPFE (Ley Crea y Crece): **9 WSDL oficiales**, ciclo de estados de pago/cobro/rechazo/impago y **114 reglas de negocio**.
13. **`get_spfe_ubl_example`** — Devuelve el ejemplo oficial **UBL (`factura.xml`)** de la AEAT para la SPFE.

## MCP Resources (`verifactu://...`)
- `verifactu://faqs/catalog` · `verifactu://faqs/{1..27}` · `verifactu://deadlines` · `verifactu://specs/hash-and-qr` · `verifactu://xsd/types` · `verifactu://errors/catalog` · `verifactu://spfe/overview`

## 2 Prompts listos para usar
- **`auditar-sif-verifactu`** — Flujo guiado para auditar un ERP o SaaS de facturación frente al RD 1007/2023.
- **`validar-encadenamiento-y-qr`** — Verificación determinista paso a paso de huellas SHA-256, desgloses y QR tributarios.

## Desarrollo local y tests
```bash
npm install
npm run build
npm test
```

## Privacidad y Licencia
- **100% Local (`stdio`):** ningún dato fiscal, NIF ni código sale de tu máquina.
- Código bajo licencia **MIT**. Los datasets y esquemas proceden de la documentación pública oficial de la **AEAT** (VERI\*FACTU y SPFE).

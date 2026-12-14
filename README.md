# verifactu-mcp — Servidor MCP de VERI*FACTU + SPFE (`fenix.ninja`)

Servidor **MCP** 100% local (`stdio`) y determinista para que cualquier agente de código (**Antigravity, Cursor, Claude Desktop, VS Code, Windsurf**) te ayude a implementar y auditar **VERI\*FACTU (RD 1007/2023)** y **Facturación Electrónica B2B SPFE (UBL / Ley Crea y Crece)** sin alucinaciones ni envío de datos a terceros.

### ¿Qué son VERI\*FACTU y SPFE?
- **VERI\*FACTU (*Sistemas de Emisión de Facturas Verificables*, RD 1007/2023 / RRSIF):** es el reglamento antifraude de la AEAT que obliga a que todo **SIF** (*Sistema Informático de Facturación*) genere un **registro fiscal inalterable y encadenado mediante huella SHA-256** por cada factura (alta o anulación), incorpore un **código QR tributario** y remita los registros en tiempo real a la AEAT (o los firme con **XAdES-EPES** + Registro de Eventos si opera en modalidad *NO VERI\*FACTU*).
- **SPFE (*Solución Pública de Facturación Electrónica*, Ley Crea y Crece):** es la plataforma pública de la AEAT para el **intercambio de facturas electrónicas B2B en formato UBL** entre empresas y profesionales, junto con la comunicación obligatoria de **estados de aceptación, rechazo, pago, cobro e impago** para combatir la morosidad comercial.

> En resumen: **VERI\*FACTU** regula *cómo tu software garantiza la integridad fiscal de cada factura ante Hacienda*; **SPFE** regula *cómo intercambias la factura electrónica B2B y sus estados de cobro/pago con tus clientes y proveedores*.

---

## Guía rápida paso a paso

### Paso 1 — Instala el MCP (10 segundos)

Pega este bloque en la configuración MCP de tu editor/cliente y recarga:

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

<details>
<summary>¿Dónde está el archivo de configuración de mi cliente? / Instalación local</summary>

- **Antigravity:** `mcp_config.json` (*MCP Servers → Manage MCP Servers → View raw config*).
- **Cursor:** `~/.cursor/mcp.json` (global) o `.cursor/mcp.json` (proyecto).
- **Claude Desktop:** `claude_desktop_config.json` (*Settings → Developer → Edit Config*).
- **VS Code (Copilot):** `.vscode/mcp.json` (usando `"servers"` en lugar de `"mcpServers"`).
- **Windsurf:** `~/.codeium/windsurf/mcp_config.json`.

**Si prefieres ejecutarlo en local (sin `npx`):**
```bash
git clone https://github.com/fenixninja/verifactu-mcp.git
cd verifactu-mcp && npm install && npm run build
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
</details>

---

### Paso 2 — Lanza el Onboarding en tu chat

Una vez conectado, escribe simplemente esto a tu agente (o usa el prompt **`empezar-con-verifactu`**):

> *"Ejecuta `onboarding_verifactu` para mi proyecto y guíame paso a paso."*

El servidor MCP le indicará automáticamente al agente:
1. Qué **4 preguntas mínimas** hacerte (modalidad, multi-cliente, IVA/IGIC/IPSI, si necesitas SPFE B2B).
2. Qué **requisitos previos** debes preparar antes de picar código.
3. En qué **orden exacto** ir llamando a las tools deterministas (arquitectura → XSD → hash/QR → errores → Declaración Responsable → SPFE).

---

### Paso 3 — Qué necesitas tener listo como desarrollador

Antes de enviar tu primera factura de prueba a la AEAT:
1. **Certificado electrónico cualificado** (o adhesión al **Convenio de Colaboración Social 17** si remites en nombre de clientes).
2. **Identificador del SIF:** código de 2 caracteres (`IdSistemaInformatico`), versión y `NumeroInstalacion` único por instancia.
3. **Numeración sin duplicados** por obligado tributario (`NIF + serie/número + fecha`).
4. **Reloj sincronizado (NTP)** con huso horario ISO-8601 (`+01:00` / `+02:00`).

---

### Paso 4 — Casos de uso habituales

| Qué quieres hacer | Qué le pides a tu agente | Tools que usa el MCP |
|---|---|---|
| **Empezar desde cero** | *"Hazme el onboarding de VERI\*FACTU para un SaaS multi-tenant."* | `onboarding_verifactu`, `get_verifactu_deadlines` |
| **Revisar tu arquitectura** | *"Audita si mi ERP con borradores y varios TPV cumple RD 1007/2023."* | `check_sif_architecture`, `search_verifactu_faqs` |
| **Validar hash SHA-256 y QR** | *"Calcula la huella y URL del QR en preproducción para esta factura."* | `calculate_verifactu_hash`, `generate_verifactu_qr_url` |
| **Evitar la trampa del IRPF** | *"Valida esta factura de 100 € + 21% IVA − 15% IRPF."* | `validate_invoice_breakdown` |
| **Validar un campo XML/XSD** | *"¿Es válido `'R4'` para `ClaveTipoFacturaType`?"* | `lookup_verifactu_codelist`, `check_verifactu_xsd_field` |
| **Depurar un error SOAP AEAT** | *"La AEAT me devuelve el error `4102`, ¿cómo lo arreglo?"* | `lookup_verifactu_error`, `resolve_invoice_error_procedure` |
| **Preparar factura B2B (SPFE)** | *"Dame el ejemplo UBL oficial y el ciclo de estados de cobro/pago."* | `lookup_spfe_rules_and_services`, `get_spfe_ubl_example` |
| **Firmar Declaración Responsable** | *"Genera la Declaración Responsable para MiERP v2.0."* | `generate_declaracion_responsable` |

---

## Referencia rápida (14 tools · 9 resources · 3 prompts)

<details>
<summary>Ver listado completo de Tools, Resources y Prompts</summary>

### 14 Tools Deterministas
1. **`onboarding_verifactu`** — Checklist de inicio paso a paso para agente y dev según perfil (`saas_erp`, `software_propio`, `integracion_spfe`, `auditoria`).
2. **`get_verifactu_deadlines`** — Plazos legales vigentes (RD-ley 43/2026: obligatoriedad **06/10/2028**, producción AEAT **23/04/2025**) y conservación.
3. **`check_sif_architecture`** — Evalúa riesgos de arquitectura SIF (multi-OEF, multi-componente, personalizaciones, importaciones, borradores, Convenio 17).
4. **`search_verifactu_faqs`** — Busca en las **27 FAQs oficiales de la AEAT (v1.4, 14/12/2026)**.
5. **`calculate_verifactu_hash`** — Cálculo y verificación determinista de la **huella SHA-256** de `RegistroAlta`, `RegistroAnulacion` y `RegistroEvento` (NO VERI\*FACTU).
6. **`generate_verifactu_qr_url`** — Genera y valida la URL oficial del **código QR tributario** (producción y preproducción).
7. **`validate_invoice_breakdown`** — Valida bases, cuotas, `ImporteTotal` (IRPF, suplidos), IVA/IGIC/IPSI y criterio de caja (RECC).
8. **`lookup_verifactu_codelist`** — Busca en los **65 tipos XSD** de `SuministroInformacion.xsd` y en `DsRegistroVeriFactu.xlsx` (Listas L1–L17 y Comprobaciones).
9. **`check_verifactu_xsd_field`** — Valida un valor contra enumeraciones, longitud y regex oficiales de `SuministroInformacion.xsd`.
10. **`lookup_verifactu_error`** — Traduce cualquiera de los **247 códigos de error SOAP** de `errores.properties` con severidad y remediación.
11. **`resolve_invoice_error_procedure`** — Indica cuándo emitir rectificativa (`R1`–`R5`), subsanación (`Subsanacion='S'`), anulación o sustitución `F3`.
12. **`generate_declaracion_responsable`** — Genera la Declaración Responsable del fabricante en Markdown.
13. **`lookup_spfe_rules_and_services`** — Catálogo SPFE (Ley Crea y Crece): **9 WSDL oficiales**, ciclo de estados de pago/cobro y **114 reglas de negocio**.
14. **`get_spfe_ubl_example`** — Devuelve el ejemplo oficial **UBL (`factura.xml`)** de la AEAT para la SPFE.

### 9 MCP Resources (`verifactu://...`)
- `verifactu://onboarding` · `verifactu://deadlines` · `verifactu://faqs/catalog` · `verifactu://faqs/{1..27}` · `verifactu://specs/hash-and-qr` · `verifactu://specs/xades-and-events` · `verifactu://xsd/types` · `verifactu://errors/catalog` · `verifactu://spfe/overview`

### 3 Prompts listos para usar
- **`empezar-con-verifactu`** — Onboarding guiado paso a paso desde cero.
- **`auditar-sif-verifactu`** — Auditoría completa de un repositorio ERP/SaaS frente al RD 1007/2023.
- **`validar-encadenamiento-y-qr`** — Verificación paso a paso de huellas SHA-256, desgloses y QR.

</details>

---

## Desarrollo local, vigilancia AEAT y Licencia
```bash
npm install && npm run build && npm test
npm run check-updates   # Comprueba SHA-256 contra las 10 fuentes oficiales de la AEAT
```
- **Vigilancia automática semanal:** GitHub Actions ejecuta `check-aeat-updates.yml` cada lunes y abre un Issue automáticamente si la AEAT modifica algún PDF, XSD, WSDL o `errores.properties`.
- **100% Local (`stdio`):** ningún dato fiscal, NIF ni código sale de tu máquina.
- Código bajo licencia **MIT**. Datasets y esquemas derivados de documentación pública oficial de la **AEAT** (VERI\*FACTU y SPFE).

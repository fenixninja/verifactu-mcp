# verifactu-mcp — Servidor MCP de VERI*FACTU / RRSIF (`fenix.ninja`)

Servidor **Model Context Protocol (MCP)** 100% local (`stdio`), determinista y sin envío de datos a terceros para desarrolladores y auditores de **Sistemas Informáticos de Facturación (SIF)** sujetos a **VERI\*FACTU / RD 1007/2023**, **OM HAC/1177/2024** y las **27 Aclaraciones oficiales para desarrolladores de la AEAT (v1.4, 14/12/2026)**.

---

## Instalación en 10 segundos (sin clonar ni compilar)

Pega este bloque en la configuración MCP de **Cursor**, **Claude Desktop**, **Antigravity**, **VS Code** o **Windsurf**:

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

## 10 Tools Deterministas incluidas
1. **`search_verifactu_faqs`** — Busca en las **27 FAQs oficiales de la AEAT (v1.4)** por palabra clave, categoría o número exacto.
2. **`get_verifactu_deadlines`** — Devuelve los plazos legales vigentes actualizados con el **RD-ley 43/2026** (uso obligatorio **06/10/2028**, servicios AEAT en producción desde **23/04/2025**) y obligaciones de conservación.
3. **`calculate_verifactu_hash`** — Calcula y verifica de forma determinista la **huella SHA-256** oficial de `RegistroAlta` y `RegistroAnulacion` (OM HAC/1177/2024 + FAQ-14).
4. **`generate_verifactu_qr_url`** — Genera y valida la URL oficial del **código QR tributario** (producción y preproducción, VERI\*FACTU y NO VERI\*FACTU).
5. **`check_sif_architecture`** — Evalúa la arquitectura de un SIF (multi-OEF, multi-componente, personalizaciones, importaciones, borradores y representación/Convenio 17) citando FAQs 2–15 y 17.
6. **`resolve_invoice_error_procedure`** — Determina si ante un error procede **factura rectificativa (R1–R5)**, **subsanación (`Subsanacion='S'`)**, **registro de anulación** o **sustitución F3** (FAQs 10, 16, 18 y 26).
7. **`validate_invoice_breakdown`** — Valida desgloses, `CuotaTotal` e `ImporteTotal` (regla FAQ-19 sobre retenciones IRPF y suplidos, IVA/IGIC/IPSI y criterio de caja RECC).
8. **`generate_declaracion_responsable`** — Genera la plantilla Markdown lista para firmar de la **Declaración Responsable del fabricante del SIF** (Art. 13 RD 1007/2023 + Art. 15 OM HAC/1177/2024).
9. **`lookup_verifactu_codelist`** — Busca en los **65 tipos XSD** de `SuministroInformacion.xsd` y en las hojas de `DsRegistroVeriFactu.xlsx` (Alta, Anulación, Eventos, `SistemaInformatico`, Listas L1–L17 y Comprobaciones).
10. **`check_verifactu_xsd_field`** — Valida un valor concreto contra las restricciones oficiales de `SuministroInformacion.xsd` (enumeraciones, longitud y regex AEAT).

## MCP Resources (`verifactu://...`)
- `verifactu://faqs/catalog` · `verifactu://faqs/{1..27}` · `verifactu://deadlines` · `verifactu://specs/hash-and-qr` · `verifactu://xsd/types`

## 2 Prompts listos para usar
- **`auditar-sif-verifactu`** — Flujo guiado para auditar un ERP o SaaS de facturación frente al RD 1007/2023.
- **`validar-encadenamiento-y-qr`** — Verificación determinista paso a paso de huellas SHA-256, desgloses y QR tributarios.

## Desarrollo local
```bash
npm install
npm run build
npm test
```

## Privacidad y Licencia
- **100% Local (`stdio`):** ningún dato fiscal, NIF ni código sale de tu máquina.
- Código bajo licencia **MIT**. El dataset de FAQs procede del documento oficial público de la **AEAT** (`FAQs-Desarrolladores.pdf`, v1.4).

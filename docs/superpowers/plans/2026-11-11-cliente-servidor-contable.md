# Sistema Contable Integral (Cliente-Servidor) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the ContaSys accounting platform into a decoupled Client-Server architecture and implement the complete Carchi Cía. Ltda. accounting cycle (Kárdex with weighted average cost, double-entry Journal, on-the-fly General Ledger, Trial Balance, Income Statement, Balance Sheet, and Year-End Closing).

**Architecture:** 
- **Backend (`server/`):** Independent Node.js/Express REST API in TypeScript on port 3001, executing business logic, accounting rules, and reporting aggregations.
- **Frontend (`client/` / root Astro app):** Astro SSR with React interactive islands (dynamic Journal entry form, Kárdex view, report visualizers) consuming the Express REST API.
- **Database:** Supabase PostgreSQL with schema extensions and PL/pgSQL stored procedures for ACID transaction integrity.

**Tech Stack:** Node.js v24, Express, TypeScript, Zod, PostgreSQL / Supabase, Astro 7, React, Tailwind CSS v4.

**Spec:** [`docs/superpowers/specs/2026-11-11-cliente-servidor-contable-design.md`](file:///media/juan/Nuevo%20vol/Catolica/Proyecto%20Ecae/docs/superpowers/specs/2026-11-11-cliente-servidor-contable-design.md)

---

## Global Constraints

- Currency is strictly USD; calculations round to 2 decimal places for financial totals and 4 decimal places for unit costs.
- Double-entry constraint: every journal entry must satisfy $\sum Debe = \sum Haber$; reject with 400 Bad Request if $\Delta > 0.001$.
- 3FN constraint: no pre-calculated balance tables for Mayor or Balances; all reporting is computed on-the-fly from transaction lines.
- Inventory valuation: strictly weighted average cost (*Promedio Ponderado*); sales take previous unit cost; purchases recalculate unit cost; returns on purchase take specific purchase unit cost.
- Immutability: journal entries are append-only. Corrections require adjustment entries (`tipo = 'ajuste'`).
- Post-closing protection: Financial statement calculations filter out closing entries (`tipo != 'cierre'`) to preserve real period performance.

---

## Review Focus

1. **Unbalanced Journal Submission:** Payload with Debe ($100.00) != Haber ($99.99). Must abort with HTTP 400 and write zero rows to database.
2. **Negative Inventory Outflow:** Attempting to sell 50 units when existing balance is 20 units. Must abort with HTTP 400 and preserve existing kárdex balance.
3. **Valuation Account Signs in Balance Sheet:** Accounts with `naturaleza = 'acreedora'` under Assets (e.g. `1.1.6 Provisión cuentas incobrables`, `1.2.2 Depreciación acumulada`) must subtract from Total Assets instead of adding.
4. **Closing Entry Profit Duplication:** Balance Sheet must not duplicate Net Income in Equity after the year-end closing entry has been executed.
5. **Floating-Point Rounding in Split Entries:** Entry with multiple fractional decimals (e.g., 33.33 + 33.33 + 33.34 = 100.00). Must validate properly without spurious rejection.

---

## Task Decomposition

### Task 1: Database Migrations & Stored Procedures (Supabase / PostgreSQL)

**Files:**
- Create: `supabase/migrations/05_inventario_y_contabilidad.sql`
- Create: `supabase/migrations/06_stored_procedures.sql`
- Test: `scripts/test-db-functions.mjs`

**Interfaces:**
- Produces: 
  - Tables: `productos`, `kardex_movimientos`, `asientos_cabecera`, `asientos_detalle`.
  - Columns in `plan_cuentas`: `naturaleza` ('deudora' | 'acreedora'), `estado_financiero` ('situacion_financiera' | 'resultados').
  - Stored Procedures: `fn_registrar_asiento(p_cabecera JSONB, p_detalles JSONB) -> JSONB`, `fn_registrar_kardex_con_asiento(p_movimiento JSONB, p_asiento JSONB) -> JSONB`.

- [ ] **Step 1: Write migration `05_inventario_y_contabilidad.sql`**
  Add `naturaleza` and `estado_financiero` to `plan_cuentas`. Create `productos`, `kardex_movimientos`, `asientos_cabecera`, `asientos_detalle` with foreign keys, checks, and RLS policies.

- [ ] **Step 2: Write migration `06_stored_procedures.sql`**
  Create PL/pgSQL functions:
  - `fn_registrar_asiento`: verifies $\sum Debe = \sum Haber$, generates sequential `numero_asiento`, inserts cabecera and detalles inside a single PostgreSQL transaction block.
  - `fn_registrar_kardex_con_asiento`: locks previous product movement, verifies non-negative balance on sales, recalculates weighted average, writes movement and optional journal entry.

- [ ] **Step 3: Write verification script `scripts/test-db-functions.mjs`**
  Script using Supabase client to verify schema readiness and type validations.

- [ ] **Step 4: Run verification script**
  Run: `node scripts/test-db-functions.mjs`
  Expected: PASS

---

### Task 2: Backend Express Project Setup (`server/`)

**Files:**
- Create: `server/package.json`
- Create: `server/tsconfig.json`
- Create: `server/src/index.ts`
- Create: `server/src/config/supabase.ts`
- Create: `server/src/middleware/errorHandler.ts`
- Modify: `package.json` (add root npm scripts `dev:server`, `dev:client`, `dev:all`, `build:server`)
- Test: `server/tests/health.test.ts`

**Interfaces:**
- Produces: Express HTTP server listening on port 3001, CORS configured, health endpoint `GET /api/health`, shared Supabase client for backend operations.

- [ ] **Step 1: Create `server/package.json` and install dependencies**
  Dependencies: `express`, `cors`, `dotenv`, `zod`, `@supabase/supabase-js`. DevDependencies: `typescript`, `@types/express`, `@types/cors`, `@types/node`, `tsx`.

- [ ] **Step 2: Create `server/tsconfig.json` and source structure**
  Configure modern ES/Node TypeScript settings.

- [ ] **Step 3: Create `server/src/config/supabase.ts` and `server/src/middleware/errorHandler.ts`**
  Defensive Supabase client initialization reading `.env` base URL and keys. Centralized error handler returning JSON `{ success: false, message: ... }`.

- [ ] **Step 4: Create `server/src/index.ts` with `GET /api/health`**
  Express app with json parser, cors, health check endpoint returning `{ status: "ok", timestamp: ... }`.

- [ ] **Step 5: Add root scripts to `package.json`**
  Add `"dev:server": "npm --prefix server run dev"`.

- [ ] **Step 6: Test health endpoint**
  Run: `node -e "import('./server/src/index.js')"` or compile and check response.
  Expected: Server boots and responds HTTP 200 on `/api/health`.

---

### Task 3: Backend Domain Services: Kárdex & Contabilidad Logic

**Files:**
- Create: `server/src/types/accounting.ts`
- Create: `server/src/services/kardexCalculator.ts`
- Create: `server/src/services/contabilidadValidator.ts`
- Test: `server/tests/kardexCalculator.test.ts`
- Test: `server/tests/contabilidadValidator.test.ts`

**Interfaces:**
- Produces:
  - `calcularPromedioPonderado(ultimoSaldo, movimiento: { tipo, cantidad, costoUnitarioCompra }) -> NuevoSaldo`
  - `validarPartidaDoble(detalles: Array<{ debe: number, haber: number }>) -> { valido: boolean, sumaDebe: number, sumaHaber: number, diferencia: number }`

- [ ] **Step 1: Write failing tests for Promedio Ponderado and Partida Doble**
  In `server/tests/kardexCalculator.test.ts`: test initial balance (30 @ $445), purchase (10 @ $475 -> 40 @ $452.50), return on purchase (5 @ $475), sale (25 @ previous average unit cost).
  In `server/tests/contabilidadValidator.test.ts`: test balanced entry, unbalanced entry ($100 vs $90), multi-line float rounding.

- [ ] **Step 2: Run tests to verify failure**
  Run: `npx tsx server/tests/kardexCalculator.test.ts && npx tsx server/tests/contabilidadValidator.test.ts`
  Expected: FAIL

- [ ] **Step 3: Implement `server/src/services/kardexCalculator.ts` and `contabilidadValidator.ts`**
  Implement exact average cost formulas matching Carchi rules:
  - Entrada / Saldo Inicial: `nuevoTotal = anteriorTotal + entradaTotal`, `nuevaCant = anteriorCant + entradaCant`, `nuevoCostoUnit = nuevoTotal / nuevaCant`.
  - Salida: `costoUnitario = anteriorCostoUnit`, `salidaTotal = cantidad * costoUnitario`, `nuevaCant = anteriorCant - cantidad`, `nuevoTotal = anteriorTotal - salidaTotal`.
  - Devolución en compra: sale a su costo unitario de compra original.
  - Partida Doble: `Math.abs(sumaDebe - sumaHaber) < 0.001`.

- [ ] **Step 4: Run tests to verify PASS**
  Run: `npx tsx server/tests/kardexCalculator.test.ts && npx tsx server/tests/contabilidadValidator.test.ts`
  Expected: PASS (all cases match Carchi numbers).

---

### Task 4: Backend Financial Reporting Engine (Mayor, Balances, Estados Financieros, Cierre)

**Files:**
- Create: `server/src/services/reportesService.ts`
- Create: `server/src/services/cierreService.ts`
- Test: `server/tests/reportesService.test.ts`

**Interfaces:**
- Produces:
  - `calcularLibroMayor(detalles: AsientoDetalleRow[], cuentasMap: Map<string, Cuenta>) -> Map<cuentaId, MayorResult>`
  - `calcularBalanceComprobacion(mayorMap: Map<string, MayorResult>) -> BalanceComprobacionResult`
  - `calcularEstadoResultados(mayorMap: Map<string, MayorResult>) -> EstadoResultadosResult`
  - `calcularSituacionFinanciera(mayorMap: Map<string, MayorResult>, utilidadNeta: number) -> SituacionFinancieraResult`
  - `generarAsientoCierrePayload(mayorMap: Map<string, MayorResult>, configCierre: ConfigCierre) -> AsientoPayload`

- [ ] **Step 1: Write failing test with Carchi transaction dataset**
  Feed all transactions from Carchi Sheet 3 (Diario) and verify:
  - Mayor total matches $229,445.80.
  - Balance de Comprobación sumas match $229,445.80 and saldos adjust match Sheet 5.
  - Estado de Resultados calculates Ventas ($16,005.00), Costo de Ventas, and Net Income.
  - Situación Financiera satisfies `Activo == Pasivo + Patrimonio + Utilidad`.

- [ ] **Step 2: Run test to verify failure**
  Run: `npx tsx server/tests/reportesService.test.ts`
  Expected: FAIL

- [ ] **Step 3: Implement `reportesService.ts` and `cierreService.ts`**
  - Group by account, order by date and seat sequence.
  - Account nature awareness: deudora adds debe, subtracts haber; acreedora adds haber, subtracts debe.
  - Regulatory accounts (contra-assets) subtract from assets.
  - Year-end closing generator: debits revenue accounts with credit balance, credits expense accounts with debit balance, assigns net difference to "3.4.3 Utilidad del ejercicio".

- [ ] **Step 4: Run test to verify PASS**
  Run: `npx tsx server/tests/reportesService.test.ts`
  Expected: PASS

---

### Task 5: Backend REST API Endpoints

**Files:**
- Create: `server/src/routes/productosRoutes.ts`
- Create: `server/src/routes/kardexRoutes.ts`
- Create: `server/src/routes/contabilidadRoutes.ts`
- Create: `server/src/routes/reportesRoutes.ts`
- Create: `server/src/routes/seedRoutes.ts`
- Modify: `server/src/index.ts` (register routers)
- Test: `server/tests/apiRoutes.test.ts`

**Interfaces:**
- Endpoints:
  - `GET /api/productos`, `POST /api/productos`
  - `GET /api/inventario/movimientos`, `POST /api/inventario/movimientos`
  - `GET /api/contabilidad/asientos`, `POST /api/contabilidad/asientos`
  - `POST /api/contabilidad/cierre-anual`
  - `GET /api/reportes/mayor`
  - `GET /api/reportes/balance-comprobacion`
  - `GET /api/reportes/estado-resultados`
  - `GET /api/reportes/situacion-financiera`
  - `POST /api/seed/carchi` (seeds entire Carchi plan de cuentas and products)

- [ ] **Step 1: Write integration tests for API routes**
  In `server/tests/apiRoutes.test.ts`: test POST /api/contabilidad/asientos rejection on unbalanced body, POST /api/inventario/movimientos calculation, and GET /api/reportes/... payloads.

- [ ] **Step 2: Implement route handlers and Zod validation schemas**
  Connect Express routes to domain services and Supabase RPCs.

- [ ] **Step 3: Implement Carchi catalog seeder `/api/seed/carchi`**
  Populates the official Carchi chart of accounts (including natures and financial statement mappings) and standard products (Refrigeradora Ecasa, Televisor Sony, Cocina Ecasa).

- [ ] **Step 4: Run integration tests**
  Run: `npx tsx server/tests/apiRoutes.test.ts`
  Expected: PASS

---

### Task 6: Frontend Client: React Islands for Kárdex & Libro Diario

**Files:**
- Create: `src/components/contabilidad/LibroDiarioForm.tsx`
- Create: `src/components/inventario/KardexView.tsx`
- Create: `src/pages/contabilidad/diario.astro`
- Create: `src/pages/inventario/kardex.astro`
- Modify: `astro.config.mjs` (ensure `@astrojs/react` is enabled)
- Test: Component render and form interaction verification

**Interfaces:**
- Consumes: `POST /api/contabilidad/asientos`, `GET /api/contabilidad/asientos`, `POST /api/inventario/movimientos`, `GET /api/inventario/movimientos`.

- [ ] **Step 1: Ensure React integration is configured in Astro**
  Install `@astrojs/react` and `react`, `react-dom` if not already present; update `astro.config.mjs`.

- [ ] **Step 2: Build `LibroDiarioForm.tsx` React component**
  - Dynamic rows: Add line, Remove line.
  - Account selector: Type-ahead search for `es_movimiento = true` accounts.
  - Live summary: $\sum Debe$, $\sum Haber$, Difference, and interactive badge (Verde = Cuadra, Rojo = Descuadrado).
  - Submit button disabled when unbalanced.
  - On submit: calls `POST http://localhost:3001/api/contabilidad/asientos` and refreshes list.

- [ ] **Step 3: Build `KardexView.tsx` React component**
  - Product switcher tabs.
  - Three-column format matching Carchi: Entradas (Cant, Costo Unit, Total), Salidas (Cant, Costo Unit, Total), Saldos (Cant, Costo Unit, Total).
  - Modal for new transaction: Compra, Venta, Devolución en compra with automatic unit cost calculation preview.

- [ ] **Step 4: Create Astro pages `src/pages/contabilidad/diario.astro` and `src/pages/inventario/kardex.astro`**
  Integrate into `DashboardLayout.astro` with breadcrumbs and active company context.

- [ ] **Step 5: Verify build**
  Run: `npm run build`
  Expected: 0 errors.

---

### Task 7: Frontend Financial Reports & Year-End Closing Pages

**Files:**
- Create: `src/pages/reportes/mayor.astro`
- Create: `src/pages/reportes/balance-comprobacion.astro`
- Create: `src/pages/reportes/estado-resultados.astro`
- Create: `src/pages/reportes/situacion-financiera.astro`
- Create: `src/pages/contabilidad/cierre.astro`
- Create: `src/components/reportes/ReporteHeader.astro`
- Modify: `src/layouts/DashboardLayout.astro` (update dynamic navigation menus)
- Test: Build and visual rendering test

**Interfaces:**
- Consumes: `GET /api/reportes/mayor`, `GET /api/reportes/balance-comprobacion`, `GET /api/reportes/estado-resultados`, `GET /api/reportes/situacion-financiera`, `POST /api/contabilidad/cierre-anual`.

- [ ] **Step 1: Create reusable `ReporteHeader.astro`**
  Displays Company Name (*Carchi Cía. Ltda.*), RUC, Period, Currency (USD), and Print/Export action buttons with `@media print` clean formatting.

- [ ] **Step 2: Create `src/pages/reportes/mayor.astro`**
  Account dropdown filter, running debit/credit table with glosa, date, seat reference, and ending balance.

- [ ] **Step 3: Create `src/pages/reportes/balance-comprobacion.astro`**
  Six-column table: Código, Cuenta, Sumas Debe, Sumas Haber, Saldo Deudor, Saldo Acreedor. Footers verifying Debe == Haber and Saldo Deudor == Saldo Acreedor.

- [ ] **Step 4: Create `src/pages/reportes/estado-resultados.astro` and `situacion-financiera.astro`**
  Income statement displaying Ingresos Operacionales, Costo de Ventas, Utilidad Bruta, Gastos Operacionales, Utilidad Neta. Balance Sheet displaying Activos, Pasivos, Patrimonio + Utilidad Neta del Ejercicio.

- [ ] **Step 5: Create `src/pages/contabilidad/cierre.astro`**
  Summary of accounts to close, simulation preview of the closing entry, and confirmation action executing `POST /api/contabilidad/cierre-anual`.

- [ ] **Step 6: Update sidebar menu in `DashboardLayout.astro`**
  Add items: "Libro Diario", "Kárdex", "Libro Mayor", "Balance de Comprobación", "Estados Financieros", "Cierre Contable".

- [ ] **Step 7: Verify build**
  Run: `npm run build`
  Expected: 0 errors.

---

### Task 8: End-to-End Verification with Carchi Dataset

**Files:**
- Create: `scripts/verify-carchi-cycle.mjs`
- Modify: `package.json` (`npm test`)

**Interfaces:**
- Tests all 8 sheets of the Carchi accounting cycle end-to-end against the live API and database.

- [ ] **Step 1: Write `scripts/verify-carchi-cycle.mjs`**
  1. Seeds Carchi chart of accounts and products.
  2. Injects opening journal entry (Asiento 1).
  3. Records inventory purchases and sales, verifying weighted average cost after each movement.
  4. Posts operational entries from Carchi spreadsheet.
  5. Validates that Mayor running total matches $229,445.80.
  6. Validates Balance de Comprobación sumas match $229,445.80.
  7. Validates Income Statement net profit.
  8. Validates Balance Sheet equation: Activo = Pasivo + Patrimonio.
  9. Executes Year-End closing and validates zeroed temporary accounts.

- [ ] **Step 2: Run verification script**
  Run: `npm test`
  Expected: 100% of cycle assertions PASS.

- [ ] **Step 3: Run final project build**
  Run: `npm run build`
  Expected: 0 errors, all SSR routes and React components compiled cleanly.

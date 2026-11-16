# Design Doc: Sistema Contable Integral (Arquitectura Cliente-Servidor)

## 1. Visión y Propósito
El objetivo de este proyecto es evolucionar el sistema contable "ContaSys" hacia una **arquitectura desacoplada Cliente-Servidor**, automatizando el ciclo contable completo de una entidad (basado en el modelo *Carchi Cía. Ltda.* del archivo `Ciclo_contable_Carchi_final 9-11-2026.xlsx` y especificado en el **PRD** y **TRD**).

El sistema garantiza procesamiento en tiempo real, integridad transaccional estricta (principio de partida doble $\sum Debe = \sum Haber$), valoración de inventarios por Promedio Ponderado y reportes financieros automáticos sin redundancia de saldos (3FN).

---

## 2. Metas, No-Metas y Anti-Metas

### Metas (Goals)
1. **Arquitectura Desacoplada Cliente-Servidor:**
   * **Backend Server (`server/`):** API REST en Node.js/Express con TypeScript, con responsabilidades claras:
     * Lógica de costeo de inventarios (Promedio Ponderado).
     * Validación transaccional de partida doble ($\sum Debe = \sum Haber$).
     * Generación de asientos automáticos desde Kárdex.
     * Agregación matemática en tiempo real para Mayor, Balances y Estados Financieros.
   * **Frontend Client (`client/`):** Aplicación web en Astro SSR + React (Tailwind CSS v4) que consume exclusivamente la API REST del backend.
   * **Persistencia:** PostgreSQL en Supabase con funciones almacenadas (RPCs) para atomicidad ACID en operaciones compuestas (cabecera-detalle de asientos y movimientos de kárdex).
2. **Ciclo Contable Completo (Modelo Carchi Cía. Ltda.):**
   * **Plan de Cuentas:** Jerárquico con clasificación de naturaleza (`Deudora` / `Acreedora`), estado financiero asignado y bandera `es_movimiento`.
   * **Kárdex de Mercaderías:** Soporte para `'saldo_inicial'`, `'entrada'` (compra), `'salida'` (venta) y `'devolucion_compra'`.
   * **Libro Diario:** Registro inmutable de asientos (Apertura, Operación, Ajuste, Cierre). Validación atómica que rechaza desbalances.
   * **Libro Mayor:** Running total computado al vuelo con saldo deudor o acreedor según naturaleza de la cuenta.
   * **Balance de Comprobación Ajustado:** Sumas Debe, Haber y Saldos Ajustados.
   * **Estados Financieros:** Estado de Resultados y Estado de Situación Financiera (Balance General) computados dinámicamente.
   * **Asientos de Cierre:** Cierre de cuentas de resultados (clases 4 y 5) contra la cuenta de Utilidad/Pérdida del Ejercicio.

### No-Metas (Non-Goals)
* Emisión y firma de comprobantes electrónicos XML para el SRI (fuera del alcance académico/base actual).
* Multi-divisa (todas las transacciones se gestionan estrictamente en USD).

### Anti-Metas (Anti-Goals)
* **Tablas de saldos precalculados:** Ninguna tabla almacenará saldos acumulados de Mayor o Balances. Todo se deriva de las transacciones (3FN).
* **Descuadre contable:** Cero tolerancia a transacciones donde $\sum Debe \neq \sum Haber$. La base de datos y la API abortan de inmediato cualquier intento.
* **Mutabilidad destructiva:** Los asientos contables son inmutables (append-only); cualquier corrección posterior se efectúa mediante un asiento de tipo `'ajuste'`.

---

## 3. Enfoques Considerados y Selección

* **Enfoque A (.NET 8 Web API en C#):** Especificado inicialmente en el TRD. Requiere instalación manual del SDK .NET en el entorno y divergencia tecnológica con el stack TypeScript existente.
* **Enfoque B (Node.js / Express con TypeScript REST API) — [SELECCIONADO]:**
  * Servidor REST independiente en carpeta `server/` (puerto `3001`).
  * Cliente frontend Astro en carpeta `client/` (puerto `4321`).
  * Comunicación estándar JSON REST.
  * Mantiene coherencia de stack (TypeScript, Zod, Supabase).

---

## 4. Modelo de Datos y Atomicidad Transaccional (Supabase / PostgreSQL)

### 4.1. Actualización de `plan_cuentas`
* Se agregan columnas para clasificación contable precisa:
  * `naturaleza`: VARCHAR(10) CHECK (`'deudora'`, `'acreedora'`).
  * `estado_financiero`: VARCHAR(30) CHECK (`'situacion_financiera'`, `'resultados'`).
  * Permite que cuentas reguladoras de activo (ej. `1.1.6 Provisión cuentas incobrables`, `1.2.2 Depreciación acumulada muebles`) tengan naturaleza `'acreedora'` y resten correctamente en el Activo.

### 4.2. Esquema de Inventario (`productos` y `kardex_movimientos`)
* **`productos`:**
  * `id`: UUID (PK)
  * `empresa_id`: UUID (FK `empresas.id`, NOT NULL)
  * `codigo`: VARCHAR(50) (NOT NULL)
  * `nombre`: VARCHAR(255) (NOT NULL)
  * `cuenta_inventario_id`: UUID (FK `plan_cuentas.id`, NOT NULL, ej. 1.1.4)
  * `cuenta_costo_id`: UUID (FK `plan_cuentas.id`, NOT NULL, ej. 5.1.1 Costo de ventas)
  * `cuenta_ingreso_id`: UUID (FK `plan_cuentas.id`, NOT NULL, ej. 4.1.1 Ventas)
* **`kardex_movimientos`:**
  * `id`: UUID (PK)
  * `empresa_id`: UUID (FK `empresas.id`, NOT NULL)
  * `producto_id`: UUID (FK `productos.id`, NOT NULL)
  * `fecha`: DATE (NOT NULL)
  * `periodo`: VARCHAR(10) (NOT NULL, ej. "2026-12")
  * `tipo_operacion`: VARCHAR(25) CHECK (`'saldo_inicial'`, `'entrada'`, `'salida'`, `'devolucion_compra'`)
  * `numero_comprobante`: VARCHAR(50)
  * `cantidad`: NUMERIC(12, 2) (NOT NULL)
  * `costo_unitario`: NUMERIC(14, 4) (NOT NULL)
  * `costo_total`: NUMERIC(14, 2) (NOT NULL)
  * `saldo_cantidad`: NUMERIC(12, 2) (NOT NULL)
  * `saldo_costo_unitario`: NUMERIC(14, 4) (NOT NULL)
  * `saldo_costo_total`: NUMERIC(14, 2) (NOT NULL)
  * `asiento_id`: UUID (FK `asientos_cabecera.id`)

### 4.3. Esquema Contable Transaccional (`asientos_cabecera` y `asientos_detalle`)
* **`asientos_cabecera`:**
  * `id`: UUID (PK)
  * `empresa_id`: UUID (FK `empresas.id`, NOT NULL)
  * `numero_asiento`: INT (Secuencial único por empresa y periodo)
  * `fecha`: DATE (NOT NULL)
  * `periodo`: VARCHAR(10) (NOT NULL, ej. "2026-12")
  * `tipo`: VARCHAR(30) CHECK (`'apertura'`, `'operacion'`, `'ajuste'`, `'cierre'`)
  * `concepto_general`: TEXT (NOT NULL)
  * `estado`: VARCHAR(20) DEFAULT `'registrado'`
  * `creado_por`: UUID (FK `auth.users`)
* **`asientos_detalle`:**
  * `id`: UUID (PK)
  * `asiento_cabecera_id`: UUID (FK `asientos_cabecera.id` ON DELETE CASCADE, NOT NULL)
  * `cuenta_id`: UUID (FK `plan_cuentas.id`, NOT NULL, `es_movimiento = TRUE`)
  * `debe`: NUMERIC(14, 2) DEFAULT 0 NOT NULL
  * `haber`: NUMERIC(14, 2) DEFAULT 0 NOT NULL
  * `orden`: INT DEFAULT 1 NOT NULL

### 4.4. Transacciones ACID vía Supabase RPC (PL/pgSQL)
Dado que el SDK cliente de Supabase opera vía REST y no expone `BEGIN ... COMMIT` interactivo, la atomicidad transaccional se garantiza mediante dos Stored Procedures en PostgreSQL:
1. **`fn_registrar_asiento(p_cabecera JSONB, p_detalles JSONB)`:**
   * Valida en la misma transacción que $\sum Debe = \sum Haber$.
   * Asigna automáticamente el siguiente `numero_asiento` de la empresa/periodo.
   * Inserta cabecera y todas las líneas de detalle de forma indivisible.
2. **`fn_registrar_kardex_con_asiento(p_movimiento JSONB, p_asiento JSONB)`:**
   * Bloquea el último movimiento del producto con `FOR UPDATE`.
   * Calcula el nuevo saldo de cantidad y costo promedio ponderado.
   * Registra el movimiento en `kardex_movimientos` y crea el asiento en `asientos_cabecera/asientos_detalle` en una sola transacción atómica.

---

## 5. Especificación del Backend REST (`server/`)

### 5.1. Módulos y Endpoints
* **Configuración y Catálogos:**
  * `GET/POST /api/empresas`
  * `GET/POST/PUT/DELETE /api/plan-cuentas` (incluye seeder estándar Carchi)
  * `GET/POST /api/productos`
* **Inventarios (Kárdex):**
  * `GET /api/inventario/movimientos?productoId=&periodo=`
  * `POST /api/inventario/movimientos` (registra compra, venta o devolución; calcula costo promedio y genera el asiento contable correspondiente)
* **Libro Diario:**
  * `GET /api/contabilidad/asientos?periodo=&tipo=`
  * `POST /api/contabilidad/asientos` (validación de partida doble y llamada a RPC)
* **Reportes Financieros (Cálculo Dinámico al Vuelo):**
  * `GET /api/reportes/mayor?cuentaId=&periodo=` (calcula saldo móvil según naturaleza)
  * `GET /api/reportes/balance-comprobacion?periodo=` (excluye asientos de cierre para ver balance antes/después de ajustes)
  * `GET /api/reportes/estado-resultados?periodo=` (calcula ingresos - costos - gastos = utilidad neta; excluye asientos de cierre)
  * `GET /api/reportes/situacion-financiera?periodo=` (calcula activos, pasivos y patrimonio; si no hay cierre ejecutado, inyecta dinámicamente la utilidad calculada del Estado de Resultados)
* **Cierre Contable:**
  * `POST /api/contabilidad/cierre-anual` (genera asiento de cierre compensatorio de cuentas 4 y 5 contra Utilidad del Ejercicio)

---

## 6. Especificación del Frontend (`client/`)

* **Estructura:**
  * Carpeta `client/` para la aplicación Astro.
  * Configuración de proxy / cliente HTTP para consumir el servidor en `http://localhost:3001/api`.
* **Componentes React Interactivos:**
  * `LibroDiarioForm.tsx`: Formulario dinámico con filas de detalle (selector de cuenta con búsqueda, debe, haber), sumatorias automáticas y badge de cuadre en vivo (verde = cuadra, rojo = descuadrado con diferencia).
  * `KardexView.tsx`: Selector de producto con tabla de tres columnas compuestas (Entradas, Salidas, Saldos) con unidades, costo unitario y total. Botón para nuevo movimiento (Compra / Venta / Devolución).
  * `ReporteExportToolbar.tsx`: Barra de acciones para imprimir / exportar a PDF o Excel.
* **Páginas Astro SSR:**
  * `/contabilidad/diario`: Registro y visualización del Libro Diario.
  * `/inventario/kardex`: Kárdex de mercaderías.
  * `/reportes/mayor`: Libro Mayor con filtro por cuenta.
  * `/reportes/balance-comprobacion`: Balance de Comprobación Ajustado.
  * `/reportes/estado-resultados`: Estado de Resultados clasificado.
  * `/reportes/situacion-financiera`: Balance General clasificado.
  * `/contabilidad/cierre`: Módulo de ejecución del Asiento de Cierre.

---

## 7. Decisiones Técnicas del Constructor (Builder Calls)
1. **Manejo de Transacciones:** Implementación en Supabase vía RPC en PL/pgSQL para garantizar atomicidad sin necesidad de conexión TCP directa a la base de datos.
2. **Cálculo de Reportes sin Doble Contabilización:** Los reportes filtran asientos con `tipo != 'cierre'` para reflejar los ingresos y gastos reales del periodo. En el Estado de Situación Financiera, si ya existe un asiento de cierre para el periodo, la utilidad se toma directamente de la cuenta patrimonial cerrada; si aún no hay cierre, se calcula dinámicamente del Estado de Resultados.
3. **Inmutabilidad:** Los asientos son estrictamente inmutables; los ajustes se realizan con nuevos asientos de tipo `'ajuste'`, garantizando pista de auditoría contable.
4. **Devoluciones en Compra:** Admitidas en el Kárdex con costo unitario de compra original conforme al modelo Carchi.

# Technical Requirements Document (TRD) - Arquitectura y Diseño

## 1. Arquitectura del Sistema
Arquitectura Desacoplada (Cliente-Servidor) orientada a micro-servicios lógicos.
*   **Frontend (Presentación):** Astro (con componentes React para vistas reactivas como el Libro Diario).
*   **Backend (Lógica de Negocio):** Web API REST en C# con .NET 8 utilizando Entity Framework Core.
*   **Base de Datos (Persistencia):** PostgreSQL en Supabase.
*   **Seguridad:** JSON Web Tokens (JWT) manejados vía middleware en .NET y Supabase Auth.

## 2. Diseño de Base de Datos (Modelo Relacional)
Aplicando 3FN (Tercera Forma Normal) para evitar redundancias en los saldos.

### 2.1. Esquema Configuración
*   `usuarios` (id, email, password_hash, rol_id)
*   `roles` (id, nombre)
*   `empresas` (id, ruc, razon_social, estado)
*   `plan_cuentas` (id, empresa_id, codigo, nombre, tipo, es_movimiento, parent_id)

### 2.2. Esquema Inventario (Kárdex)
*   `productos` (id, empresa_id, codigo, nombre)
*   `kardex_movimientos` (id, producto_id, fecha, tipo_operacion [entrada/salida], cantidad, costo_unitario, costo_total, saldo_cantidad, saldo_costo_unitario, saldo_costo_total)

### 2.3. Esquema Contable
*   `asientos_cabecera` (id, empresa_id, fecha, concepto_general, estado)
*   `asientos_detalle` (id, asiento_cabecera_id, cuenta_id, debe, haber, orden)

*(Nota Arquitectónica: Mayor, Balances y Estados Financieros **NO** tendrán tablas. Serán calculados en el backend usando vistas SQL o consultas LINQ en memoria para asegurar integridad absoluta de los datos).*

## 3. Especificación de Endpoints (C# .NET 8 API)

### 3.1. API de Kárdex y Lógica
*   `POST /api/inventario/movimiento`
    *   *Payload:* `{ productoId, tipo, cantidad, valorTotalComprado }`
    *   *Lógica C#:* 
        1. Consulta el último `saldo_cantidad` y `saldo_costo_total`.
        2. Si es Entrada: Suma cantidades y valores, recalcula `saldo_costo_unitario`.
        3. Si es Salida: Usa el `saldo_costo_unitario` actual para costear la venta, resta cantidades.
        4. Transacción de BD (Atomicidad): Guarda el movimiento en Kárdex y dispara el registro en `asientos_cabecera` y `asientos_detalle` (Costo de Ventas).

### 3.2. API Transaccional (Diario)
*   `POST /api/contabilidad/asientos`
    *   *Regla de Negocio:* El backend C# DEBE sumar todos los valores del "Debe" y del "Haber" del payload. Si `Suma(Debe) != Suma(Haber)`, la API retorna `400 Bad Request` y no impacta la base de datos.

### 3.3. API de Agregación Financiera (Consultas LINQ / Dapper)
*   `GET /api/reportes/mayor/{cuentaId}`: Filtra `asientos_detalle` y calcula un _running total_ (saldo móvil).
*   `GET /api/reportes/balance-comprobacion`: Agrupa `SUM(debe)` y `SUM(haber)` agrupado por `cuenta_id`.
*   `GET /api/reportes/estado-resultados`: Consulta solo cuentas tipo "Ingreso", "Costo", "Gasto".
*   `GET /api/reportes/situacion-financiera`: Consulta Activos, Pasivos y Patrimonio. Incorpora el neto del Estado de Resultados de forma computada.

### 3.4. API de Cierre (Batch Process)
*   `POST /api/contabilidad/cierre-anual`
    *   *Lógica C#:* Ejecuta un proceso (Strored Procedure o Transaction en EF Core) que lee todas las cuentas 4 (Ingresos) y 5 (Gastos), genera un asiento compensatorio (Haber para Gastos, Debe para Ingresos), y registra la diferencia en la cuenta "Utilidad del Ejercicio" (Patrimonio).

## 4. Requerimientos de Frontend (Astro + React)
*   **Gestión de Estado (Libro Diario):** Utilizar `useState` o `useReducer` de React incrustado en Astro (`client:load`) para el formulario del Libro Diario, permitiendo al usuario agregar o quitar filas dinámicamente y calculando la sumatoria en el frontend antes de enviar a la API.
*   **Renderizado (Reportes):** Utilizar SSR de Astro para cargar los Estados Financieros pesados. Astro hará el `fetch` al backend C# desde el servidor, entregando al navegador un HTML limpio y ultra rápido, ideal para exportar a PDF o Excel.
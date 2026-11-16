# Product Requirements Document (PRD) - Sistema Contable Integral

## 1. Visión y Propósito
El objetivo de este producto es desarrollar un sistema web ERP contable bajo una arquitectura Cliente-Servidor. El sistema automatizará el ciclo contable completo de una entidad, reemplazando la gestión en hojas de cálculo (basado en el modelo "Ciclo_contable_Carchi_final") por una plataforma multiusuario, segura, auditable y con procesamiento en tiempo real.

## 2. Usuarios y Roles
*   **Administrador:** Configura empresas, gestiona usuarios y roles.
*   **Contador:** Realiza registros en el diario, gestiona el plan de cuentas, controla el kárdex y aprueba los cierres.
*   **Auditor (Opcional a futuro):** Rol de solo lectura para revisar los estados financieros.

## 3. Módulos y Requerimientos Funcionales (Core Business)

### 3.1. Configuración Base
*   **Autenticación y Roles:** Login, registro y protección de módulos según el nivel de acceso.
*   **Gestión de Empresa:** CRUD para registrar los datos del ente contable (RUC, Razón Social, Período Fiscal).
*   **Plan de Cuentas:** 
    *   Estructura jerárquica (Activos, Pasivos, Patrimonio, Ingresos, Gastos, Costos).
    *   Validación para asegurar que solo las cuentas "de movimiento" (nivel inferior) puedan recibir transacciones.

### 3.2. Gestión de Inventarios (Kárdex)
*   **Método de Valoración:** Implementación estricta del método de **Promedio Ponderado**.
*   **Registro de Movimientos:** Interfaz para registrar Entradas (Compras) y Salidas (Ventas).
*   **Cálculo Automático:** El sistema debe calcular automáticamente el costo unitario promedio después de cada entrada y asignar el costo de ventas en cada salida.
*   **Integración Contable:** Cada movimiento en el Kárdex debe generar automáticamente un asiento (o sugerirlo) en el Libro Diario.

### 3.3. Ciclo Contable (Transaccional)
*   **Libro Diario:**
    *   Interfaz para ingresar asientos manuales y automáticos.
    *   **Restricción de Integridad:** El sistema *no* debe permitir guardar un asiento si la suma de la columna "Debe" no es exactamente igual a la columna "Haber" (Principio de Partida Doble).
    *   Campos obligatorios: Fecha, Cuenta, Concepto (Glosa), Debe/Haber.

### 3.4. Ciclo Contable (Reportes y Agregación)
*   **Libro Mayor:**
    *   Generación automática consolidando todas las transacciones del Libro Diario por cada cuenta contable.
    *   Cálculo de saldo deudor o acreedor en tiempo real.
*   **Balance de Comprobación Ajustado:**
    *   Reporte que liste todas las cuentas con movimientos, mostrando sumas del Debe, sumas del Haber y el saldo ajustado final.
*   **Estados Financieros (Automáticos):**
    *   **Estado de Resultados:** Agrupación exclusiva de cuentas de Ingresos, Costos y Gastos para determinar la Utilidad o Pérdida del ejercicio.
    *   **Estado de Situación Financiera (Balance General):** Agrupación de Activos, Pasivos y Patrimonio. Debe incorporar automáticamente la utilidad/pérdida obtenida en el Estado de Resultados para que el balance cuadre.
*   **Asientos de Cierre:**
    *   Módulo que, con un solo clic o proceso por lotes al final del período, genere los asientos para liquidar (dejar en cero) las cuentas de resultados (Ingresos/Gastos) contra la cuenta de "Utilidad/Pérdida del Ejercicio".
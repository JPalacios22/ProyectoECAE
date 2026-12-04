import {
    calcularLibroMayor,
    calcularBalanceComprobacion,
    calcularEstadoResultados,
    calcularSituacionFinanciera,
} from '../src/services/reportesService.ts';
import { generarAsientosCierre } from '../src/services/cierreService.ts';
import type { CuentaReporte, AsientoDetalleRow } from '../src/types/reporting.ts';

function runReportesTests() {
    console.log('--- Probando Motor de Reportes Financieros (Cálculo al vuelo 3FN) ---');

    // Cuentas del catálogo Carchi
    const cuentas: CuentaReporte[] = [
        { id: '1.1.1', codigo: '1.1.1', nombre: 'Caja', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estadoFinanciero: 'situacion_financiera', esMovimiento: true },
        { id: '1.1.3', codigo: '1.1.3', nombre: 'Bancos', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estadoFinanciero: 'situacion_financiera', esMovimiento: true },
        { id: '1.1.4', codigo: '1.1.4', nombre: 'Inventario de mercaderías', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estadoFinanciero: 'situacion_financiera', esMovimiento: true },
        { id: '1.1.6', codigo: '1.1.6', nombre: 'Provisión cuentas incobrables', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'acreedora', estadoFinanciero: 'situacion_financiera', esMovimiento: true },
        { id: '2.1.1', codigo: '2.1.1', nombre: 'Proveedores', grupo: 'Pasivo corriente', tipo: 'Pasivo', naturaleza: 'acreedora', estadoFinanciero: 'situacion_financiera', esMovimiento: true },
        { id: '3.1.1', codigo: '3.1.1', nombre: 'Capital social', grupo: 'Patrimonio', tipo: 'Patrimonio', naturaleza: 'acreedora', estadoFinanciero: 'situacion_financiera', esMovimiento: true },
        { id: '3.4.3', codigo: '3.4.3', nombre: 'Utilidad del ejercicio', grupo: 'Patrimonio', tipo: 'Patrimonio', naturaleza: 'acreedora', estadoFinanciero: 'situacion_financiera', esMovimiento: true },
        { id: '4.1.1', codigo: '4.1.1', nombre: 'Ventas', grupo: 'Ingresos operacionales', tipo: 'Ingresos', naturaleza: 'acreedora', estadoFinanciero: 'resultados', esMovimiento: true },
        { id: '5.1.1', codigo: '5.1.1', nombre: 'Costo de ventas', grupo: 'Costo de ventas', tipo: 'Costos', naturaleza: 'deudora', estadoFinanciero: 'resultados', esMovimiento: true },
        { id: '5.2.1', codigo: '5.2.1', nombre: 'Gasto sueldos', grupo: 'Gastos de administración', tipo: 'Gastos', naturaleza: 'deudora', estadoFinanciero: 'resultados', esMovimiento: true },
    ];

    const cuentasMap = new Map<string, CuentaReporte>(cuentas.map(c => [c.id, c]));

    // Transacciones del ciclo contable
    const detalles: AsientoDetalleRow[] = [
        // Asiento 1: Apertura (Caja $5000, Bancos $50000, Inventario $10000 vs Capital $65000)
        { id: 'd1', asientoId: 'a1', numeroAsiento: 1, fecha: '2026-12-01', tipoAsiento: 'apertura', concepto: 'Apertura', cuentaId: '1.1.1', debe: 5000, haber: 0 },
        { id: 'd2', asientoId: 'a1', numeroAsiento: 1, fecha: '2026-12-01', tipoAsiento: 'apertura', concepto: 'Apertura', cuentaId: '1.1.3', debe: 50000, haber: 0 },
        { id: 'd3', asientoId: 'a1', numeroAsiento: 1, fecha: '2026-12-01', tipoAsiento: 'apertura', concepto: 'Apertura', cuentaId: '1.1.4', debe: 10000, haber: 0 },
        { id: 'd4', asientoId: 'a1', numeroAsiento: 1, fecha: '2026-12-01', tipoAsiento: 'apertura', concepto: 'Apertura', cuentaId: '3.1.1', debe: 0, haber: 65000 },

        // Asiento 2: Venta contado $16,005 (Caja $16,005 vs Ventas $16,005)
        { id: 'd5', asientoId: 'a2', numeroAsiento: 2, fecha: '2026-12-05', tipoAsiento: 'operacion', concepto: 'Venta mercadería', cuentaId: '1.1.1', debe: 16005, haber: 0 },
        { id: 'd6', asientoId: 'a2', numeroAsiento: 2, fecha: '2026-12-05', tipoAsiento: 'operacion', concepto: 'Venta mercadería', cuentaId: '4.1.1', debe: 0, haber: 16005 },

        // Asiento 3: Costo de Ventas $8,000 (Costo de ventas $8,000 vs Inventario $8,000)
        { id: 'd7', asientoId: 'a3', numeroAsiento: 3, fecha: '2026-12-05', tipoAsiento: 'operacion', concepto: 'Costo venta', cuentaId: '5.1.1', debe: 8000, haber: 0 },
        { id: 'd8', asientoId: 'a3', numeroAsiento: 3, fecha: '2026-12-05', tipoAsiento: 'operacion', concepto: 'Costo venta', cuentaId: '1.1.4', debe: 0, haber: 8000 },

        // Asiento 4: Gasto de administración sueldos $2,000 (Gasto $2,000 vs Bancos $2,000)
        { id: 'd9', asientoId: 'a4', numeroAsiento: 4, fecha: '2026-12-20', tipoAsiento: 'operacion', concepto: 'Pago sueldos', cuentaId: '5.2.1', debe: 2000, haber: 0 },
        { id: 'd10', asientoId: 'a4', numeroAsiento: 4, fecha: '2026-12-20', tipoAsiento: 'operacion', concepto: 'Pago sueldos', cuentaId: '1.1.3', debe: 0, haber: 2000 },

        // Asiento 5: Ajuste Provisión incobrables $100 (Gasto $100 vs Provisión reguladora $100)
        { id: 'd11', asientoId: 'a5', numeroAsiento: 5, fecha: '2026-12-31', tipoAsiento: 'ajuste', concepto: 'Ajuste incobrables', cuentaId: '5.2.1', debe: 100, haber: 0 },
        { id: 'd12', asientoId: 'a5', numeroAsiento: 5, fecha: '2026-12-31', tipoAsiento: 'ajuste', concepto: 'Ajuste incobrables', cuentaId: '1.1.6', debe: 0, haber: 100 },
    ];

    // 1. Probar Mayor
    const mayor = calcularLibroMayor(detalles, cuentasMap);
    const mayorCaja = mayor.get('1.1.1');
    if (!mayorCaja || mayorCaja.saldoFinal !== 21005) {
        throw new Error(`Mayor de Caja incorrecto: esperado 21005, obtenido ${mayorCaja?.saldoFinal}`);
    }

    // 2. Probar Balance de Comprobación
    const balance = calcularBalanceComprobacion(mayor);
    if (Math.abs(balance.totalDebe - balance.totalHaber) > 0.01) {
        throw new Error(`Balance de comprobación descuadrado: Debe ${balance.totalDebe} != Haber ${balance.totalHaber}`);
    }
    if (Math.abs(balance.totalSaldoDeudor - balance.totalSaldoAcreedor) > 0.01) {
        throw new Error(`Saldos deudor/acreedor descuadrados: ${balance.totalSaldoDeudor} vs ${balance.totalSaldoAcreedor}`);
    }

    // 3. Probar Estado de Resultados
    // Ingresos: 16005, Costo: 8000 -> Utilidad Bruta: 8005. Gastos: 2100 -> Utilidad Neta: 5905
    const resultados = calcularEstadoResultados(mayor);
    if (resultados.utilidadBruta !== 8005 || resultados.utilidadNeta !== 5905) {
        throw new Error(`Estado de Resultados incorrecto: Bruta ${resultados.utilidadBruta}, Neta ${resultados.utilidadNeta}`);
    }

    // 4. Probar Situación Financiera
    // Activo: Caja (21005) + Bancos (48000) + Inventario (2000) - Provisión (100) = 70905
    // Pasivo: 0, Patrimonio: Capital (65000) + Utilidad Neta (5905) = 70905 -> Ecuación cuadrada!
    const situacion = calcularSituacionFinanciera(mayor, resultados.utilidadNeta);
    if (Math.abs(situacion.totalActivo - (situacion.totalPasivo + situacion.totalPatrimonio)) > 0.01) {
        throw new Error(`Ecuación contable descuadrada: Activo ${situacion.totalActivo} != Pasivo+Patrimonio ${situacion.totalPasivo + situacion.totalPatrimonio}`);
    }

    // 5. Probar generador de Asiento de Cierre
    const asientosCierre = generarAsientosCierre(mayor, {
        empresaId: 'emp-1',
        periodo: '2026-12',
        fecha: '2026-12-31',
        cuentaUtilidadId: '3.4.3',
        cuentaResumenId: '6.1',
    });
    if (asientosCierre.some((a) => a.cabecera.tipo !== 'cierre' || a.detalles.length < 2)) {
        throw new Error('Asiento de cierre inválido');
    }

    console.log('✓ Todas las pruebas del Motor de Reportes Financieros pasaron exitosamente (PASS)');
}

function runCasosDeSigno() {
    const cta = (codigo: string, tipo: CuentaReporte['tipo'], naturaleza: CuentaReporte['naturaleza'], grupo = ''): CuentaReporte => ({
        id: codigo, codigo, nombre: codigo, grupo, tipo, naturaleza,
        estadoFinanciero: codigo.startsWith('4') || codigo.startsWith('5') ? 'resultados' : 'situacion_financiera',
        esMovimiento: true,
    });
    const fila = (cuentaId: string, debe: number, haber: number): AsientoDetalleRow => ({
        id: cuentaId + debe + haber, asientoId: 'a1', numeroAsiento: 1, fecha: '2026-12-01',
        tipoAsiento: 'operacion', concepto: '', cuentaId, debe, haber,
    });

    // Banco sobregirado: capital 1000 en caja, luego 1500 de bancos a caja. Activo real = 2500 - 1500 = 1000.
    const mapaSF = new Map(['1.1.1', '1.1.3', '3.1.1'].map((c) => [c, cta(c, c.startsWith('3') ? 'Patrimonio' : 'Activo', c.startsWith('3') ? 'acreedora' : 'deudora')]));
    const sf = calcularSituacionFinanciera(calcularLibroMayor(
        [fila('1.1.1', 1000, 0), fila('3.1.1', 0, 1000), fila('1.1.1', 1500, 0), fila('1.1.3', 0, 1500)], mapaSF), 0);
    if (sf.totalActivo !== 1000 || !sf.cuadraEcuacion) {
        throw new Error(`Banco sobregirado mal reportado: activo ${sf.totalActivo}, cuadra ${sf.cuadraEcuacion}`);
    }

    // Devolución en ventas (4.1.x con saldo deudor) resta del ingreso, igual que en el asiento de cierre.
    const mapaER = new Map([cta('4.1.1', 'Ingresos', 'acreedora'), cta('4.1.9', 'Ingresos', 'deudora'), cta('1.1.1', 'Activo', 'deudora'), cta('3.4.3', 'Patrimonio', 'acreedora')].map((c) => [c.id, c]));
    const mayorER = calcularLibroMayor([fila('1.1.1', 1000, 0), fila('4.1.1', 0, 1000), fila('4.1.9', 100, 0), fila('1.1.1', 0, 100)], mapaER);
    const er = calcularEstadoResultados(mayorER);
    const cierre = generarAsientosCierre(mayorER, { empresaId: 'e', periodo: '2026-12', fecha: '2026-12-31', cuentaUtilidadId: '3.4.3', cuentaResumenId: '6.1' });
    const utilidadCierre = cierre.flatMap((a) => a.detalles).find((d) => d.cuenta_id === '3.4.3')?.haber;
    if (er.utilidadNeta !== 900 || utilidadCierre !== 900) {
        throw new Error(`Devolución en ventas mal reportada: ER ${er.utilidadNeta}, cierre ${utilidadCierre}`);
    }
    console.log('✓ Saldos contrarios (sobregiro, devolución en ventas) se reportan con signo correcto');
}

runReportesTests();
runCasosDeSigno();

// Reproduce el Excel "Ciclo_contable_Carchi_final" completo con el motor del sistema y compara contra sus valores.
// Datos de entrada (kárdex y diario) en fixtures/carchi.json, extraídos de las hojas "Kárdex" y "Diario".
import { readFileSync } from 'node:fs';
import { calcularPromedioPonderado } from '../src/services/kardexCalculator.ts';
import { validarPartidaDoble } from '../src/services/contabilidadValidator.ts';
import {
    calcularLibroMayor,
    calcularBalanceAjustado,
    calcularEstadoResultados,
    calcularSituacionFinanciera,
} from '../src/services/reportesService.ts';
import { generarAsientosCierre } from '../src/services/cierreService.ts';
import { CUENTAS_CARCHI } from '../src/routes/seedRoutes.ts';
import type { CuentaReporte, AsientoDetalleRow } from '../src/types/reporting.ts';
import type { SaldoKardex, TipoOperacionKardex } from '../src/types/accounting.ts';

const datos = JSON.parse(readFileSync(new URL('./fixtures/carchi.json', import.meta.url), 'utf8')) as {
    diario: Array<[number, number, AsientoDetalleRow['tipoAsiento'], string, number, number]>;
    kardex: Record<string, Array<[number, TipoOperacionKardex, number, number | null]>>;
};

function igual(actual: number, esperado: number, que: string) {
    if (Math.abs(actual - esperado) > 0.005) throw new Error(`${que}: se esperaba ${esperado}, se obtuvo ${actual}`);
}

// 1. Kárdex (hoja "Kárdex"): saldos finales y costo de cada venta
const esperadoKardex: Record<string, { cantidad: number; costo: number; total: number; ventas: number[] }> = {
    'Refrigeradora Ecasa 12 pies': { cantidad: 27, costo: 451.92, total: 12201.96, ventas: [3615.36, 1807.68] },
    'Televisor Sony 14 pulgadas': { cantidad: 37, costo: 335.21, total: 12402.69, ventas: [2011.26, 1676.05] },
    'Cocina Ecasa 4 quemadores': { cantidad: 25, costo: 278.42, total: 6960.54, ventas: [1948.94, 1670.52] },
};
let totalInventario = 0;
for (const [producto, movimientos] of Object.entries(datos.kardex)) {
    let saldo: SaldoKardex = { cantidad: 0, costoUnitario: 0, costoTotal: 0 };
    const ventas: number[] = [];
    for (const [, tipo, cantidad, costo] of movimientos) {
        const r = calcularPromedioPonderado(saldo, { tipo, cantidad, costoUnitarioCompra: costo ?? undefined });
        if (tipo === 'salida') ventas.push(r.costoTotal);
        saldo = { cantidad: r.saldoCantidad, costoUnitario: r.saldoCostoUnitario, costoTotal: r.saldoCostoTotal };
    }
    const e = esperadoKardex[producto];
    igual(saldo.cantidad, e.cantidad, `${producto} existencia`);
    igual(saldo.costoUnitario, e.costo, `${producto} costo promedio`);
    igual(saldo.costoTotal, e.total, `${producto} saldo USD`);
    e.ventas.forEach((v, i) => igual(ventas[i], v, `${producto} costo de la venta ${i + 1}`));
    totalInventario += saldo.costoTotal;
}
igual(totalInventario, 31565.19, 'Total inventario de mercaderías');
console.log('✓ Kárdex: saldos y costos de venta iguales al Excel');

// 2. Diario (hoja "Diario"): cada asiento cuadra
const cuentasMap = new Map<string, CuentaReporte>(CUENTAS_CARCHI.map((c) => [c.codigo, {
    id: c.codigo, codigo: c.codigo, nombre: c.nombre, grupo: c.grupo,
    tipo: c.tipo as CuentaReporte['tipo'], naturaleza: c.naturaleza,
    estadoFinanciero: c.estado_financiero as CuentaReporte['estadoFinanciero'], esMovimiento: true,
}]));
const filas: AsientoDetalleRow[] = datos.diario.map(([asiento, dia, tipo, codigo, debe, haber], i) => {
    if (!cuentasMap.has(codigo)) throw new Error(`La cuenta ${codigo} del Diario no está en el plan Carchi`);
    return {
        id: String(i), asientoId: String(asiento), numeroAsiento: asiento,
        fecha: `2026-12-${String(dia).padStart(2, '0')}`, tipoAsiento: tipo, concepto: '', cuentaId: codigo, debe, haber,
    };
});
const asientos = Map.groupBy(filas, (f) => f.numeroAsiento);
igual(asientos.size, 29, 'Número de asientos');
for (const [n, lineas] of asientos) {
    const v = validarPartidaDoble(lineas);
    if (!v.valido) throw new Error(`Asiento ${n}: ${v.mensaje}`);
}
console.log('✓ Diario: 29 asientos, todos cuadran');

// 3. Balance de comprobación ajustado (hoja "Balance Comprobación Ajustado")
const b = calcularBalanceAjustado(filas, cuentasMap);
igual(b.antesDeAjustes.totalDebe, 226170.56, 'Sumas antes de ajustes');
igual(b.antesDeAjustes.totalSaldoDeudor, 180043.25, 'Saldos antes de ajustes');
igual(b.ajustes.totalDebe, 3275.24, 'Ajustes debe');
igual(b.ajustes.totalHaber, 3275.24, 'Ajustes haber');
igual(b.ajustado.totalSaldoDeudor, 183283.49, 'Saldo deudor ajustado');
igual(b.ajustado.totalSaldoAcreedor, 183283.49, 'Saldo acreedor ajustado');
console.log('✓ Balance de comprobación ajustado igual al Excel');

// 4. Estado de resultados (hoja "Resultados")
const mayor = calcularLibroMayor(filas, cuentasMap, true);
const er = calcularEstadoResultados(mayor);
igual(er.totalIngresosOperacionales, 16005, 'Ingresos operacionales');
igual(er.totalCostoVentas, 12729.81, 'Costo de ventas');
igual(er.utilidadBruta, 3275.19, 'Utilidad bruta');
igual(er.totalOtrosIngresosOperacionales, 3000, 'Otros ingresos operacionales');
igual(er.totalGastosAdministracion, 5798.99, 'Gastos de administración');
igual(er.totalGastosVentas, 150, 'Gastos de ventas');
igual(er.utilidadOperacional, 326.2, 'Utilidad operacional');
igual(er.totalOtrosIngresos, 45, 'Ingresos no operacionales');
igual(er.totalOtrosGastos, 68, 'Gastos financieros');
igual(er.utilidadNeta, 303.2, 'Utilidad del ejercicio');
console.log('✓ Estado de resultados igual al Excel');

// 5. Estado de situación financiera (hoja "Situación financiera")
const sf = calcularSituacionFinanciera(mayor, er.utilidadNeta);
igual(sf.activosCorrientes.total, 145323.45, 'Activo corriente');
igual(sf.activosNoCorrientes.total, 18513, 'Activo no corriente');
igual(sf.totalActivo, 163836.45, 'Total activo');
igual(sf.totalPasivo, 36478.25, 'Total pasivo');
igual(sf.totalPatrimonio, 127358.2, 'Total patrimonio');
if (!sf.cuadraEcuacion) throw new Error('Activo ≠ Pasivo + Patrimonio');
console.log('✓ Estado de situación financiera igual al Excel');

// 6. Asientos de cierre (hoja "Cierre")
const cierre = generarAsientosCierre(mayor, {
    empresaId: 'carchi', periodo: '2026-12', fecha: '2026-12-31', cuentaUtilidadId: '3.4.3', cuentaResumenId: '6.1',
});
igual(cierre.length, 3, 'Asientos de cierre');
const sumar = (campo: 'debe' | 'haber') => cierre.flatMap((a) => a.detalles).reduce((s, d) => s + d[campo], 0);
igual(sumar('debe'), 38100, 'Cierre debe');
igual(sumar('haber'), 38100, 'Cierre haber');
const linea = (i: number, cuenta: string) => cierre[i].detalles.find((d) => d.cuenta_id === cuenta)!;
igual(linea(0, '6.1').haber, 19050, 'Ingresos cerrados contra 6.1');
igual(linea(1, '6.1').debe, 18746.8, 'Costos y gastos cerrados contra 6.1');
igual(linea(2, '3.4.3').haber, 303.2, 'Utilidad trasladada al patrimonio');
for (const a of cierre) {
    if (!validarPartidaDoble(a.detalles.map((d) => ({ cuentaId: d.cuenta_id, debe: d.debe, haber: d.haber }))).valido) {
        throw new Error(`Asiento de cierre descuadrado: ${a.cabecera.concepto_general}`);
    }
}
console.log('✓ Asientos de cierre iguales al Excel');
console.log('\nCiclo contable Carchi PASS.');

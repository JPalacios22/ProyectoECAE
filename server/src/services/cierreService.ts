import type { MayorCuentaResult, ConfigCierre, AsientoCierrePayload } from '../types/reporting.ts';
import { round } from './contabilidadValidator.ts';

type Linea = AsientoCierrePayload['detalles'][number];

// Asientos de cierre como en la hoja "Cierre" del Excel Carchi:
//   1. Cierre de las cuentas de ingreso (clase 4) contra 6.1 Resumen de pérdidas y ganancias
//   2. Cierre de las cuentas de costo y gasto (clase 5) contra 6.1
//   3. Traslado del saldo de 6.1 (utilidad o pérdida) a la cuenta patrimonial de utilidad
export function generarAsientosCierre(
    mayorMap: Map<string, MayorCuentaResult>,
    config: ConfigCierre
): AsientoCierrePayload[] {
    const { empresaId, periodo, fecha, cuentaUtilidadId, cuentaResumenId } = config;

    const entradas = [...mayorMap.values()].sort((a, b) =>
        a.cuenta.codigo.localeCompare(b.cuenta.codigo, undefined, { numeric: true }));

    // Deja en cero cada cuenta de la clase: su saldo acreedor se debita y su saldo deudor se acredita
    const liquidar = (clase: string) => {
        const lineas: Linea[] = [];
        let neto = 0; // haber − debe de las cuentas liquidadas
        for (const { cuenta, saldoDeudor, saldoAcreedor } of entradas) {
            if (!cuenta.codigo.startsWith(clase)) continue;
            if (saldoAcreedor > 0) lineas.push({ cuenta_id: cuenta.id, debe: saldoAcreedor, haber: 0, orden: 0 });
            if (saldoDeudor > 0) lineas.push({ cuenta_id: cuenta.id, debe: 0, haber: saldoDeudor, orden: 0 });
            neto = round(neto + saldoAcreedor - saldoDeudor);
        }
        return { lineas, neto };
    };
    const contraResumen = (neto: number): Linea =>
        neto >= 0
            ? { cuenta_id: cuentaResumenId, debe: 0, haber: neto, orden: 0 }
            : { cuenta_id: cuentaResumenId, debe: -neto, haber: 0, orden: 0 };

    const ingresos = liquidar('4');
    const gastos = liquidar('5');
    if (ingresos.lineas.length === 0 && gastos.lineas.length === 0) {
        throw new Error('No hay saldos en cuentas de resultados para liquidar.');
    }

    const asiento = (concepto: string, lineas: Linea[]): AsientoCierrePayload => ({
        cabecera: { empresa_id: empresaId, fecha, periodo, tipo: 'cierre', concepto_general: concepto },
        detalles: lineas.map((l, i) => ({ ...l, orden: i + 1 })),
    });

    const asientos: AsientoCierrePayload[] = [];
    if (ingresos.lineas.length > 0) {
        asientos.push(asiento('Cierre de las cuentas de ingreso', [...ingresos.lineas, contraResumen(ingresos.neto)]));
    }
    if (gastos.lineas.length > 0) {
        asientos.push(asiento('Cierre de las cuentas de costo y gasto', [contraResumen(gastos.neto), ...gastos.lineas]));
    }

    const utilidad = round(ingresos.neto + gastos.neto);
    if (utilidad !== 0) {
        const monto = Math.abs(utilidad);
        asientos.push(asiento('Traslado de la utilidad (pérdida) del ejercicio al patrimonio', utilidad > 0
            ? [{ cuenta_id: cuentaResumenId, debe: monto, haber: 0, orden: 0 }, { cuenta_id: cuentaUtilidadId, debe: 0, haber: monto, orden: 0 }]
            : [{ cuenta_id: cuentaUtilidadId, debe: monto, haber: 0, orden: 0 }, { cuenta_id: cuentaResumenId, debe: 0, haber: monto, orden: 0 }]));
    }
    return asientos;
}

import type { MayorCuentaResult, ConfigCierre, AsientoCierrePayload } from '../types/reporting.ts';

function round(value: number, decimals: number = 2): number {
    const factor = 10 ** decimals;
    return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function generarAsientoCierrePayload(
    mayorMap: Map<string, MayorCuentaResult>,
    config: ConfigCierre
): AsientoCierrePayload {
    const { empresaId, periodo, fecha, cuentaUtilidadId } = config;

    const detalles: Array<{
        cuenta_id: string;
        debe: number;
        haber: number;
        orden: number;
    }> = [];

    let orden = 1;
    let sumaDebe = 0;
    let sumaHaber = 0;

    for (const entry of mayorMap.values()) {
        const { cuenta, saldoDeudor, saldoAcreedor } = entry;
        const codigo = cuenta.codigo;

        // Solo liquidar cuentas de resultados (clases 4 y 5)
        if (cuenta.estadoFinanciero !== 'resultados' && !codigo.startsWith('4') && !codigo.startsWith('5')) {
            continue;
        }

        // Ingresos: suelen tener saldo acreedor -> para liquidar (dejar en 0) se DEBITAN
        if (saldoAcreedor > 0) {
            detalles.push({
                cuenta_id: cuenta.id,
                debe: saldoAcreedor,
                haber: 0,
                orden: orden++,
            });
            sumaDebe = round(sumaDebe + saldoAcreedor);
        }

        // Costos y Gastos: suelen tener saldo deudor -> para liquidar (dejar en 0) se ACREDITAN
        if (saldoDeudor > 0) {
            detalles.push({
                cuenta_id: cuenta.id,
                debe: 0,
                haber: saldoDeudor,
                orden: orden++,
            });
            sumaHaber = round(sumaHaber + saldoDeudor);
        }
    }

    if (detalles.length === 0) {
        throw new Error('No hay saldos en cuentas de resultados para liquidar.');
    }

    // Diferencia neta a la cuenta de Utilidad / Pérdida del Ejercicio
    const utilidadNeta = round(sumaDebe - sumaHaber);

    if (utilidadNeta > 0) {
        // Hubo ganancia: se acredita la cuenta patrimonial de utilidad
        detalles.push({
            cuenta_id: cuentaUtilidadId,
            debe: 0,
            haber: utilidadNeta,
            orden: orden++,
        });
        sumaHaber = round(sumaHaber + utilidadNeta);
    } else if (utilidadNeta < 0) {
        // Hubo pérdida: se debita la cuenta patrimonial
        const perdida = Math.abs(utilidadNeta);
        detalles.push({
            cuenta_id: cuentaUtilidadId,
            debe: perdida,
            haber: 0,
            orden: orden++,
        });
        sumaDebe = round(sumaDebe + perdida);
    }

    return {
        cabecera: {
            empresa_id: empresaId,
            fecha,
            periodo,
            tipo: 'cierre',
            concepto_general: `Asiento de Cierre del Ejercicio Fiscal ${periodo}`,
        },
        detalles,
    };
}

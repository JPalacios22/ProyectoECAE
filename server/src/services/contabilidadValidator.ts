import type { AsientoDetalleInput, ValidacionPartidaDobleResult } from '../types/accounting.ts';

export function round(value: number, decimals: number = 2): number {
    const factor = 10 ** decimals;
    return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function validarPartidaDoble(detalles: AsientoDetalleInput[]): ValidacionPartidaDobleResult {
    if (!Array.isArray(detalles) || detalles.length < 2) {
        return {
            valido: false,
            sumaDebe: 0,
            sumaHaber: 0,
            diferencia: 0,
            mensaje: 'Un asiento contable debe tener al menos 2 registros (partida doble).',
        };
    }

    let sumaDebe = 0;
    let sumaHaber = 0;

    for (const d of detalles) {
        const debe = Number(d.debe) || 0;
        const haber = Number(d.haber) || 0;

        if (debe < 0 || haber < 0) {
            return {
                valido: false,
                sumaDebe,
                sumaHaber,
                diferencia: 0,
                mensaje: 'Los valores de Debe y Haber no pueden ser negativos.',
            };
        }

        if (debe > 0 && haber > 0) {
            return {
                valido: false,
                sumaDebe,
                sumaHaber,
                diferencia: 0,
                mensaje: 'Una misma línea no puede tener valores simultáneos en Debe y Haber.',
            };
        }

        sumaDebe += debe;
        sumaHaber += haber;
    }

    sumaDebe = round(sumaDebe, 2);
    sumaHaber = round(sumaHaber, 2);
    const diferencia = round(Math.abs(sumaDebe - sumaHaber), 2);

    const valido = diferencia < 0.001;

    return {
        valido,
        sumaDebe,
        sumaHaber,
        diferencia,
        mensaje: valido
            ? undefined
            : `Asiento descuadrado: Debe ($${sumaDebe.toFixed(2)}) != Haber ($${sumaHaber.toFixed(2)}). Diferencia: $${diferencia.toFixed(2)}`,
    };
}

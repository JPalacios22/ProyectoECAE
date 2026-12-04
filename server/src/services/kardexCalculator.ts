import type { SaldoKardex, MovimientoKardexInput, ResultadoKardexMovimiento } from '../types/accounting.ts';

export function round(value: number, decimals: number): number {
    const factor = 10 ** decimals;
    return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function calcularPromedioPonderado(
    ultimoSaldo: SaldoKardex,
    movimiento: MovimientoKardexInput
): ResultadoKardexMovimiento {
    const { tipo, cantidad } = movimiento;
    if (cantidad <= 0) {
        throw new Error('La cantidad del movimiento debe ser mayor a 0');
    }

    const anteriorCant = ultimoSaldo.cantidad || 0;
    const anteriorTotal = ultimoSaldo.costoTotal || 0;
    const anteriorCostoUnit = ultimoSaldo.costoUnitario || 0;

    let costoUnitario = movimiento.costoUnitarioCompra || 0;
    let costoTotal = movimiento.costoTotalCompra || 0;
    let saldoCantidad = 0;
    let saldoCostoTotal = 0;
    let saldoCostoUnitario = 0;

    if (tipo === 'saldo_inicial' || tipo === 'entrada') {
        if (costoTotal <= 0 && costoUnitario > 0) {
            costoTotal = round(cantidad * costoUnitario, 2);
        } else if (costoUnitario <= 0 && costoTotal > 0) {
            costoUnitario = round(costoTotal / cantidad, 2);
        }

        saldoCantidad = round(anteriorCant + cantidad, 2);
        saldoCostoTotal = round(anteriorTotal + costoTotal, 2);
        saldoCostoUnitario = round(saldoCostoTotal / saldoCantidad, 2);

    } else if (tipo === 'salida') {
        if (cantidad > anteriorCant) {
            throw new Error(`Stock insuficiente para la salida. Solicitado: ${cantidad}, Disponible: ${anteriorCant}`);
        }

        costoUnitario = anteriorCostoUnit;
        costoTotal = round(cantidad * costoUnitario, 2);
        saldoCantidad = round(anteriorCant - cantidad, 2);
        saldoCostoTotal = round(anteriorTotal - costoTotal, 2);
        saldoCostoUnitario = saldoCantidad > 0 ? round(saldoCostoTotal / saldoCantidad, 2) : 0;

    } else if (tipo === 'devolucion_compra') {
        if (cantidad > anteriorCant) {
            throw new Error('No se puede devolver más unidades que el saldo en existencia.');
        }

        if (costoUnitario <= 0 && costoTotal > 0) {
            costoUnitario = round(costoTotal / cantidad, 2);
        } else if (costoTotal <= 0 && costoUnitario > 0) {
            costoTotal = round(cantidad * costoUnitario, 2);
        }

        saldoCantidad = round(anteriorCant - cantidad, 2);
        saldoCostoTotal = round(anteriorTotal - costoTotal, 2);
        saldoCostoUnitario = saldoCantidad > 0 ? round(saldoCostoTotal / saldoCantidad, 2) : 0;

    } else {
        throw new Error(`Tipo de operación desconocido: ${tipo}`);
    }

    return {
        cantidad,
        costoUnitario,
        costoTotal,
        saldoCantidad,
        saldoCostoUnitario,
        saldoCostoTotal,
    };
}

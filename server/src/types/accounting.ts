export type TipoOperacionKardex = 'saldo_inicial' | 'entrada' | 'salida' | 'devolucion_compra';

export interface SaldoKardex {
    cantidad: number;
    costoUnitario: number;
    costoTotal: number;
}

export interface MovimientoKardexInput {
    tipo: TipoOperacionKardex;
    cantidad: number;
    costoUnitarioCompra?: number;
    costoTotalCompra?: number;
}

export interface ResultadoKardexMovimiento {
    cantidad: number;
    costoUnitario: number;
    costoTotal: number;
    saldoCantidad: number;
    saldoCostoUnitario: number;
    saldoCostoTotal: number;
}

export interface AsientoDetalleInput {
    cuentaId: string;
    debe: number;
    haber: number;
    orden?: number;
}

export interface ValidacionPartidaDobleResult {
    valido: boolean;
    sumaDebe: number;
    sumaHaber: number;
    diferencia: number;
    mensaje?: string;
}

export interface CuentaReporte {
    id: string;
    codigo: string;
    nombre: string;
    grupo: string;
    tipo: 'Activo' | 'Pasivo' | 'Patrimonio' | 'Ingresos' | 'Gastos' | 'Costos' | 'Cierre';
    naturaleza: 'deudora' | 'acreedora';
    estadoFinanciero: 'situacion_financiera' | 'resultados';
    esMovimiento: boolean;
}

export interface AsientoDetalleRow {
    id: string;
    asientoId: string;
    numeroAsiento: number;
    fecha: string;
    tipoAsiento: 'apertura' | 'operacion' | 'ajuste' | 'cierre';
    concepto: string;
    cuentaId: string;
    debe: number;
    haber: number;
}

export interface MovimientoMayor {
    fecha: string;
    asientoId: string;
    numeroAsiento: number;
    tipoAsiento: string;
    concepto: string;
    debe: number;
    haber: number;
    saldoAcumulado: number;
}

export interface MayorCuentaResult {
    cuenta: CuentaReporte;
    movimientos: MovimientoMayor[];
    totalDebe: number;
    totalHaber: number;
    saldoDeudor: number;
    saldoAcreedor: number;
    saldoFinal: number;
}

export interface BalanceComprobacionFila {
    cuenta: CuentaReporte;
    sumaDebe: number;
    sumaHaber: number;
    saldoDeudor: number;
    saldoAcreedor: number;
}

export interface BalanceComprobacionResult {
    filas: BalanceComprobacionFila[];
    totalDebe: number;
    totalHaber: number;
    totalSaldoDeudor: number;
    totalSaldoAcreedor: number;
    cuadraSumas: boolean;
    cuadraSaldos: boolean;
}

export interface RubroResultado {
    codigo: string;
    nombre: string;
    monto: number;
}

export interface EstadoResultadosResult {
    ingresosOperacionales: RubroResultado[];
    totalIngresosOperacionales: number;
    costoVentas: RubroResultado[];
    totalCostoVentas: number;
    utilidadBruta: number;
    otrosIngresosOperacionales: RubroResultado[];
    totalOtrosIngresosOperacionales: number;
    gastosAdministracion: RubroResultado[];
    totalGastosAdministracion: number;
    gastosVentas: RubroResultado[];
    totalGastosVentas: number;
    otrosIngresos: RubroResultado[]; // ingresos no operacionales
    totalOtrosIngresos: number;
    otrosGastos: RubroResultado[]; // gastos financieros
    totalOtrosGastos: number;
    utilidadOperacional: number;
    utilidadNeta: number;
}

export interface RubroBalance {
    codigo: string;
    nombre: string;
    monto: number;
    esReguladora: boolean;
}

export interface GrupoBalance {
    nombre: string;
    rubros: RubroBalance[];
    total: number;
}

export interface SituacionFinancieraResult {
    activosCorrientes: GrupoBalance;
    activosNoCorrientes: GrupoBalance;
    totalActivo: number;
    pasivosCorrientes: GrupoBalance;
    pasivosNoCorrientes: GrupoBalance;
    totalPasivo: number;
    patrimonio: GrupoBalance;
    totalPatrimonio: number;
    utilidadDelEjercicio: number;
    cuadraEcuacion: boolean;
}

export interface ConfigCierre {
    empresaId: string;
    periodo: string;
    fecha: string;
    cuentaUtilidadId: string;
    cuentaResumenId: string; // 6.1 Resumen de pérdidas y ganancias
}

export interface AsientoCierrePayload {
    cabecera: {
        empresa_id: string;
        fecha: string;
        periodo: string;
        tipo: 'cierre';
        concepto_general: string;
    };
    detalles: Array<{
        cuenta_id: string;
        debe: number;
        haber: number;
        orden: number;
    }>;
}

import type {
    CuentaReporte,
    AsientoDetalleRow,
    MayorCuentaResult,
    BalanceComprobacionResult,
    BalanceComprobacionFila,
    EstadoResultadosResult,
    SituacionFinancieraResult,
    RubroResultado,
    RubroBalance,
    GrupoBalance,
} from '../types/reporting.ts';

function round(value: number, decimals: number = 2): number {
    const factor = 10 ** decimals;
    return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function calcularLibroMayor(
    detalles: AsientoDetalleRow[],
    cuentasMap: Map<string, CuentaReporte>,
    excluirCierre: boolean = false
): Map<string, MayorCuentaResult> {
    const mayor = new Map<string, MayorCuentaResult>();

    // Inicializar cuentas en el mayor
    for (const [id, cuenta] of cuentasMap.entries()) {
        mayor.set(id, {
            cuenta,
            movimientos: [],
            totalDebe: 0,
            totalHaber: 0,
            saldoDeudor: 0,
            saldoAcreedor: 0,
            saldoFinal: 0,
        });
    }

    // Filtrar asientos si se excluye cierre
    const filasFiltradas = excluirCierre
        ? detalles.filter(d => d.tipoAsiento !== 'cierre')
        : detalles;

    // Ordenar cronológicamente por fecha, número de asiento e ID
    const filasOrdenadas = [...filasFiltradas].sort((a, b) => {
        if (a.fecha !== b.fecha) return a.fecha.localeCompare(b.fecha);
        return a.numeroAsiento - b.numeroAsiento;
    });

    for (const row of filasOrdenadas) {
        let entry = mayor.get(row.cuentaId);
        if (!entry) {
            const cuentaDesconocida: CuentaReporte = {
                id: row.cuentaId,
                codigo: 'DESC',
                nombre: 'Cuenta no clasificada',
                grupo: 'Otros',
                tipo: 'Activo',
                naturaleza: 'deudora',
                estadoFinanciero: 'situacion_financiera',
                esMovimiento: true,
            };
            entry = {
                cuenta: cuentaDesconocida,
                movimientos: [],
                totalDebe: 0,
                totalHaber: 0,
                saldoDeudor: 0,
                saldoAcreedor: 0,
                saldoFinal: 0,
            };
            mayor.set(row.cuentaId, entry);
        }

        const debe = Number(row.debe) || 0;
        const haber = Number(row.haber) || 0;
        entry.totalDebe = round(entry.totalDebe + debe);
        entry.totalHaber = round(entry.totalHaber + haber);

        // Saldo móvil acumulado según naturaleza de la cuenta
        let saldoMovil = 0;
        if (entry.cuenta.naturaleza === 'deudora') {
            saldoMovil = round(entry.totalDebe - entry.totalHaber);
        } else {
            saldoMovil = round(entry.totalHaber - entry.totalDebe);
        }

        entry.movimientos.push({
            fecha: row.fecha,
            asientoId: row.asientoId,
            numeroAsiento: row.numeroAsiento,
            tipoAsiento: row.tipoAsiento,
            concepto: row.concepto,
            debe,
            haber,
            saldoAcumulado: saldoMovil,
        });
    }

    // Calcular saldos finales para cada cuenta
    for (const entry of mayor.values()) {
        const net = round(entry.totalDebe - entry.totalHaber);
        if (net > 0) {
            entry.saldoDeudor = net;
            entry.saldoAcreedor = 0;
        } else if (net < 0) {
            entry.saldoDeudor = 0;
            entry.saldoAcreedor = round(Math.abs(net));
        } else {
            entry.saldoDeudor = 0;
            entry.saldoAcreedor = 0;
        }

        entry.saldoFinal = entry.cuenta.naturaleza === 'deudora'
            ? entry.saldoDeudor
            : entry.saldoAcreedor;
    }

    return mayor;
}

export function calcularBalanceComprobacion(
    mayorMap: Map<string, MayorCuentaResult>
): BalanceComprobacionResult {
    const filas: BalanceComprobacionFila[] = [];
    let totalDebe = 0;
    let totalHaber = 0;
    let totalSaldoDeudor = 0;
    let totalSaldoAcreedor = 0;

    for (const entry of mayorMap.values()) {
        if (entry.totalDebe === 0 && entry.totalHaber === 0) continue;

        filas.push({
            cuenta: entry.cuenta,
            sumaDebe: entry.totalDebe,
            sumaHaber: entry.totalHaber,
            saldoDeudor: entry.saldoDeudor,
            saldoAcreedor: entry.saldoAcreedor,
        });

        totalDebe = round(totalDebe + entry.totalDebe);
        totalHaber = round(totalHaber + entry.totalHaber);
        totalSaldoDeudor = round(totalSaldoDeudor + entry.saldoDeudor);
        totalSaldoAcreedor = round(totalSaldoAcreedor + entry.saldoAcreedor);
    }

    filas.sort((a, b) => a.cuenta.codigo.localeCompare(b.cuenta.codigo, undefined, { numeric: true }));

    const cuadraSumas = Math.abs(totalDebe - totalHaber) < 0.01;
    const cuadraSaldos = Math.abs(totalSaldoDeudor - totalSaldoAcreedor) < 0.01;

    return {
        filas,
        totalDebe,
        totalHaber,
        totalSaldoDeudor,
        totalSaldoAcreedor,
        cuadraSumas,
        cuadraSaldos,
    };
}

// Balance de comprobación ajustado (hoja del Excel): antes de ajustes, columna de ajustes y saldos ajustados.
// Los asientos de cierre no entran: el balance ajustado es anterior al cierre.
export function calcularBalanceAjustado(
    detalles: AsientoDetalleRow[],
    cuentasMap: Map<string, CuentaReporte>
) {
    const sinCierre = detalles.filter((d) => d.tipoAsiento !== 'cierre');
    const balance = (filas: AsientoDetalleRow[]) => calcularBalanceComprobacion(calcularLibroMayor(filas, cuentasMap));
    return {
        antesDeAjustes: balance(sinCierre.filter((d) => d.tipoAsiento !== 'ajuste')),
        ajustes: balance(sinCierre.filter((d) => d.tipoAsiento === 'ajuste')),
        ajustado: balance(sinCierre),
    };
}

// Secciones del Estado de resultados del Excel Carchi, por grupo de la cuenta.
// lado 'acreedor': ingreso (monto = haber − debe); 'deudor': costo o gasto (monto = debe − haber).
const SECCIONES_RESULTADOS = {
    'ingresos operacionales': ['ingresosOperacionales', 'acreedor'],
    'otros ingresos operacionales': ['otrosIngresosOperacionales', 'acreedor'],
    'ingresos no operacionales': ['otrosIngresos', 'acreedor'],
    'costo de ventas': ['costoVentas', 'deudor'],
    'gastos de administracion': ['gastosAdministracion', 'deudor'],
    'gastos de ventas': ['gastosVentas', 'deudor'],
    'gastos financieros': ['otrosGastos', 'deudor'],
} as const;
type SeccionResultados = (typeof SECCIONES_RESULTADOS)[keyof typeof SECCIONES_RESULTADOS][0];

const normalizar = (texto: string) => texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

function seccionDeCuenta(cuenta: CuentaReporte) {
    const porGrupo = SECCIONES_RESULTADOS[normalizar(cuenta.grupo || '') as keyof typeof SECCIONES_RESULTADOS];
    if (porGrupo) return porGrupo;
    // Sin grupo conocido: clase 4 es ingreso operacional y clase 5 gasto de administración
    if (cuenta.codigo.startsWith('4')) return SECCIONES_RESULTADOS['ingresos operacionales'];
    if (cuenta.codigo.startsWith('5')) return SECCIONES_RESULTADOS['gastos de administracion'];
    return null; // clase 6 (cuenta de cierre) y demás: no se presentan
}

export function calcularEstadoResultados(
    mayorMap: Map<string, MayorCuentaResult>
): EstadoResultadosResult {
    const rubros: Record<SeccionResultados, RubroResultado[]> = {
        ingresosOperacionales: [], otrosIngresosOperacionales: [], otrosIngresos: [],
        costoVentas: [], gastosAdministracion: [], gastosVentas: [], otrosGastos: [],
    };
    const totales: Record<SeccionResultados, number> = {
        ingresosOperacionales: 0, otrosIngresosOperacionales: 0, otrosIngresos: 0,
        costoVentas: 0, gastosAdministracion: 0, gastosVentas: 0, otrosGastos: 0,
    };

    const entradas = [...mayorMap.values()].sort((a, b) =>
        a.cuenta.codigo.localeCompare(b.cuenta.codigo, undefined, { numeric: true }));

    for (const { cuenta, saldoAcreedor, saldoDeudor } of entradas) {
        const seccion = seccionDeCuenta(cuenta);
        if (!seccion) continue;
        const [clave, lado] = seccion;
        // Monto con signo: una devolución en ventas (saldo deudor en un ingreso) resta
        const monto = round(lado === 'acreedor' ? saldoAcreedor - saldoDeudor : saldoDeudor - saldoAcreedor);
        if (monto === 0) continue;
        rubros[clave].push({ codigo: cuenta.codigo, nombre: cuenta.nombre, monto });
        totales[clave] = round(totales[clave] + monto);
    }

    const utilidadBruta = round(totales.ingresosOperacionales - totales.costoVentas);
    const utilidadOperacional = round(
        utilidadBruta + totales.otrosIngresosOperacionales - totales.gastosAdministracion - totales.gastosVentas
    );
    const utilidadNeta = round(utilidadOperacional + totales.otrosIngresos - totales.otrosGastos);

    return {
        ingresosOperacionales: rubros.ingresosOperacionales,
        totalIngresosOperacionales: totales.ingresosOperacionales,
        costoVentas: rubros.costoVentas,
        totalCostoVentas: totales.costoVentas,
        utilidadBruta,
        otrosIngresosOperacionales: rubros.otrosIngresosOperacionales,
        totalOtrosIngresosOperacionales: totales.otrosIngresosOperacionales,
        gastosAdministracion: rubros.gastosAdministracion,
        totalGastosAdministracion: totales.gastosAdministracion,
        gastosVentas: rubros.gastosVentas,
        totalGastosVentas: totales.gastosVentas,
        otrosIngresos: rubros.otrosIngresos,
        totalOtrosIngresos: totales.otrosIngresos,
        otrosGastos: rubros.otrosGastos,
        totalOtrosGastos: totales.otrosGastos,
        utilidadOperacional,
        utilidadNeta,
    };
}

export function calcularSituacionFinanciera(
    mayorMap: Map<string, MayorCuentaResult>,
    utilidadNetaCalculada: number = 0
): SituacionFinancieraResult {
    const actCorrRubros: RubroBalance[] = [];
    const actNoCorrRubros: RubroBalance[] = [];
    const pasCorrRubros: RubroBalance[] = [];
    const pasNoCorrRubros: RubroBalance[] = [];
    const patRubros: RubroBalance[] = [];

    let totalActCorr = 0;
    let totalActNoCorr = 0;
    let totalPasCorr = 0;
    let totalPasNoCorr = 0;
    let totalPatrimonioBase = 0;

    let tieneUtilidadEnMayor = false;

    for (const entry of mayorMap.values()) {
        const { cuenta, saldoDeudor, saldoAcreedor } = entry;
        const codigo = cuenta.codigo;
        const nombre = cuenta.nombre;
        const grupo = (cuenta.grupo || '').toLowerCase();
        const tipo = cuenta.tipo;

        if (cuenta.estadoFinanciero === 'resultados') continue;

        // ACTIVOS (Clase 1)
        if (tipo === 'Activo' || codigo.startsWith('1')) {
            // Saldo con signo: las reguladoras (depreciación, provisión) y un banco sobregirado restan
            const monto = round(saldoDeudor - saldoAcreedor);
            if (monto === 0) continue;

            const rubro: RubroBalance = { codigo, nombre, monto: Math.abs(monto), esReguladora: monto < 0 };

            if (grupo.includes('no corriente') || codigo.startsWith('1.2')) {
                actNoCorrRubros.push(rubro);
                totalActNoCorr = round(totalActNoCorr + monto);
            } else {
                actCorrRubros.push(rubro);
                totalActCorr = round(totalActCorr + monto);
            }
        }
        // PASIVOS (Clase 2)
        else if (tipo === 'Pasivo' || codigo.startsWith('2')) {
            const monto = saldoAcreedor > 0 ? saldoAcreedor : -saldoDeudor;
            if (monto === 0) continue;

            const rubro: RubroBalance = { codigo, nombre, monto, esReguladora: false };
            if (grupo.includes('no corriente') || codigo.startsWith('2.2')) {
                pasNoCorrRubros.push(rubro);
                totalPasNoCorr = round(totalPasNoCorr + monto);
            } else {
                pasCorrRubros.push(rubro);
                totalPasCorr = round(totalPasCorr + monto);
            }
        }
        // PATRIMONIO (Clase 3)
        else if (tipo === 'Patrimonio' || codigo.startsWith('3')) {
            const monto = saldoAcreedor > 0 ? saldoAcreedor : -saldoDeudor;
            if (codigo === '3.4.3' || nombre.toLowerCase().includes('utilidad del ejercicio')) {
                if (monto !== 0) tieneUtilidadEnMayor = true;
            }
            if (monto !== 0) {
                patRubros.push({ codigo, nombre, monto, esReguladora: false });
                totalPatrimonioBase = round(totalPatrimonioBase + monto);
            }
        }
    }

    // Si aún no se ha corrido el asiento de cierre, inyectar dinámicamente la utilidad neta calculada
    let utilidadDelEjercicio = 0;
    if (!tieneUtilidadEnMayor && utilidadNetaCalculada !== 0) {
        utilidadDelEjercicio = utilidadNetaCalculada;
        patRubros.push({
            codigo: '3.4.3',
            nombre: 'Utilidad neta del ejercicio (computada)',
            monto: utilidadDelEjercicio,
            esReguladora: false,
        });
        totalPatrimonioBase = round(totalPatrimonioBase + utilidadDelEjercicio);
    }

    const totalActivo = round(totalActCorr + totalActNoCorr);
    const totalPasivo = round(totalPasCorr + totalPasNoCorr);
    const totalPatrimonio = round(totalPatrimonioBase);
    const cuadraEcuacion = Math.abs(totalActivo - (totalPasivo + totalPatrimonio)) < 0.01;

    return {
        activosCorrientes: { nombre: 'Activo Corriente', rubros: actCorrRubros, total: totalActCorr },
        activosNoCorrientes: { nombre: 'Activo No Corriente', rubros: actNoCorrRubros, total: totalActNoCorr },
        totalActivo,
        pasivosCorrientes: { nombre: 'Pasivo Corriente', rubros: pasCorrRubros, total: totalPasCorr },
        pasivosNoCorrientes: { nombre: 'Pasivo No Corriente', rubros: pasNoCorrRubros, total: totalPasNoCorr },
        totalPasivo,
        patrimonio: { nombre: 'Patrimonio', rubros: patRubros, total: totalPatrimonio },
        totalPatrimonio,
        utilidadDelEjercicio,
        cuadraEcuacion,
    };
}

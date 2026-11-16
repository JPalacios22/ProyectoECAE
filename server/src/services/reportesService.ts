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

export function calcularEstadoResultados(
    mayorMap: Map<string, MayorCuentaResult>
): EstadoResultadosResult {
    const ingresosOperacionales: RubroResultado[] = [];
    const costoVentas: RubroResultado[] = [];
    const gastosAdministracion: RubroResultado[] = [];
    const gastosVentas: RubroResultado[] = [];
    const otrosIngresos: RubroResultado[] = [];
    const otrosGastos: RubroResultado[] = [];

    let totalIngresosOperacionales = 0;
    let totalCostoVentas = 0;
    let totalGastosAdministracion = 0;
    let totalGastosVentas = 0;
    let totalOtrosIngresos = 0;
    let totalOtrosGastos = 0;

    for (const entry of mayorMap.values()) {
        const { cuenta, saldoAcreedor, saldoDeudor } = entry;
        const codigo = cuenta.codigo;
        const nombre = cuenta.nombre;
        const grupo = cuenta.grupo || '';

        // Solo cuentas con saldo y del estado de resultados o clases 4, 5
        if (cuenta.estadoFinanciero !== 'resultados' && !codigo.startsWith('4') && !codigo.startsWith('5')) {
            continue;
        }

        // Ingresos operacionales (Ventas, etc. - naturaleza acreedora)
        if (codigo.startsWith('4.1') || grupo.toLowerCase().includes('ingresos operacionales')) {
            const monto = saldoAcreedor > 0 ? saldoAcreedor : saldoDeudor;
            if (monto > 0) {
                ingresosOperacionales.push({ codigo, nombre, monto });
                totalIngresosOperacionales = round(totalIngresosOperacionales + monto);
            }
        }
        // Costo de ventas (5.1 o grupo costo de ventas)
        else if (codigo.startsWith('5.1') || grupo.toLowerCase().includes('costo de ventas')) {
            const monto = saldoDeudor > 0 ? saldoDeudor : saldoAcreedor;
            if (monto > 0) {
                costoVentas.push({ codigo, nombre, monto });
                totalCostoVentas = round(totalCostoVentas + monto);
            }
        }
        // Gastos de administración (5.2 o 5.4 o grupo administración)
        else if (codigo.startsWith('5.2') || grupo.toLowerCase().includes('administración') || grupo.toLowerCase().includes('administracion')) {
            const monto = saldoDeudor > 0 ? saldoDeudor : saldoAcreedor;
            if (monto > 0) {
                gastosAdministracion.push({ codigo, nombre, monto });
                totalGastosAdministracion = round(totalGastosAdministracion + monto);
            }
        }
        // Gastos de ventas (5.3 o 5.5 o grupo ventas)
        else if (codigo.startsWith('5.3') || grupo.toLowerCase().includes('ventas')) {
            const monto = saldoDeudor > 0 ? saldoDeudor : saldoAcreedor;
            if (monto > 0) {
                gastosVentas.push({ codigo, nombre, monto });
                totalGastosVentas = round(totalGastosVentas + monto);
            }
        }
        // Otros ingresos (4.2 o no operacionales)
        else if (codigo.startsWith('4.2') || grupo.toLowerCase().includes('no operacionales')) {
            const monto = saldoAcreedor > 0 ? saldoAcreedor : saldoDeudor;
            if (monto > 0) {
                otrosIngresos.push({ codigo, nombre, monto });
                totalOtrosIngresos = round(totalOtrosIngresos + monto);
            }
        }
        // Otros gastos
        else if (codigo.startsWith('5')) {
            const monto = saldoDeudor > 0 ? saldoDeudor : saldoAcreedor;
            if (monto > 0) {
                otrosGastos.push({ codigo, nombre, monto });
                totalOtrosGastos = round(totalOtrosGastos + monto);
            }
        }
    }

    const utilidadBruta = round(totalIngresosOperacionales - totalCostoVentas);
    const totalGastosOperacionales = round(totalGastosAdministracion + totalGastosVentas);
    const utilidadOperacional = round(utilidadBruta - totalGastosOperacionales);
    const utilidadNeta = round(utilidadOperacional + totalOtrosIngresos - totalOtrosGastos);

    return {
        ingresosOperacionales,
        totalIngresosOperacionales,
        costoVentas,
        totalCostoVentas,
        utilidadBruta,
        gastosAdministracion,
        totalGastosAdministracion,
        gastosVentas,
        totalGastosVentas,
        otrosIngresos,
        totalOtrosIngresos,
        otrosGastos,
        totalOtrosGastos,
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
            const esReguladora = cuenta.naturaleza === 'acreedora';
            // Si es cuenta reguladora (ej. depreciación acumulada o provisión), su saldo acreedor resta
            const monto = esReguladora ? -saldoAcreedor : saldoDeudor;
            if (monto === 0) continue;

            const rubro: RubroBalance = { codigo, nombre, monto: Math.abs(monto), esReguladora };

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

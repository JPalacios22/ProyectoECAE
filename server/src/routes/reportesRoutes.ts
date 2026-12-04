import { Router } from 'express';
import {
    calcularLibroMayor,
    calcularBalanceComprobacion,
    calcularEstadoResultados,
    calcularSituacionFinanciera,
} from '../services/reportesService.ts';
import type { CuentaReporte, AsientoDetalleRow } from '../types/reporting.ts';

export const reportesRouter = Router();

async function getTransaccionesYPlan(db: any, empresaId: string, periodo?: string) {
    // 1. Obtener plan de cuentas de la empresa
    const { data: cuentasData, error: cError } = await db
        .from('plan_cuentas')
        .select('*')
        .eq('empresa_id', empresaId);

    if (cError) throw cError;

    const cuentasMap = new Map<string, CuentaReporte>();
    for (const c of cuentasData || []) {
        cuentasMap.set(c.id, {
            id: c.id,
            codigo: c.codigo,
            nombre: c.nombre,
            grupo: c.grupo || '',
            tipo: c.tipo,
            naturaleza: c.naturaleza || (c.tipo === 'Activo' || c.tipo === 'Gastos' || c.tipo === 'Costos' ? 'deudora' : 'acreedora'),
            estadoFinanciero: c.estado_financiero || (c.codigo.startsWith('4') || c.codigo.startsWith('5') ? 'resultados' : 'situacion_financiera'),
            esMovimiento: c.permite_movimiento,
        });
    }

    // 2. Obtener detalles de asientos
    let query = db
        .from('asientos_detalle')
        .select(`
            id, debe, haber, orden, cuenta_id,
            asientos_cabecera!inner(id, numero_asiento, fecha, periodo, tipo, concepto_general, empresa_id)
        `)
        .eq('asientos_cabecera.empresa_id', empresaId);

    if (periodo) {
        query = query.eq('asientos_cabecera.periodo', periodo);
    }

    const { data: detallesData, error: dError } = await query;
    if (dError) throw dError;

    const detallesRows: AsientoDetalleRow[] = (detallesData || []).map((d: any) => ({
        id: d.id,
        asientoId: d.asientos_cabecera.id,
        numeroAsiento: d.asientos_cabecera.numero_asiento,
        fecha: d.asientos_cabecera.fecha,
        tipoAsiento: d.asientos_cabecera.tipo,
        concepto: d.asientos_cabecera.concepto_general,
        cuentaId: d.cuenta_id,
        debe: Number(d.debe) || 0,
        haber: Number(d.haber) || 0,
    }));

    return { cuentasMap, detallesRows };
}

// 1. Libro Mayor
reportesRouter.get('/mayor', async (req, res, next) => {
    try {
        const { empresaId, periodo, cuentaId, excluirCierre } = req.query as {
            empresaId?: string;
            periodo?: string;
            cuentaId?: string;
            excluirCierre?: string;
        };

        if (!empresaId) {
            res.status(400).json({ success: false, message: 'empresaId es requerido' });
            return;
        }

        const { cuentasMap, detallesRows } = await getTransaccionesYPlan(res.locals.db, empresaId, periodo);
        const mayorMap = calcularLibroMayor(detallesRows, cuentasMap, excluirCierre === 'true');

        if (cuentaId) {
            const entry = mayorMap.get(cuentaId);
            res.json({ success: true, data: entry || null });
            return;
        }

        const list = Array.from(mayorMap.values()).filter(e => e.totalDebe > 0 || e.totalHaber > 0);
        res.json({ success: true, data: list });
    } catch (err) {
        next(err);
    }
});

// 2. Balance de Comprobación Ajustado
reportesRouter.get('/balance-comprobacion', async (req, res, next) => {
    try {
        const { empresaId, periodo } = req.query as { empresaId?: string; periodo?: string };
        if (!empresaId) {
            res.status(400).json({ success: false, message: 'empresaId es requerido' });
            return;
        }

        const { cuentasMap, detallesRows } = await getTransaccionesYPlan(res.locals.db, empresaId, periodo);
        // Excluir asientos de cierre para ver sumas y saldos operacionales
        const mayorMap = calcularLibroMayor(detallesRows, cuentasMap, true);
        const balance = calcularBalanceComprobacion(mayorMap);

        res.json({ success: true, ...balance });
    } catch (err) {
        next(err);
    }
});

// 3. Estado de Resultados
reportesRouter.get('/estado-resultados', async (req, res, next) => {
    try {
        const { empresaId, periodo } = req.query as { empresaId?: string; periodo?: string };
        if (!empresaId) {
            res.status(400).json({ success: false, message: 'empresaId es requerido' });
            return;
        }

        const { cuentasMap, detallesRows } = await getTransaccionesYPlan(res.locals.db, empresaId, periodo);
        // El Estado de Resultados mide el periodo sin el efecto del asiento de cierre
        const mayorMap = calcularLibroMayor(detallesRows, cuentasMap, true);
        const resultados = calcularEstadoResultados(mayorMap);

        res.json({ success: true, ...resultados });
    } catch (err) {
        next(err);
    }
});

// 4. Estado de Situación Financiera (Balance General)
reportesRouter.get('/situacion-financiera', async (req, res, next) => {
    try {
        const { empresaId, periodo } = req.query as { empresaId?: string; periodo?: string };
        if (!empresaId) {
            res.status(400).json({ success: false, message: 'empresaId es requerido' });
            return;
        }

        const { cuentasMap, detallesRows } = await getTransaccionesYPlan(res.locals.db, empresaId, periodo);
        const mayorMap = calcularLibroMayor(detallesRows, cuentasMap, true);
        const resultados = calcularEstadoResultados(mayorMap);
        const situacion = calcularSituacionFinanciera(mayorMap, resultados.utilidadNeta);

        res.json({ success: true, ...situacion });
    } catch (err) {
        next(err);
    }
});

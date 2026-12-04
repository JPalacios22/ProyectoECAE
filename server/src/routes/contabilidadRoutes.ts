import { Router } from 'express';
import { z } from 'zod';
import { validarPartidaDoble } from '../services/contabilidadValidator.ts';
import { calcularLibroMayor } from '../services/reportesService.ts';
import { generarAsientosCierre } from '../services/cierreService.ts';
import type { CuentaReporte, AsientoDetalleRow } from '../types/reporting.ts';
import { isMock } from '../config/supabase.ts';

export const contabilidadRouter = Router();

// Guarda un asiento con la función atómica fn_registrar_asiento (numeración, cuentas de movimiento y cuadre en una transacción).
async function registrarAsiento(db: any, cabecera: Record<string, unknown>, detalles: Array<Record<string, unknown>>) {
    const { data, error } = await db.rpc('fn_registrar_asiento', { p_cabecera: cabecera, p_detalles: detalles });
    if (!error) return data;
    // shortcut: el mock en memoria no tiene RPC; solo en pruebas se inserta a mano y sin transacción.
    if (!isMock) throw error;

    const { data: ult } = await db
        .from('asientos_cabecera')
        .select('numero_asiento')
        .eq('empresa_id', cabecera.empresa_id)
        .eq('periodo', cabecera.periodo)
        .order('numero_asiento', { ascending: false })
        .limit(1)
        .maybeSingle();
    const { data: cab, error: cabError } = await db
        .from('asientos_cabecera')
        .insert({ ...cabecera, numero_asiento: (ult?.numero_asiento || 0) + 1 })
        .select()
        .single();
    if (cabError) throw cabError;
    const { error: detError } = await db
        .from('asientos_detalle')
        .insert(detalles.map((d) => ({ ...d, asiento_cabecera_id: cab.id })));
    if (detError) throw detError;
    return cab;
}

const DetalleAsientoSchema = z.object({
    cuentaId: z.string().uuid(),
    debe: z.number().nonnegative(),
    haber: z.number().nonnegative(),
    orden: z.number().int().optional(),
});

const AsientoSchema = z.object({
    empresaId: z.string().uuid(),
    fecha: z.string().min(1, 'La fecha es obligatoria'),
    periodo: z.string().min(1, 'El periodo es obligatorio'),
    // El cierre se genera solo desde /cierre-anual
    tipo: z.enum(['apertura', 'operacion', 'ajuste']),
    conceptoGeneral: z.string().min(3, 'El concepto general es obligatorio'),
    creadoPor: z.string().uuid().optional(),
    detalles: z.array(DetalleAsientoSchema).min(2, 'El asiento requiere al menos 2 registros'),
});

// Listar asientos con sus detalles
contabilidadRouter.get('/asientos', async (req, res, next) => {
    try {
        const { empresaId, periodo, tipo } = req.query as {
            empresaId?: string;
            periodo?: string;
            tipo?: string;
        };

        if (!empresaId) {
            res.status(400).json({ success: false, message: 'empresaId es requerido' });
            return;
        }

        let query = res.locals.db
            .from('asientos_cabecera')
            .select(`
                *,
                detalles:asientos_detalle (
                    id, cuenta_id, debe, haber, orden,
                    cuenta:plan_cuentas (codigo, nombre, naturaleza)
                )
            `)
            .eq('empresa_id', empresaId);

        if (periodo) query = query.eq('periodo', periodo);
        if (tipo) query = query.eq('tipo', tipo);

        const { data, error } = await query
            .order('fecha', { ascending: true })
            .order('numero_asiento', { ascending: true });

        if (error) throw error;
        res.json({ success: true, data: data || [] });
    } catch (err) {
        next(err);
    }
});

// Registrar nuevo asiento con validación estricta de partida doble
contabilidadRouter.post('/asientos', async (req, res, next) => {
    try {
        const body = AsientoSchema.parse(req.body);

        // 1. Validación de Partida Doble en memoria
        const validacion = validarPartidaDoble(body.detalles);
        if (!validacion.valido) {
            res.status(400).json({
                success: false,
                message: validacion.mensaje,
                sumaDebe: validacion.sumaDebe,
                sumaHaber: validacion.sumaHaber,
                diferencia: validacion.diferencia,
            });
            return;
        }

        // 2. Guardar de forma atómica (la base valida cuentas de movimiento y cuadre otra vez)
        const asiento = await registrarAsiento(
            res.locals.db,
            {
                empresa_id: body.empresaId,
                fecha: body.fecha,
                periodo: body.periodo,
                tipo: body.tipo,
                concepto_general: body.conceptoGeneral,
                creado_por: body.creadoPor || null,
            },
            body.detalles.map((d, index) => ({
                cuenta_id: d.cuentaId,
                debe: d.debe,
                haber: d.haber,
                orden: d.orden || index + 1,
            }))
        );

        res.status(201).json({ success: true, data: asiento });
    } catch (err) {
        next(err);
    }
});

// Proceso de Cierre Anual
contabilidadRouter.post('/cierre-anual', async (req, res, next) => {
    try {
        const { empresaId, periodo, fecha, cuentaUtilidadId } = req.body;
        if (!empresaId || !periodo || !fecha || !cuentaUtilidadId) {
            res.status(400).json({
                success: false,
                message: 'empresaId, periodo, fecha y cuentaUtilidadId son requeridos',
            });
            return;
        }

        // Un solo cierre por empresa y periodo (el índice único de 07_seguridad.sql cubre las carreras)
        const { data: cierreExistente, error: ceError } = await res.locals.db
            .from('asientos_cabecera')
            .select('id')
            .eq('empresa_id', empresaId)
            .eq('periodo', periodo)
            .eq('tipo', 'cierre')
            .limit(1)
            .maybeSingle();
        if (ceError) throw ceError;
        if (cierreExistente) {
            res.status(409).json({ success: false, message: `Ya existe un asiento de cierre para el periodo ${periodo}.` });
            return;
        }

        // Obtener cuentas de la empresa
        const { data: cuentasData, error: cError } = await res.locals.db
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

        // Obtener transacciones del periodo excluyendo cierre
        const { data: detallesData, error: dError } = await res.locals.db
            .from('asientos_detalle')
            .select('*, asientos_cabecera!inner(id, numero_asiento, fecha, periodo, tipo, concepto_general, empresa_id)')
            .eq('asientos_cabecera.empresa_id', empresaId)
            .eq('asientos_cabecera.periodo', periodo)
            .neq('asientos_cabecera.tipo', 'cierre');
        if (dError) throw dError;

        const detallesRows: AsientoDetalleRow[] = (detallesData || []).map((d: any) => ({
            id: d.id,
            asientoId: d.asientos_cabecera.id,
            numeroAsiento: d.asientos_cabecera.numero_asiento,
            fecha: d.asientos_cabecera.fecha,
            tipoAsiento: d.asientos_cabecera.tipo,
            concepto: d.asientos_cabecera.concepto_general,
            cuentaId: d.cuenta_id,
            debe: Number(d.debe),
            haber: Number(d.haber),
        }));

        const mayor = calcularLibroMayor(detallesRows, cuentasMap, true);
        const cuentaResumen = [...cuentasMap.values()].find((c) => c.tipo === 'Cierre' && c.esMovimiento);
        if (!cuentaResumen) {
            res.status(400).json({ success: false, message: 'Falta una cuenta de tipo Cierre (ej. 6.1 Resumen de pérdidas y ganancias) con movimiento en el plan de cuentas.' });
            return;
        }
        const asientosCierre = generarAsientosCierre(mayor, {
            empresaId,
            periodo,
            fecha,
            cuentaUtilidadId,
            cuentaResumenId: cuentaResumen.id,
        });

        // Los asientos de cierre se registran juntos (una transacción) con fn_registrar_cierre
        let registrados;
        const { data, error } = await res.locals.db.rpc('fn_registrar_cierre', { p_asientos: asientosCierre });
        if (!error) registrados = data;
        else if (!isMock) throw error;
        else {
            registrados = [];
            for (const a of asientosCierre) registrados.push(await registrarAsiento(res.locals.db, a.cabecera, a.detalles));
        }

        res.status(201).json({
            success: true,
            message: `Cierre generado: ${asientosCierre.length} asientos`,
            data: registrados,
        });
    } catch (err) {
        next(err);
    }
});

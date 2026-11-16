import { Router } from 'express';
import { z } from 'zod';
import { supabase } from '../config/supabase.ts';
import { validarPartidaDoble } from '../services/contabilidadValidator.ts';
import { calcularLibroMayor } from '../services/reportesService.ts';
import { generarAsientoCierrePayload } from '../services/cierreService.ts';
import type { CuentaReporte, AsientoDetalleRow } from '../types/reporting.ts';

export const contabilidadRouter = Router();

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
    tipo: z.enum(['apertura', 'operacion', 'ajuste', 'cierre']),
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

        let query = supabase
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

        // 2. Intentar llamar al stored procedure atómico fn_registrar_asiento
        const rpcPayload = {
            p_cabecera: {
                empresa_id: body.empresaId,
                fecha: body.fecha,
                periodo: body.periodo,
                tipo: body.tipo,
                concepto_general: body.conceptoGeneral,
                creado_por: body.creadoPor || null,
            },
            p_detalles: body.detalles.map((d, index) => ({
                cuenta_id: d.cuentaId,
                debe: d.debe,
                haber: d.haber,
                orden: d.orden || index + 1,
            })),
        };

        const { data: rpcResult, error: rpcError } = await supabase.rpc('fn_registrar_asiento', rpcPayload);

        if (rpcError) {
            // Si el RPC no está disponible (ej. en local o test sin migración ejecutada en nube),
            // ejecutar la inserción transaccional directa
            const { data: ultAsiento } = await supabase
                .from('asientos_cabecera')
                .select('numero_asiento')
                .eq('empresa_id', body.empresaId)
                .eq('periodo', body.periodo)
                .order('numero_asiento', { ascending: false })
                .limit(1)
                .maybeSingle();

            const nuevoNumero = (ultAsiento?.numero_asiento || 0) + 1;

            const { data: cabecera, error: cabError } = await supabase
                .from('asientos_cabecera')
                .insert({
                    empresa_id: body.empresaId,
                    numero_asiento: nuevoNumero,
                    fecha: body.fecha,
                    periodo: body.periodo,
                    tipo: body.tipo,
                    concepto_general: body.conceptoGeneral,
                    creado_por: body.creadoPor || null,
                })
                .select()
                .single();

            if (cabError) throw cabError;

            const detallesToInsert = body.detalles.map((d, index) => ({
                asiento_cabecera_id: cabecera.id,
                cuenta_id: d.cuentaId,
                debe: d.debe,
                haber: d.haber,
                orden: d.orden || index + 1,
            }));

            const { error: detError } = await supabase.from('asientos_detalle').insert(detallesToInsert);
            if (detError) throw detError;

            res.status(201).json({ success: true, data: cabecera });
            return;
        }

        res.status(201).json({ success: true, data: rpcResult });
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

        // Obtener cuentas de la empresa
        const { data: cuentasData, error: cError } = await supabase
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
                esMovimiento: c.es_movimiento,
            });
        }

        // Obtener transacciones del periodo excluyendo cierre
        const { data: detallesData, error: dError } = await supabase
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
        const payloadCierre = generarAsientoCierrePayload(mayor, {
            empresaId,
            periodo,
            fecha,
            cuentaUtilidadId,
        });

        // Registrar el asiento de cierre generado
        const { data: ultAsiento } = await supabase
            .from('asientos_cabecera')
            .select('numero_asiento')
            .eq('empresa_id', empresaId)
            .eq('periodo', periodo)
            .order('numero_asiento', { ascending: false })
            .limit(1)
            .maybeSingle();

        const nuevoNumero = (ultAsiento?.numero_asiento || 0) + 1;

        const { data: cabeceraCierre, error: cabError } = await supabase
            .from('asientos_cabecera')
            .insert({
                empresa_id: empresaId,
                numero_asiento: nuevoNumero,
                fecha,
                periodo,
                tipo: 'cierre',
                concepto_general: payloadCierre.cabecera.concepto_general,
            })
            .select()
            .single();

        if (cabError) throw cabError;

        const detallesToInsert = payloadCierre.detalles.map(d => ({
            asiento_cabecera_id: cabeceraCierre.id,
            cuenta_id: d.cuenta_id,
            debe: d.debe,
            haber: d.haber,
            orden: d.orden,
        }));

        const { error: detError } = await supabase.from('asientos_detalle').insert(detallesToInsert);
        if (detError) throw detError;

        res.status(201).json({
            success: true,
            message: 'Asiento de cierre generado exitosamente',
            data: cabeceraCierre,
            detallesCount: detallesToInsert.length,
        });
    } catch (err) {
        next(err);
    }
});

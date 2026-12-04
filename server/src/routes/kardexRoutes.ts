import { Router } from 'express';
import { z } from 'zod';
import { calcularPromedioPonderado } from '../services/kardexCalculator.ts';
import type { SaldoKardex } from '../types/accounting.ts';

export const kardexRouter = Router();

const MovimientoKardexSchema = z.object({
    empresaId: z.string().uuid(),
    productoId: z.string().uuid(),
    fecha: z.string().min(1, 'La fecha es obligatoria'),
    periodo: z.string().min(1, 'El periodo es obligatorio'),
    tipo: z.enum(['saldo_inicial', 'entrada', 'salida', 'devolucion_compra']),
    numeroComprobante: z.string().optional().nullable(),
    cantidad: z.number().positive('La cantidad debe ser mayor a 0'),
    costoUnitarioCompra: z.number().nonnegative().optional(),
    costoTotalCompra: z.number().nonnegative().optional(),
    generarAsiento: z.boolean().optional(),
    cuentaContrapartidaId: z.string().uuid().optional(),
});

// Listar movimientos de kárdex
kardexRouter.get('/', async (req, res, next) => {
    try {
        const { empresaId, productoId, periodo } = req.query as {
            empresaId?: string;
            productoId?: string;
            periodo?: string;
        };

        if (!empresaId) {
            res.status(400).json({ success: false, message: 'empresaId es requerido' });
            return;
        }

        let query = res.locals.db
            .from('kardex_movimientos')
            .select('*, productos(codigo, nombre)')
            .eq('empresa_id', empresaId);

        if (productoId) query = query.eq('producto_id', productoId);
        if (periodo) query = query.eq('periodo', periodo);

        const { data, error } = await query.order('fecha', { ascending: true }).order('created_at', { ascending: true });
        if (error) throw error;

        res.json({ success: true, data: data || [] });
    } catch (err) {
        next(err);
    }
});

// Registrar movimiento de kárdex
kardexRouter.post('/', async (req, res, next) => {
    try {
        const body = MovimientoKardexSchema.parse(req.body);

        // 1. Obtener último saldo del producto
        const { data: ultMov, error: ultError } = await res.locals.db
            .from('kardex_movimientos')
            .select('fecha, saldo_cantidad, saldo_costo_unitario, saldo_costo_total')
            .eq('producto_id', body.productoId)
            .order('fecha', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (ultError) throw ultError;

        // El saldo se arrastra desde el último movimiento: uno con fecha anterior quedaría fuera de la cadena.
        if (ultMov && body.fecha < ultMov.fecha) {
            res.status(400).json({
                success: false,
                message: `La fecha ${body.fecha} es anterior al último movimiento del producto (${ultMov.fecha}).`,
            });
            return;
        }

        const ultimoSaldo: SaldoKardex = {
            cantidad: Number(ultMov?.saldo_cantidad) || 0,
            costoUnitario: Number(ultMov?.saldo_costo_unitario) || 0,
            costoTotal: Number(ultMov?.saldo_costo_total) || 0,
        };

        // 2. Calcular nuevo saldo con la regla de negocio pura
        const resultado = calcularPromedioPonderado(ultimoSaldo, {
            tipo: body.tipo,
            cantidad: body.cantidad,
            costoUnitarioCompra: body.costoUnitarioCompra,
            costoTotalCompra: body.costoTotalCompra,
        });

        // 3. Asiento opcional si se solicitó o si la base de datos tiene el stored procedure
        const { data: inserted, error: insertError } = await res.locals.db
            .from('kardex_movimientos')
            .insert({
                empresa_id: body.empresaId,
                producto_id: body.productoId,
                fecha: body.fecha,
                periodo: body.periodo,
                tipo_operacion: body.tipo,
                numero_comprobante: body.numeroComprobante || null,
                cantidad: resultado.cantidad,
                costo_unitario: resultado.costoUnitario,
                costo_total: resultado.costoTotal,
                saldo_cantidad: resultado.saldoCantidad,
                saldo_costo_unitario: resultado.saldoCostoUnitario,
                saldo_costo_total: resultado.saldoCostoTotal,
            })
            .select()
            .single();

        if (insertError) throw insertError;

        res.status(201).json({ success: true, data: inserted });
    } catch (err) {
        next(err);
    }
});

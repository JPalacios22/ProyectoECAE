import { Router } from 'express';
import { z } from 'zod';

export const productosRouter = Router();

const ProductoSchema = z.object({
    empresaId: z.string().uuid(),
    codigo: z.string().trim().min(1, 'El código es obligatorio'),
    nombre: z.string().trim().min(1, 'El nombre es obligatorio'),
    cuentaInventarioId: z.string().uuid().optional().nullable(),
    cuentaCostoId: z.string().uuid().optional().nullable(),
    cuentaIngresoId: z.string().uuid().optional().nullable(),
});

// Listar productos de una empresa
productosRouter.get('/', async (req, res, next) => {
    try {
        const empresaId = req.query.empresaId as string;
        if (!empresaId) {
            res.status(400).json({ success: false, message: 'empresaId es requerido' });
            return;
        }

        const { data, error } = await res.locals.db
            .from('productos')
            .select('*')
            .eq('empresa_id', empresaId)
            .order('codigo');

        if (error) throw error;
        res.json({ success: true, data: data || [] });
    } catch (err) {
        next(err);
    }
});

// Crear producto
productosRouter.post('/', async (req, res, next) => {
    try {
        const body = ProductoSchema.parse(req.body);

        const { data, error } = await res.locals.db
            .from('productos')
            .insert({
                empresa_id: body.empresaId,
                codigo: body.codigo,
                nombre: body.nombre,
                cuenta_inventario_id: body.cuentaInventarioId || null,
                cuenta_costo_id: body.cuentaCostoId || null,
                cuenta_ingreso_id: body.cuentaIngresoId || null,
            })
            .select()
            .single();

        if (error?.code === '23505') {
            res.status(409).json({ success: false, message: `Ya existe un producto con el código ${body.codigo}.` });
            return;
        }
        if (error) throw error;
        res.status(201).json({ success: true, data });
    } catch (err) {
        next(err);
    }
});

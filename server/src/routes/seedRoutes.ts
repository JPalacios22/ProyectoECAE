import { Router } from 'express';
import { supabase } from '../config/supabase.ts';

export const seedRouter = Router();

export const CUENTAS_CARCHI = [
    { codigo: '1.1.1', nombre: 'Caja', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.1.2', nombre: 'Caja chica', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.1.3', nombre: 'Bancos', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.1.4', nombre: 'Inventario de mercaderías', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.1.5', nombre: 'Clientes', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.1.6', nombre: 'Provisión cuentas incobrables', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.1.7', nombre: 'Comisiones por cobrar', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.1.8', nombre: 'Anticipo de sueldos', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.1.9', nombre: 'IVA compras', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.1.12', nombre: 'Inventario suministros de oficina', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.1.13', nombre: 'Seguros prepagados', grupo: 'Activo corriente', tipo: 'Activo', naturaleza: 'deudora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.2.1', nombre: 'Muebles y enseres', grupo: 'Activo no corriente', tipo: 'Activo', naturaleza: 'deudora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.2.2', nombre: 'Depreciación acumulada muebles', grupo: 'Activo no corriente', tipo: 'Activo', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.2.3', nombre: 'Equipo de computación', grupo: 'Activo no corriente', tipo: 'Activo', naturaleza: 'deudora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '1.2.4', nombre: 'Depreciación acumulada equipo computación', grupo: 'Activo no corriente', tipo: 'Activo', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '2.1.1', nombre: 'Proveedores', grupo: 'Pasivo corriente', tipo: 'Pasivo', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '2.1.2', nombre: 'Préstamo bancario por pagar', grupo: 'Pasivo corriente', tipo: 'Pasivo', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '2.1.3', nombre: 'IVA ventas', grupo: 'Pasivo corriente', tipo: 'Pasivo', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '2.1.4', nombre: 'Retención en la fuente por pagar', grupo: 'Pasivo corriente', tipo: 'Pasivo', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '2.1.5', nombre: 'Beneficios sociales por pagar', grupo: 'Pasivo corriente', tipo: 'Pasivo', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '2.1.6', nombre: '15% participación trabajadores', grupo: 'Pasivo corriente', tipo: 'Pasivo', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '2.1.7', nombre: '25% impuesto a la renta', grupo: 'Pasivo corriente', tipo: 'Pasivo', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '2.2.1', nombre: 'Hipotecas por pagar', grupo: 'Pasivo no corriente', tipo: 'Pasivo', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '3.1.1', nombre: 'Capital social', grupo: 'Patrimonio', tipo: 'Patrimonio', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '3.2.1', nombre: 'Reserva legal', grupo: 'Patrimonio', tipo: 'Patrimonio', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '3.4.3', nombre: 'Utilidad del ejercicio', grupo: 'Patrimonio', tipo: 'Patrimonio', naturaleza: 'acreedora', estado_financiero: 'situacion_financiera', es_movimiento: true },
    { codigo: '4.1.1', nombre: 'Ventas', grupo: 'Ingresos operacionales', tipo: 'Ingresos', naturaleza: 'acreedora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '4.1.2', nombre: 'Comisiones ganadas', grupo: 'Otros ingresos operacionales', tipo: 'Ingresos', naturaleza: 'acreedora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '4.2.1', nombre: 'Intereses ganados', grupo: 'Ingresos no operacionales', tipo: 'Ingresos', naturaleza: 'acreedora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '5.1.1', nombre: 'Costo de ventas', grupo: 'Costo de ventas', tipo: 'Costos', naturaleza: 'deudora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '5.2.1', nombre: 'Gasto sueldos', grupo: 'Gastos de administración', tipo: 'Gastos', naturaleza: 'deudora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '5.2.2', nombre: 'Gasto arriendo', grupo: 'Gastos de administración', tipo: 'Gastos', naturaleza: 'deudora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '5.2.3', nombre: 'Gasto suministros oficina', grupo: 'Gastos de administración', tipo: 'Gastos', naturaleza: 'deudora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '5.2.4', nombre: 'Gasto seguros', grupo: 'Gastos de administración', tipo: 'Gastos', naturaleza: 'deudora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '5.2.5', nombre: 'Gasto depreciación muebles', grupo: 'Gastos de administración', tipo: 'Gastos', naturaleza: 'deudora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '5.2.6', nombre: 'Gasto depreciación equipo computación', grupo: 'Gastos de administración', tipo: 'Gastos', naturaleza: 'deudora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '5.2.7', nombre: 'Gasto cuentas incobrables', grupo: 'Gastos de administración', tipo: 'Gastos', naturaleza: 'deudora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '5.3.1', nombre: 'Gasto comisiones vendedores', grupo: 'Gastos de ventas', tipo: 'Gastos', naturaleza: 'deudora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '5.3.2', nombre: 'Gasto publicidad', grupo: 'Gastos de ventas', tipo: 'Gastos', naturaleza: 'deudora', estado_financiero: 'resultados', es_movimiento: true },
    { codigo: '6.1', nombre: 'Resumen de pérdidas y ganancias', grupo: 'Cierre', tipo: 'Costos', naturaleza: 'deudora', estado_financiero: 'resultados', es_movimiento: true },
];

export const PRODUCTOS_CARCHI = [
    { codigo: 'REF-001', nombre: 'Refrigeradora Ecasa 12 pies' },
    { codigo: 'TV-001', nombre: 'Televisor Sony 14 pulgadas' },
    { codigo: 'COC-001', nombre: 'Cocina Ecasa 4 quemadores' },
];

seedRouter.post('/carchi', async (req, res, next) => {
    try {
        const { empresaId } = req.body;
        if (!empresaId) {
            res.status(400).json({ success: false, message: 'empresaId es requerido' });
            return;
        }

        // 1. Poblar catálogo de cuentas Carchi
        const cuentasToUpsert = CUENTAS_CARCHI.map(c => ({
            empresa_id: empresaId,
            codigo: c.codigo,
            nombre: c.nombre,
            grupo: c.grupo,
            tipo: c.tipo,
            naturaleza: c.naturaleza,
            estado_financiero: c.estado_financiero,
            es_movimiento: c.es_movimiento,
            nivel: c.codigo.split('.').length,
        }));

        const { error: cError } = await supabase
            .from('plan_cuentas')
            .upsert(cuentasToUpsert, { onConflict: 'empresa_id,codigo' });
        if (cError) throw cError;

        // 2. Poblar productos
        const { data: invCuenta } = await supabase
            .from('plan_cuentas')
            .select('id')
            .eq('empresa_id', empresaId)
            .eq('codigo', '1.1.4')
            .maybeSingle();

        const { data: costoCuenta } = await supabase
            .from('plan_cuentas')
            .select('id')
            .eq('empresa_id', empresaId)
            .eq('codigo', '5.1.1')
            .maybeSingle();

        const { data: ventaCuenta } = await supabase
            .from('plan_cuentas')
            .select('id')
            .eq('empresa_id', empresaId)
            .eq('codigo', '4.1.1')
            .maybeSingle();

        const productosToUpsert = PRODUCTOS_CARCHI.map(p => ({
            empresa_id: empresaId,
            codigo: p.codigo,
            nombre: p.nombre,
            cuenta_inventario_id: invCuenta?.id || null,
            cuenta_costo_id: costoCuenta?.id || null,
            cuenta_ingreso_id: ventaCuenta?.id || null,
        }));

        const { error: pError } = await supabase
            .from('productos')
            .upsert(productosToUpsert, { onConflict: 'empresa_id,codigo' });
        if (pError) throw pError;

        res.json({
            success: true,
            message: 'Catálogo de cuentas y productos de Carchi Cía. Ltda. poblados con éxito',
            cuentasCount: CUENTAS_CARCHI.length,
            productosCount: PRODUCTOS_CARCHI.length,
        });
    } catch (err) {
        next(err);
    }
});

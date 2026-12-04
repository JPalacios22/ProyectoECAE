import { Router } from 'express';

export const seedRouter = Router();

// Plan de cuentas de la hoja "Plan de Cuentas" del Excel Carchi: [código, cuenta, grupo, naturaleza]
const PLAN_CARCHI: Array<[string, string, string, 'deudora' | 'acreedora']> = [
    ['1.1.1', 'Caja', 'Activo corriente', 'deudora'],
    ['1.1.2', 'Caja chica', 'Activo corriente', 'deudora'],
    ['1.1.3', 'Bancos', 'Activo corriente', 'deudora'],
    ['1.1.4', 'Inventario de mercaderías', 'Activo corriente', 'deudora'],
    ['1.1.5', 'Clientes', 'Activo corriente', 'deudora'],
    ['1.1.6', 'Provisión cuentas incobrables', 'Activo corriente', 'acreedora'],
    ['1.1.7', 'Comisiones por cobrar', 'Activo corriente', 'deudora'],
    ['1.1.8', 'Anticipo de sueldos', 'Activo corriente', 'deudora'],
    ['1.1.9', 'IVA compras', 'Activo corriente', 'deudora'],
    ['1.1.12', 'Inventario suministros de oficina', 'Activo corriente', 'deudora'],
    ['1.1.13', 'Seguros prepagados', 'Activo corriente', 'deudora'],
    ['1.2.1', 'Muebles de oficina', 'Activo no corriente', 'deudora'],
    ['1.2.2', 'Depreciación acumulada muebles', 'Activo no corriente', 'acreedora'],
    ['1.2.3', 'Equipos de computación', 'Activo no corriente', 'deudora'],
    ['1.2.4', 'Depreciación acumulada equipos', 'Activo no corriente', 'acreedora'],
    ['1.2.5', 'Vehículos', 'Activo no corriente', 'deudora'],
    ['2.1.1', 'Aporte individual IESS por pagar', 'Pasivo corriente', 'acreedora'],
    ['2.1.2', 'Aporte patronal IESS por pagar', 'Pasivo corriente', 'acreedora'],
    ['2.1.3', 'Retenciones judiciales', 'Pasivo corriente', 'acreedora'],
    ['2.1.4', 'IVA ventas', 'Pasivo corriente', 'acreedora'],
    ['2.1.7', 'Proveedores', 'Pasivo corriente', 'acreedora'],
    ['2.1.8', 'Cuentas por pagar', 'Pasivo corriente', 'acreedora'],
    ['2.1.9', 'Documentos por pagar', 'Pasivo corriente', 'acreedora'],
    ['2.2.1', 'Préstamo bancario a largo plazo', 'Pasivo no corriente', 'acreedora'],
    ['3.1.1', 'Capital', 'Patrimonio', 'acreedora'],
    ['3.3.1', 'Donaciones de capital', 'Patrimonio', 'acreedora'],
    ['3.4.3', 'Utilidad del ejercicio', 'Patrimonio', 'acreedora'],
    ['4.1.1', 'Ventas', 'Ingresos operacionales', 'acreedora'],
    ['4.1.2', 'Comisiones ganadas', 'Otros ingresos operacionales', 'acreedora'],
    ['4.2.1', 'Intereses ganados', 'Ingresos no operacionales', 'acreedora'],
    ['5.1.1', 'Sueldos', 'Gastos de administración', 'deudora'],
    ['5.1.2', 'Aporte patronal', 'Gastos de administración', 'deudora'],
    ['5.1.3', 'Decimotercer sueldo', 'Gastos de administración', 'deudora'],
    ['5.1.4', 'Arriendos pagados', 'Gastos de administración', 'deudora'],
    ['5.1.6', 'Servicios básicos', 'Gastos de administración', 'deudora'],
    ['5.1.7', 'Suministros de oficina', 'Gastos de administración', 'deudora'],
    ['5.1.8', 'Cuentas incobrables', 'Gastos de administración', 'deudora'],
    ['5.1.9', 'Depreciación muebles de oficina', 'Gastos de administración', 'deudora'],
    ['5.1.10', 'Depreciación equipos de computación', 'Gastos de administración', 'deudora'],
    ['5.2.1', 'Publicidad', 'Gastos de ventas', 'deudora'],
    ['5.3.1', 'Intereses pagados', 'Gastos financieros', 'deudora'],
    ['5.3.2', 'Servicios bancarios', 'Gastos financieros', 'deudora'],
    ['5.4.1', 'Costo de ventas', 'Costo de ventas', 'deudora'],
    ['6.1', 'Resumen de pérdidas y ganancias', 'Cuenta de cierre', 'acreedora'],
];

// Regla del Excel: 1-3 → situación financiera; 4-5 → resultados; 6 → cuenta de cierre (no se presenta).
function tipoDeCuenta(codigo: string): string {
    if (codigo.startsWith('5.4')) return 'Costos';
    return ({ '1': 'Activo', '2': 'Pasivo', '3': 'Patrimonio', '4': 'Ingresos', '5': 'Gastos', '6': 'Cierre' } as Record<string, string>)[codigo[0]];
}

export const CUENTAS_CARCHI = PLAN_CARCHI.map(([codigo, nombre, grupo, naturaleza]) => ({
    codigo,
    nombre,
    grupo,
    tipo: tipoDeCuenta(codigo),
    naturaleza,
    estado_financiero: codigo[0] === '4' || codigo[0] === '5' || codigo[0] === '6' ? 'resultados' : 'situacion_financiera',
    permite_movimiento: true,
}));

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
            permite_movimiento: c.permite_movimiento,
            nivel: c.codigo.split('.').length,
        }));

        const { error: cError } = await res.locals.db
            .from('plan_cuentas')
            .upsert(cuentasToUpsert, { onConflict: 'empresa_id,codigo' });
        if (cError) throw cError;

        // 2. Poblar productos
        const { data: invCuenta } = await res.locals.db
            .from('plan_cuentas')
            .select('id')
            .eq('empresa_id', empresaId)
            .eq('codigo', '1.1.4')
            .maybeSingle();

        const { data: costoCuenta } = await res.locals.db
            .from('plan_cuentas')
            .select('id')
            .eq('empresa_id', empresaId)
            .eq('codigo', '5.4.1')
            .maybeSingle();

        const { data: ventaCuenta } = await res.locals.db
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

        const { error: pError } = await res.locals.db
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

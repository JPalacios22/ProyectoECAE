import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { atributosContables, type PlanCuentaInput } from '../../../lib/validations/planCuenta';

const BASE_PUC_STRUCTURE = [
  // 1. ACTIVO
  { codigo: '1', nombre: 'Activo', tipo: 'Activo', nivel: 1, permite_movimiento: false, padreCodigo: null },
  { codigo: '1.1', nombre: 'Activo Corriente', tipo: 'Activo', nivel: 2, permite_movimiento: false, padreCodigo: '1' },
  { codigo: '1.1.01', nombre: 'Caja General', tipo: 'Activo', nivel: 3, permite_movimiento: true, padreCodigo: '1.1' },
  { codigo: '1.1.02', nombre: 'Bancos e Instituciones Financieras', tipo: 'Activo', nivel: 3, permite_movimiento: true, padreCodigo: '1.1' },
  { codigo: '1.1.03', nombre: 'Cuentas por Cobrar Clientes', tipo: 'Activo', nivel: 3, permite_movimiento: true, padreCodigo: '1.1' },
  { codigo: '1.1.04', nombre: 'Inventarios de Mercaderías', tipo: 'Activo', nivel: 3, permite_movimiento: true, padreCodigo: '1.1' },
  { codigo: '1.2', nombre: 'Activo No Corriente', tipo: 'Activo', nivel: 2, permite_movimiento: false, padreCodigo: '1' },
  { codigo: '1.2.01', nombre: 'Propiedad, Planta y Equipo', tipo: 'Activo', nivel: 3, permite_movimiento: false, padreCodigo: '1.2' },
  { codigo: '1.2.01.01', nombre: 'Vehículos y Equipo de Transporte', tipo: 'Activo', nivel: 4, permite_movimiento: true, padreCodigo: '1.2.01' },
  { codigo: '1.2.01.02', nombre: 'Equipos de Computación', tipo: 'Activo', nivel: 4, permite_movimiento: true, padreCodigo: '1.2.01' },

  // 2. PASIVO
  { codigo: '2', nombre: 'Pasivo', tipo: 'Pasivo', nivel: 1, permite_movimiento: false, padreCodigo: null },
  { codigo: '2.1', nombre: 'Pasivo Corriente', tipo: 'Pasivo', nivel: 2, permite_movimiento: false, padreCodigo: '2' },
  { codigo: '2.1.01', nombre: 'Cuentas por Pagar Proveedores', tipo: 'Pasivo', nivel: 3, permite_movimiento: true, padreCodigo: '2.1' },
  { codigo: '2.1.02', nombre: 'Obligaciones Laborales por Pagar', tipo: 'Pasivo', nivel: 3, permite_movimiento: true, padreCodigo: '2.1' },
  { codigo: '2.1.03', nombre: 'Impuestos por Pagar', tipo: 'Pasivo', nivel: 3, permite_movimiento: true, padreCodigo: '2.1' },
  { codigo: '2.2', nombre: 'Pasivo No Corriente', tipo: 'Pasivo', nivel: 2, permite_movimiento: false, padreCodigo: '2' },
  { codigo: '2.2.01', nombre: 'Préstamos Bancarios a Largo Plazo', tipo: 'Pasivo', nivel: 3, permite_movimiento: true, padreCodigo: '2.2' },

  // 3. PATRIMONIO
  { codigo: '3', nombre: 'Patrimonio Neto', tipo: 'Patrimonio', nivel: 1, permite_movimiento: false, padreCodigo: null },
  { codigo: '3.1', nombre: 'Capital Social', tipo: 'Patrimonio', nivel: 2, permite_movimiento: true, padreCodigo: '3' },
  { codigo: '3.2', nombre: 'Reservas Legales', tipo: 'Patrimonio', nivel: 2, permite_movimiento: true, padreCodigo: '3' },
  { codigo: '3.3', nombre: 'Resultados Acumulados', tipo: 'Patrimonio', nivel: 2, permite_movimiento: true, padreCodigo: '3' },

  // 4. INGRESOS
  { codigo: '4', nombre: 'Ingresos Operacionales', tipo: 'Ingresos', nivel: 1, permite_movimiento: false, padreCodigo: null },
  { codigo: '4.1', nombre: 'Ventas de Bienes y Servicios', tipo: 'Ingresos', nivel: 2, permite_movimiento: true, padreCodigo: '4' },
  { codigo: '4.2', nombre: 'Otros Ingresos Financieros', tipo: 'Ingresos', nivel: 2, permite_movimiento: true, padreCodigo: '4' },

  // 5. GASTOS
  { codigo: '5', nombre: 'Costos y Gastos', tipo: 'Gastos', nivel: 1, permite_movimiento: false, padreCodigo: null },
  { codigo: '5.1', nombre: 'Costo de Ventas', tipo: 'Gastos', nivel: 2, permite_movimiento: true, padreCodigo: '5' },
  { codigo: '5.2', nombre: 'Gastos Administrativos', tipo: 'Gastos', nivel: 2, permite_movimiento: false, padreCodigo: '5' },
  { codigo: '5.2.01', nombre: 'Sueldos y Salarios', tipo: 'Gastos', nivel: 3, permite_movimiento: true, padreCodigo: '5.2' },
  { codigo: '5.2.02', nombre: 'Arriendos y Servicios Básicos', tipo: 'Gastos', nivel: 3, permite_movimiento: true, padreCodigo: '5.2' }
];

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const { empresaId } = await request.json();

    if (!empresaId) {
      return new Response(JSON.stringify({ error: 'ID de empresa requerido' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const supabase = createSupabaseServerClient(request, cookies);

    // Verificar si la empresa ya tiene cuentas
    const { count } = await supabase
      .from('plan_cuentas')
      .select('*', { count: 'exact', head: true })
      .eq('empresa_id', empresaId);

    if ((count || 0) > 0) {
      return new Response(
        JSON.stringify({ error: 'La empresa ya tiene cuentas configuradas. Solo se puede sembrar en un catálogo vacío.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Insertar secuencialmente para resolver las relaciones padre / hijo
    const createdMap: Record<string, string> = {};

    for (const item of BASE_PUC_STRUCTURE) {
      const padreId = item.padreCodigo ? createdMap[item.padreCodigo] || null : null;

      const { data: created, error } = await supabase
        .from('plan_cuentas')
        .insert({
          empresa_id: empresaId,
          codigo: item.codigo,
          nombre: item.nombre,
          tipo: item.tipo,
          ...atributosContables(item.tipo as PlanCuentaInput['tipo']),
          nivel: item.nivel,
          permite_movimiento: item.permite_movimiento,
          cuenta_padre_id: padreId
        })
        .select()
        .single();

      if (error) {
        return new Response(JSON.stringify({ error: `Error insertando cuenta ${item.codigo}: ${error.message}` }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      createdMap[item.codigo] = created.id;
    }

    return new Response(
      JSON.stringify({ success: true, count: BASE_PUC_STRUCTURE.length, message: 'Plan de Cuentas base importado con éxito.' }),
      { status: 201, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};

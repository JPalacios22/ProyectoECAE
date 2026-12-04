import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { planCuentaSchema, atributosContables } from '../../../lib/validations/planCuenta';

function calcularNivel(codigo: string): number {
  return codigo.split('.').length;
}

// GET: Obtener detalle de una cuenta contable
export const GET: APIRoute = async ({ params, request, cookies }) => {
  const { id } = params;
  const supabase = createSupabaseServerClient(request, cookies);

  const { data: cuenta, error } = await supabase
    .from('plan_cuentas')
    .select('*')
    .eq('id', id)
    .single();

  if (error || !cuenta) {
    return new Response(JSON.stringify({ error: 'Cuenta no encontrada' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  return new Response(JSON.stringify({ cuenta }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
};

// PUT: Actualizar cuenta contable (UPDATE)
export const PUT: APIRoute = async ({ params, request, cookies }) => {
  try {
    const { id } = params;
    if (!id) {
      return new Response(JSON.stringify({ error: 'ID de cuenta requerido' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const body = await request.json();
    const result = planCuentaSchema.safeParse(body);

    if (!result.success) {
      return new Response(
        JSON.stringify({
          error: 'Datos inválidos',
          details: result.error.flatten().fieldErrors
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { empresaId, codigo, nombre, tipo, naturaleza, grupo, permiteMovimiento, cuentaPadreId } = result.data;
    const supabase = createSupabaseServerClient(request, cookies);

    // 1. Validar que el código no colisione con otra cuenta de la misma empresa
    const { data: duplicate } = await supabase
      .from('plan_cuentas')
      .select('id')
      .eq('empresa_id', empresaId)
      .eq('codigo', codigo)
      .neq('id', id)
      .maybeSingle();

    if (duplicate) {
      return new Response(
        JSON.stringify({ error: `El código contable "${codigo}" ya está asignado a otra cuenta.` }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 2. Si tiene subcuentas hijas, NO puede ser cuenta de movimiento directo
    const { count: childCount } = await supabase
      .from('plan_cuentas')
      .select('*', { count: 'exact', head: true })
      .eq('cuenta_padre_id', id);

    if ((childCount || 0) > 0 && permiteMovimiento) {
      return new Response(
        JSON.stringify({
          error: `Esta cuenta tiene ${childCount} subcuenta(s) dependiente(s). Una cuenta de acumulación (padre) no puede ser marcada como de movimiento directo.`
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 3. No permitir que una cuenta sea padre de sí misma
    if (cuentaPadreId === id) {
      return new Response(
        JSON.stringify({ error: 'Una cuenta contable no puede ser cuenta padre de sí misma.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const nivelCalculado = calcularNivel(codigo);

    // 4. Actualizar
    const { data: updatedCuenta, error: updateError } = await supabase
      .from('plan_cuentas')
      .update({
        codigo,
        nombre,
        tipo,
        ...atributosContables(tipo, naturaleza, grupo),
        nivel: nivelCalculado,
        permite_movimiento: permiteMovimiento,
        cuenta_padre_id: cuentaPadreId || null
      })
      .eq('id', id)
      .select()
      .single();

    if (updateError) {
      return new Response(JSON.stringify({ error: updateError.message }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response(
      JSON.stringify({ success: true, cuenta: updatedCuenta, message: 'Cuenta contable actualizada con éxito' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

// DELETE: Eliminar cuenta con validación de no huérfanas (DELETE)
export const DELETE: APIRoute = async ({ params, request, cookies }) => {
  try {
    const { id } = params;
    if (!id) {
      return new Response(JSON.stringify({ error: 'ID de cuenta requerido' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const supabase = createSupabaseServerClient(request, cookies);

    // 1. Integridad contable: Verificar si tiene subcuentas hijas
    const { count: childCount } = await supabase
      .from('plan_cuentas')
      .select('*', { count: 'exact', head: true })
      .eq('cuenta_padre_id', id);

    if ((childCount || 0) > 0) {
      return new Response(
        JSON.stringify({
          error: `No es posible eliminar esta cuenta porque contiene ${childCount} subcuenta(s) dependiente(s). Primero debes reasignar o eliminar sus subcuentas.`
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 2. Proceder con la eliminación
    const { error: deleteError } = await supabase
      .from('plan_cuentas')
      .delete()
      .eq('id', id);

    if (deleteError) {
      return new Response(JSON.stringify({ error: deleteError.message }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Cuenta contable eliminada correctamente' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

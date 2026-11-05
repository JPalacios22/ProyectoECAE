import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { empresaSchema } from '../../../lib/validations/empresa';

// GET: Obtener detalle de una empresa
export const GET: APIRoute = async ({ params, request, cookies }) => {
  const { id } = params;
  const supabase = createSupabaseServerClient(request, cookies);

  const { data: empresa, error } = await supabase
    .from('empresas')
    .select('*')
    .eq('id', id)
    .single();

  if (error || !empresa) {
    return new Response(JSON.stringify({ error: 'Empresa no encontrada' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  return new Response(JSON.stringify({ empresa }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
};

// PUT: Actualizar datos de empresa (UPDATE)
export const PUT: APIRoute = async ({ params, request, cookies }) => {
  try {
    const { id } = params;
    if (!id) {
      return new Response(JSON.stringify({ error: 'ID de empresa requerido' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const body = await request.json();
    const result = empresaSchema.safeParse(body);

    if (!result.success) {
      return new Response(
        JSON.stringify({
          error: 'Datos inválidos',
          details: result.error.flatten().fieldErrors
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { rucNit, razonSocial, nombreComercial, direccion, telefono, email, monedaBase, activo } = result.data;
    const supabase = createSupabaseServerClient(request, cookies);

    // Validar unicidad de RUC excluyendo el ID actual
    const { data: existing } = await supabase
      .from('empresas')
      .select('id')
      .eq('ruc_nit', rucNit)
      .neq('id', id)
      .maybeSingle();

    if (existing) {
      return new Response(
        JSON.stringify({ error: `El RUC/NIT ${rucNit} ya está registrado para otra empresa.` }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { data: updatedEmpresa, error: updateError } = await supabase
      .from('empresas')
      .update({
        ruc_nit: rucNit,
        razon_social: razonSocial,
        nombre_comercial: nombreComercial || null,
        direccion: direccion || null,
        telefono: telefono || null,
        email: email || null,
        moneda_base: monedaBase,
        activo: activo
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
      JSON.stringify({ success: true, empresa: updatedEmpresa, message: 'Empresa actualizada exitosamente' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

// DELETE: Baja lógica (activo = false) o eliminación física segura
export const DELETE: APIRoute = async ({ params, request, cookies }) => {
  try {
    const { id } = params;
    if (!id) {
      return new Response(JSON.stringify({ error: 'ID de empresa requerido' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const supabase = createSupabaseServerClient(request, cookies);
    const url = new URL(request.url);
    const permanent = url.searchParams.get('permanent') === 'true';

    // Verificar si tiene cuentas asociadas en plan_cuentas
    const { count: cuentasCount } = await supabase
      .from('plan_cuentas')
      .select('*', { count: 'exact', head: true })
      .eq('empresa_id', id);

    if (permanent && (cuentasCount || 0) > 0) {
      return new Response(
        JSON.stringify({
          error: `No es posible eliminar permanentemente la empresa porque tiene ${cuentasCount} cuenta(s) en su catálogo contable. Se recomienda realizar una baja lógica (desactivar).`
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (permanent) {
      const { error } = await supabase.from('empresas').delete().eq('id', id);
      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(
        JSON.stringify({ success: true, message: 'Empresa eliminada permanentemente' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    } else {
      // Baja lógica (Buenas prácticas contables para integridad de datos)
      const { error } = await supabase
        .from('empresas')
        .update({ activo: false })
        .eq('id', id);

      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      return new Response(
        JSON.stringify({ success: true, message: 'Empresa desactivada (baja lógica) correctamente' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

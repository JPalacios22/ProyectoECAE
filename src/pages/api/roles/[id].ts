import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { rolSchema } from '../../../lib/validations/rol';

// PUT: Modificar rol existente (UPDATE)
export const PUT: APIRoute = async ({ params, request, cookies, locals }) => {
  try {
    if (locals.rolNombre !== 'Administrador') {
      return new Response(JSON.stringify({ error: 'Acceso denegado: solo Administradores pueden editar roles.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const { id } = params;
    if (!id) {
      return new Response(JSON.stringify({ error: 'ID de rol requerido' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const body = await request.json();
    const result = rolSchema.safeParse(body);

    if (!result.success) {
      return new Response(
        JSON.stringify({
          error: 'Datos inválidos',
          details: result.error.flatten().fieldErrors
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { nombre, descripcion } = result.data;
    const supabase = createSupabaseServerClient(request, cookies);

    // Obtener rol actual
    const { data: currentRol } = await supabase.from('roles').select('*').eq('id', id).single();
    if (!currentRol) {
      return new Response(JSON.stringify({ error: 'Rol no encontrado' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Proteger el nombre del rol fundamental 'Administrador'
    if (currentRol.nombre === 'Administrador' && nombre !== 'Administrador') {
      return new Response(
        JSON.stringify({ error: 'El nombre del rol "Administrador" es reservado del sistema y no puede cambiarse.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Validar nombre único en otros roles
    const { data: existing } = await supabase
      .from('roles')
      .select('id')
      .ilike('nombre', nombre)
      .neq('id', id)
      .maybeSingle();

    if (existing) {
      return new Response(
        JSON.stringify({ error: `Ya existe otro rol con el nombre "${nombre}".` }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { data: updatedRol, error: updateError } = await supabase
      .from('roles')
      .update({
        nombre,
        descripcion: descripcion || null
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
      JSON.stringify({ success: true, rol: updatedRol, message: 'Rol actualizado exitosamente' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

// DELETE: Eliminar rol (DELETE)
export const DELETE: APIRoute = async ({ params, request, cookies, locals }) => {
  try {
    if (locals.rolNombre !== 'Administrador') {
      return new Response(JSON.stringify({ error: 'Acceso denegado: solo Administradores pueden eliminar roles.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const { id } = params;
    if (!id) {
      return new Response(JSON.stringify({ error: 'ID de rol requerido' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const supabase = createSupabaseServerClient(request, cookies);

    // Obtener rol
    const { data: currentRol } = await supabase.from('roles').select('nombre').eq('id', id).single();
    if (!currentRol) {
      return new Response(JSON.stringify({ error: 'Rol no encontrado' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Regla de seguridad: No se puede eliminar el rol Administrador
    if (currentRol.nombre === 'Administrador') {
      return new Response(
        JSON.stringify({ error: 'El rol "Administrador" es fundamental para la seguridad del sistema y no puede eliminarse.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Integridad referencial: Comprobar si hay usuarios asignados a este rol
    const { count: usersCount } = await supabase
      .from('perfiles')
      .select('*', { count: 'exact', head: true })
      .eq('rol_id', id);

    if ((usersCount || 0) > 0) {
      return new Response(
        JSON.stringify({
          error: `No es posible eliminar el rol "${currentRol.nombre}" porque actualmente tiene ${usersCount} usuario(s) asignado(s). Reasigna los usuarios a otro rol primero.`
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Eliminar permisos asociados en menu_roles primero
    await supabase.from('menu_roles').delete().eq('rol_id', id);

    // Eliminar rol
    const { error: deleteError } = await supabase.from('roles').delete().eq('id', id);

    if (deleteError) {
      return new Response(JSON.stringify({ error: deleteError.message }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response(
      JSON.stringify({ success: true, message: `Rol "${currentRol.nombre}" eliminado exitosamente.` }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

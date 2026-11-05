import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { menuSchema } from '../../../lib/validations/menu';

// PUT: Actualizar menú existente y reasignar roles (UPDATE)
export const PUT: APIRoute = async ({ params, request, cookies }) => {
  try {
    const { id } = params;
    if (!id) {
      return new Response(JSON.stringify({ error: 'ID de menú no proporcionado' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const body = await request.json();
    const result = menuSchema.safeParse(body);

    if (!result.success) {
      return new Response(
        JSON.stringify({
          error: 'Datos inválidos',
          details: result.error.flatten().fieldErrors
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { titulo, ruta, icono, orden, activo, rolesPermitidos } = result.data;
    const supabase = createSupabaseServerClient(request, cookies);

    // 1. Actualizar datos base del menú
    const { data: updatedMenu, error: menuError } = await supabase
      .from('menus')
      .update({
        titulo,
        ruta,
        icono,
        orden,
        activo
      })
      .eq('id', id)
      .select()
      .single();

    if (menuError) {
      return new Response(JSON.stringify({ error: menuError.message }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // 2. Reasignar roles: eliminar roles anteriores y reinsertar seleccionados
    await supabase.from('menu_roles').delete().eq('menu_id', id);

    if (rolesPermitidos && rolesPermitidos.length > 0) {
      const menuRolesPayload = rolesPermitidos.map((rolId) => ({
        menu_id: id,
        rol_id: rolId
      }));

      const { error: rolesError } = await supabase
        .from('menu_roles')
        .insert(menuRolesPayload);

      if (rolesError) {
        return new Response(
          JSON.stringify({
            error: 'Menú actualizado pero ocurrió un error asignando roles: ' + rolesError.message
          }),
          { status: 207, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    return new Response(
      JSON.stringify({ success: true, menu: updatedMenu, message: 'Menú actualizado exitosamente' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

// DELETE: Eliminar menú (DELETE)
export const DELETE: APIRoute = async ({ params, request, cookies }) => {
  try {
    const { id } = params;
    if (!id) {
      return new Response(JSON.stringify({ error: 'ID de menú no proporcionado' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const supabase = createSupabaseServerClient(request, cookies);

    // Eliminación en cascada en menus y menu_roles
    const { error } = await supabase.from('menus').delete().eq('id', id);

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Menú eliminado correctamente' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

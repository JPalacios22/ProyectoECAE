import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { menuSchema } from '../../../lib/validations/menu';

// GET: Listar todos los menús con sus roles asociados (SELECT)
export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(request, cookies);

  const { data: menus, error } = await supabase
    .from('menus')
    .select(`
      id,
      titulo,
      ruta,
      icono,
      orden,
      activo,
      created_at,
      menu_roles (
        rol_id,
        roles (
          id,
          nombre
        )
      )
    `)
    .order('orden', { ascending: true });

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // Normalizar datos para consumo fácil en el cliente
  const formattedMenus = (menus || []).map((m: any) => ({
    id: m.id,
    titulo: m.titulo,
    ruta: m.ruta,
    icono: m.icono,
    orden: m.orden,
    activo: m.activo,
    created_at: m.created_at,
    roles: (m.menu_roles || []).map((mr: any) => ({
      id: mr.rol_id,
      nombre: mr.roles?.nombre
    }))
  }));

  return new Response(JSON.stringify({ menus: formattedMenus }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
};

// POST: Crear nuevo menú y asignar roles (INSERT)
export const POST: APIRoute = async ({ request, cookies }) => {
  try {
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

    // 1. Insertar Menú en la base de datos
    const { data: nuevoMenu, error: menuError } = await supabase
      .from('menus')
      .insert({
        titulo,
        ruta,
        icono,
        orden,
        activo
      })
      .select()
      .single();

    if (menuError) {
      return new Response(JSON.stringify({ error: menuError.message }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // 2. Asociar los roles en menu_roles
    if (rolesPermitidos && rolesPermitidos.length > 0) {
      const menuRolesPayload = rolesPermitidos.map((rolId) => ({
        menu_id: nuevoMenu.id,
        rol_id: rolId
      }));

      const { error: rolesError } = await supabase
        .from('menu_roles')
        .insert(menuRolesPayload);

      if (rolesError) {
        return new Response(
          JSON.stringify({
            error: 'Menú creado pero hubo un error asignando roles: ' + rolesError.message
          }),
          { status: 207, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    return new Response(
      JSON.stringify({ success: true, menu: nuevoMenu, message: 'Menú creado exitosamente' }),
      { status: 201, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

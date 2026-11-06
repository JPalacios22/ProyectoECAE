import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { rolSchema } from '../../../lib/validations/rol';

// GET: Listar todos los roles
export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(request, cookies);

  const { data: roles, error } = await supabase
    .from('roles')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  return new Response(JSON.stringify({ roles: roles || [] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
};

// POST: Crear nuevo rol (INSERT)
export const POST: APIRoute = async ({ request, cookies, locals }) => {
  try {
    // 1. Autorización: solo Administrador
    if (locals.rolNombre !== 'Administrador') {
      return new Response(JSON.stringify({ error: 'Acceso denegado: solo Administradores pueden crear roles.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const body = await request.json();
    const result = rolSchema.safeParse(body);

    if (!result.success) {
      return new Response(
        JSON.stringify({
          error: 'Datos del rol inválidos',
          details: result.error.flatten().fieldErrors
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { nombre, descripcion } = result.data;
    const supabase = createSupabaseServerClient(request, cookies);

    // 2. Validar que no exista un rol con el mismo nombre
    const { data: existing } = await supabase
      .from('roles')
      .select('id')
      .ilike('nombre', nombre)
      .maybeSingle();

    if (existing) {
      return new Response(
        JSON.stringify({ error: `Ya existe un rol registrado con el nombre "${nombre}".` }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 3. Insertar rol
    const { data: nuevoRol, error: insertError } = await supabase
      .from('roles')
      .insert({
        nombre,
        descripcion: descripcion || null
      })
      .select()
      .single();

    if (insertError) {
      return new Response(JSON.stringify({ error: insertError.message }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response(
      JSON.stringify({ success: true, rol: nuevoRol, message: 'Rol creado exitosamente' }),
      { status: 201, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

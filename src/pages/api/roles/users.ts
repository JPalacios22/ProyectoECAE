import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';

// PATCH: Actualizar el rol o estado activo de un usuario
export const PATCH: APIRoute = async ({ request, cookies }) => {
  try {
    const { userId, rolId, activo } = await request.json();

    if (!userId) {
      return new Response(JSON.stringify({ error: 'ID de usuario requerido' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const supabase = createSupabaseServerClient(request, cookies);

    const updatePayload: Record<string, any> = {};
    if (rolId !== undefined) updatePayload.rol_id = rolId;
    if (activo !== undefined) updatePayload.activo = activo;

    const { data, error } = await supabase
      .from('perfiles')
      .update(updatePayload)
      .eq('id', userId)
      .select()
      .single();

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response(
      JSON.stringify({ success: true, perfil: data, message: 'Usuario actualizado con éxito' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

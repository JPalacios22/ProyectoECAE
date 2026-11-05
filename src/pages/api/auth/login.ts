import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { loginSchema } from '../../../lib/validations/auth';

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const body = await request.json();
    const result = loginSchema.safeParse(body);

    if (!result.success) {
      return new Response(
        JSON.stringify({
          error: 'Datos de inicio de sesión inválidos',
          details: result.error.flatten().fieldErrors
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { email, password } = result.data;
    const supabase = createSupabaseServerClient(request, cookies);

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      let mensajeError = 'Error al iniciar sesión';
      if (error.message.includes('Invalid login credentials')) {
        mensajeError = 'Correo electrónico o contraseña incorrectos';
      } else if (error.message.includes('Email not confirmed')) {
        mensajeError = 'Por favor verifica tu correo electrónico antes de ingresar';
      } else {
        mensajeError = error.message;
      }

      return new Response(
        JSON.stringify({ error: mensajeError }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Verificar si el perfil está activo en public.perfiles
    if (data.user) {
      const { data: perfil } = await supabase
        .from('perfiles')
        .select('activo')
        .eq('id', data.user.id)
        .single();

      if (perfil && perfil.activo === false) {
        await supabase.auth.signOut();
        return new Response(
          JSON.stringify({ error: 'Tu cuenta se encuentra inactiva. Contacta al administrador.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    return new Response(
      JSON.stringify({ success: true, redirect: '/dashboard' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

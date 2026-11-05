import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { registerSchema } from '../../../lib/validations/auth';

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const body = await request.json();
    const result = registerSchema.safeParse(body);

    if (!result.success) {
      return new Response(
        JSON.stringify({
          error: 'Datos de registro inválidos',
          details: result.error.flatten().fieldErrors
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { fullName, email, password } = result.data;
    const supabase = createSupabaseServerClient(request, cookies);

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName
        }
      }
    });

    if (error) {
      let mensajeError = error.message;
      if (error.message.includes('User already registered')) {
        mensajeError = 'Ya existe una cuenta registrada con este correo electrónico';
      }

      return new Response(
        JSON.stringify({ error: mensajeError }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Verificar si se inició sesión automáticamente o si requiere confirmación de email
    const requiereConfirmacion = data.user && data.user.identities && data.user.identities.length > 0 && !data.session;

    return new Response(
      JSON.stringify({
        success: true,
        requiereConfirmacion,
        message: requiereConfirmacion
          ? 'Cuenta registrada. Por favor revisa tu correo electrónico para confirmar tu cuenta.'
          : 'Registro exitoso. Redirigiendo...',
        redirect: requiereConfirmacion ? null : '/dashboard'
      }),
      { status: 201, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

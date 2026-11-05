import type { APIRoute } from 'astro';

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const { empresaId } = await request.json();

    if (!empresaId) {
      cookies.delete('contasys_empresa_activa', { path: '/' });
      return new Response(JSON.stringify({ success: true, message: 'Empresa activa deseleccionada' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    cookies.set('contasys_empresa_activa', empresaId, {
      path: '/',
      httpOnly: false, // Accesible tanto en cliente como servidor
      sameSite: 'lax',
      secure: import.meta.env.PROD,
      maxAge: 60 * 60 * 24 * 30 // 30 días
    });

    return new Response(JSON.stringify({ success: true, empresaId, message: 'Empresa activa establecida' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};

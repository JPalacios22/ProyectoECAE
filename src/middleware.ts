import { defineMiddleware } from 'astro:middleware';
import { createSupabaseServerClient } from './lib/supabase/server';
import type { RolNombre } from './lib/types/database';

const PUBLIC_ROUTES = [
  '/',
  '/auth/login',
  '/auth/register',
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/logout',
  '/favicon.svg'
];

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;

  // Permitir libre acceso a rutas públicas y estáticas
  const isPublicRoute = PUBLIC_ROUTES.includes(pathname);
  const isStaticAsset = pathname.startsWith('/_astro') || pathname.startsWith('/favicon') || pathname.includes('.');

  if (isPublicRoute || isStaticAsset) {
    return next();
  }

  const supabase = createSupabaseServerClient(context.request, context.cookies);
  const {
    data: { user }
  } = await supabase.auth.getUser();

  // Si no está autenticado, redirigir a Login o devolver 401 si es API
  if (!user) {
    if (pathname.startsWith('/api/')) {
      return new Response(JSON.stringify({ error: 'No autenticado. Por favor inicia sesión.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    return context.redirect('/auth/login', 302);
  }

  // Cargar perfil y rol asignado
  const { data: perfilData } = await supabase
    .from('perfiles')
    .select('id, full_name, email, rol_id, activo, created_at, rol:roles(id, nombre, descripcion)')
    .eq('id', user.id)
    .single();

  // Validar si la cuenta está activa
  if (!perfilData || perfilData.activo === false) {
    await supabase.auth.signOut();
    return context.redirect('/auth/login?error=inactive', 302);
  }

  const rolNombre = (perfilData.rol as any)?.nombre as RolNombre;

  // Asignar a context.locals para consumo instantáneo en componentes y páginas
  context.locals.user = user;
  context.locals.perfil = perfilData as any;
  context.locals.rolNombre = rolNombre;

  // Regla RBAC: Las rutas bajo /configuracion, /api/menu y /api/roles son exclusivas para Administradores
  if (pathname.startsWith('/configuracion') || pathname.startsWith('/api/menu') || pathname.startsWith('/api/roles')) {
    if (rolNombre !== 'Administrador') {
      if (pathname.startsWith('/api/')) {
        return new Response(JSON.stringify({ error: 'Acceso denegado: Se requiere rol de Administrador.' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return context.redirect('/dashboard?error=unauthorized', 302);
    }
  }

  // Regla RBAC: el cierre del ejercicio es del Contador o el Administrador
  if (pathname.startsWith('/contabilidad/cierre') && rolNombre !== 'Administrador' && rolNombre !== 'Contador') {
    return context.redirect('/dashboard?error=unauthorized', 302);
  }

  return next();
});

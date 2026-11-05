import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { empresaSchema } from '../../../lib/validations/empresa';

// GET: Listar empresas (SELECT)
export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(request, cookies);
  const url = new URL(request.url);
  const search = url.searchParams.get('q')?.trim() || '';

  let query = supabase
    .from('empresas')
    .select('*')
    .order('created_at', { ascending: false });

  if (search) {
    query = query.or(`razon_social.ilike.%${search}%,ruc_nit.ilike.%${search}%,nombre_comercial.ilike.%${search}%`);
  }

  const { data: empresas, error } = await query;

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  return new Response(JSON.stringify({ empresas }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
};

// POST: Registrar nueva empresa (INSERT)
export const POST: APIRoute = async ({ request, cookies, locals }) => {
  try {
    const body = await request.json();
    const result = empresaSchema.safeParse(body);

    if (!result.success) {
      return new Response(
        JSON.stringify({
          error: 'Datos de empresa inválidos',
          details: result.error.flatten().fieldErrors
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { rucNit, razonSocial, nombreComercial, direccion, telefono, email, monedaBase, activo } = result.data;
    const supabase = createSupabaseServerClient(request, cookies);

    // Verificar si ya existe una empresa con el mismo RUC/NIT
    const { data: existing } = await supabase
      .from('empresas')
      .select('id')
      .eq('ruc_nit', rucNit)
      .single();

    if (existing) {
      return new Response(
        JSON.stringify({ error: `Ya existe una empresa registrada con el RUC/NIT: ${rucNit}` }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const userId = locals.user?.id || null;

    const { data: nuevaEmpresa, error: insertError } = await supabase
      .from('empresas')
      .insert({
        ruc_nit: rucNit,
        razon_social: razonSocial,
        nombre_comercial: nombreComercial || null,
        direccion: direccion || null,
        telefono: telefono || null,
        email: email || null,
        moneda_base: monedaBase,
        activo: activo,
        creado_por: userId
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
      JSON.stringify({ success: true, empresa: nuevaEmpresa, message: 'Empresa registrada exitosamente' }),
      { status: 201, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

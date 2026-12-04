import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { planCuentaSchema, atributosContables } from '../../../lib/validations/planCuenta';

// Función para determinar el nivel jerárquico según la notación por puntos
function calcularNivel(codigo: string): number {
  const partes = codigo.split('.');
  return partes.length;
}

// GET: Listar cuentas del plan de una empresa (SELECT)
export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(request, cookies);
  const url = new URL(request.url);

  // Obtener empresaId desde query param o cookie de contexto
  const empresaId = url.searchParams.get('empresaId') || cookies.get('contasys_empresa_activa')?.value;

  if (!empresaId) {
    return new Response(JSON.stringify({ error: 'Debes seleccionar una empresa para consultar su Plan de Cuentas' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const { data: cuentas, error } = await supabase
    .from('plan_cuentas')
    .select('*')
    .eq('empresa_id', empresaId)
    .order('codigo', { ascending: true });

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  return new Response(JSON.stringify({ cuentas: cuentas || [] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
};

// POST: Crear nueva cuenta contable (INSERT)
export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const body = await request.json();
    const result = planCuentaSchema.safeParse(body);

    if (!result.success) {
      return new Response(
        JSON.stringify({
          error: 'Datos de la cuenta contable inválidos',
          details: result.error.flatten().fieldErrors
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { empresaId, codigo, nombre, tipo, naturaleza, grupo, permiteMovimiento, cuentaPadreId } = result.data;
    const supabase = createSupabaseServerClient(request, cookies);

    // 1. Validar que no exista el código en esta empresa
    const { data: existing } = await supabase
      .from('plan_cuentas')
      .select('id')
      .eq('empresa_id', empresaId)
      .eq('codigo', codigo)
      .maybeSingle();

    if (existing) {
      return new Response(
        JSON.stringify({ error: `El código contable "${codigo}" ya está registrado en esta empresa.` }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 2. Calcular nivel jerárquico automáticamente
    const nivelCalculado = calcularNivel(codigo);

    // 3. Si tiene cuenta padre, validar y actualizar al padre para que no sea de movimiento
    let parentId = cuentaPadreId || null;
    if (parentId) {
      // Regla contable: una cuenta padre acumula y no debe permitir movimiento directo
      await supabase
        .from('plan_cuentas')
        .update({ permite_movimiento: false })
        .eq('id', parentId);
    }

    // 4. Insertar cuenta
    const { data: nuevaCuenta, error: insertError } = await supabase
      .from('plan_cuentas')
      .insert({
        empresa_id: empresaId,
        codigo,
        nombre,
        tipo,
        ...atributosContables(tipo, naturaleza, grupo),
        nivel: nivelCalculado,
        permite_movimiento: permiteMovimiento,
        cuenta_padre_id: parentId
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
      JSON.stringify({ success: true, cuenta: nuevaCuenta, message: 'Cuenta contable creada exitosamente' }),
      { status: 201, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

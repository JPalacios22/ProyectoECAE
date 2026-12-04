-- Migration 07: Cierre de huecos de seguridad
-- En una base ya creada: ejecutar de nuevo 02_triggers.sql, luego 05, 06 y este archivo (en ese orden).

-- 1. Solo un Administrador puede cambiar el rol o el estado activo de un perfil.
--    La política RLS deja a cada usuario editar su propio perfil, pero no limita columnas.
--    auth.uid() es NULL en el editor SQL / service role: ahí se permite.
CREATE OR REPLACE FUNCTION public.proteger_rol_perfil()
RETURNS TRIGGER AS $$
BEGIN
    IF (NEW.rol_id IS DISTINCT FROM OLD.rol_id OR NEW.activo IS DISTINCT FROM OLD.activo)
       AND auth.uid() IS NOT NULL
       AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Solo un Administrador puede cambiar el rol o el estado de un usuario.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trigger_perfiles_proteger_rol ON public.perfiles;
CREATE TRIGGER trigger_perfiles_proteger_rol
    BEFORE UPDATE ON public.perfiles
    FOR EACH ROW
    EXECUTE FUNCTION public.proteger_rol_perfil();

-- 2. Las funciones SECURITY DEFINER saltan RLS: nadie sin sesión debe poder llamarlas.
REVOKE EXECUTE ON FUNCTION public.fn_registrar_asiento(JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_registrar_asiento(JSONB, JSONB) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.fn_registrar_kardex_con_asiento(JSONB, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_registrar_kardex_con_asiento(JSONB, JSONB, JSONB) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.fn_registrar_cierre(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_registrar_cierre(JSONB) TO authenticated;

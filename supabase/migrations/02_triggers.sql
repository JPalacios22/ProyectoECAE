-- ==============================================================================
-- 02_TRIGGERS.SQL: Funciones Auxiliares y Triggers de Sincronización
-- ==============================================================================

-- 1. FUNCIÓN PARA ACTUALIZAR EL CAMPO updated_at AUTOMÁTICAMENTE
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Triggers de actualización temporal
DROP TRIGGER IF EXISTS trigger_perfiles_updated_at ON public.perfiles;
CREATE TRIGGER trigger_perfiles_updated_at
    BEFORE UPDATE ON public.perfiles
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trigger_empresas_updated_at ON public.empresas;
CREATE TRIGGER trigger_empresas_updated_at
    BEFORE UPDATE ON public.empresas
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trigger_plan_cuentas_updated_at ON public.plan_cuentas;
CREATE TRIGGER trigger_plan_cuentas_updated_at
    BEFORE UPDATE ON public.plan_cuentas
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- 2. FUNCIÓN HELPER: OBTENER EL NOMBRE DEL ROL DEL USUARIO ACTUAL
CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS VARCHAR AS $$
DECLARE
    v_rol_nombre VARCHAR;
BEGIN
    SELECT r.nombre INTO v_rol_nombre
    FROM public.perfiles p
    JOIN public.roles r ON r.id = p.rol_id
    WHERE p.id = auth.uid() AND p.activo = true;

    RETURN v_rol_nombre;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- 3. FUNCIÓN HELPER: VERIFICAR SI EL USUARIO ACTUAL ES ADMINISTRADOR
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN (public.get_current_user_role() = 'Administrador');
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- 4. FUNCIÓN & TRIGGER: CREACIÓN AUTOMÁTICA DE PERFIL AL REGISTRAR EN auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_rol_id UUID;
    v_total_users INTEGER;
    v_full_name VARCHAR;
BEGIN
    -- Determinar el nombre completo desde los metadatos de registro
    v_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));

    -- Contar usuarios existentes para asignar Administrador al primer usuario registrado
    SELECT COUNT(*) INTO v_total_users FROM public.perfiles;

    IF v_total_users = 0 THEN
        -- El primer usuario del sistema se convierte automáticamente en Administrador
        SELECT id INTO v_rol_id FROM public.roles WHERE nombre = 'Administrador' LIMIT 1;
    ELSE
        -- Si viene un rol especificado en los metadatos y existe, se asigna; de lo contrario se asigna 'Auxiliar'
        IF NEW.raw_user_meta_data->>'rol_id' IS NOT NULL THEN
            SELECT id INTO v_rol_id FROM public.roles WHERE id = (NEW.raw_user_meta_data->>'rol_id')::UUID;
        END IF;

        IF v_rol_id IS NULL THEN
            SELECT id INTO v_rol_id FROM public.roles WHERE nombre = 'Auxiliar' LIMIT 1;
        END IF;
    END IF;

    -- Si aún no existe el rol en la tabla, buscar cualquier rol disponible como fallback
    IF v_rol_id IS NULL THEN
        SELECT id INTO v_rol_id FROM public.roles ORDER BY created_at ASC LIMIT 1;
    END IF;

    -- Insertar el perfil público
    INSERT INTO public.perfiles (id, full_name, email, rol_id, activo)
    VALUES (NEW.id, v_full_name, NEW.email, v_rol_id, true)
    ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        email = EXCLUDED.email;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Vincular trigger al evento INSERT en auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

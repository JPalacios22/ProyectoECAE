-- ==============================================================================
-- CONTASYS - SETUP COMPLETO DE BASE DE DATOS PARA SUPABASE
-- Ejecuta este script en el "SQL Editor" de tu panel de control de Supabase.
-- ==============================================================================

-- ==============================================================================
-- 1. EXTENSIONES & TABLAS BASE
-- ==============================================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- TABLA: ROLES
CREATE TABLE IF NOT EXISTS public.roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre VARCHAR(50) UNIQUE NOT NULL,
    descripcion TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- TABLA: PERFILES (Extensión de auth.users)
CREATE TABLE IF NOT EXISTS public.perfiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(255) NOT NULL,
    rol_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
    activo BOOLEAN DEFAULT true NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_perfiles_rol_id ON public.perfiles(rol_id);
CREATE INDEX IF NOT EXISTS idx_perfiles_email ON public.perfiles(email);

-- TABLA: MENUS (Gestión Dinámica de Navegación)
CREATE TABLE IF NOT EXISTS public.menus (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    titulo VARCHAR(60) NOT NULL,
    ruta VARCHAR(120) NOT NULL,
    icono VARCHAR(50) DEFAULT 'folder' NOT NULL,
    orden INTEGER DEFAULT 0 NOT NULL,
    activo BOOLEAN DEFAULT true NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_menus_orden ON public.menus(orden ASC);

-- TABLA: MENU_ROLES (Asociación N:M entre Menús y Roles permitidos)
CREATE TABLE IF NOT EXISTS public.menu_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    menu_id UUID NOT NULL REFERENCES public.menus(id) ON DELETE CASCADE,
    rol_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT uq_menu_rol UNIQUE (menu_id, rol_id)
);

CREATE INDEX IF NOT EXISTS idx_menu_roles_menu_id ON public.menu_roles(menu_id);
CREATE INDEX IF NOT EXISTS idx_menu_roles_rol_id ON public.menu_roles(rol_id);

-- TABLA: EMPRESAS (Entidad Contable Multi-empresa)
CREATE TABLE IF NOT EXISTS public.empresas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ruc_nit VARCHAR(20) UNIQUE NOT NULL,
    razon_social VARCHAR(160) NOT NULL,
    nombre_comercial VARCHAR(160),
    direccion TEXT,
    telefono VARCHAR(30),
    email VARCHAR(120),
    moneda_base VARCHAR(10) DEFAULT 'USD' NOT NULL,
    creado_por UUID REFERENCES public.perfiles(id) ON DELETE SET NULL,
    activo BOOLEAN DEFAULT true NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_empresas_ruc ON public.empresas(ruc_nit);
CREATE INDEX IF NOT EXISTS idx_empresas_activo ON public.empresas(activo);

-- TABLA: PLAN_CUENTAS (Catálogo Contable Jerárquico)
CREATE TABLE IF NOT EXISTS public.plan_cuentas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
    codigo VARCHAR(40) NOT NULL,
    nombre VARCHAR(160) NOT NULL,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('Activo', 'Pasivo', 'Patrimonio', 'Ingresos', 'Gastos')),
    nivel INTEGER NOT NULL CHECK (nivel >= 1),
    permite_movimiento BOOLEAN DEFAULT false NOT NULL,
    cuenta_padre_id UUID REFERENCES public.plan_cuentas(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT uq_empresa_codigo UNIQUE (empresa_id, codigo)
);

CREATE INDEX IF NOT EXISTS idx_plan_cuentas_empresa ON public.plan_cuentas(empresa_id);
CREATE INDEX IF NOT EXISTS idx_plan_cuentas_codigo ON public.plan_cuentas(codigo);
CREATE INDEX IF NOT EXISTS idx_plan_cuentas_padre ON public.plan_cuentas(cuenta_padre_id);


-- ==============================================================================
-- 2. FUNCIONES & TRIGGERS
-- ==============================================================================

-- Actualizar campo updated_at
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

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

-- Obtener rol del usuario actual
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

-- Verificar si es Administrador
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN (public.get_current_user_role() = 'Administrador');
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Sincronizar usuario de auth.users a public.perfiles automáticamente
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_rol_id UUID;
    v_total_users INTEGER;
    v_full_name VARCHAR;
BEGIN
    v_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));

    SELECT COUNT(*) INTO v_total_users FROM public.perfiles;

    IF v_total_users = 0 THEN
        -- El primer usuario registrado es Administrador del sistema
        SELECT id INTO v_rol_id FROM public.roles WHERE nombre = 'Administrador' LIMIT 1;
    ELSE
        -- Nunca confiar en un rol enviado al registrarse: todo usuario nuevo es 'Auxiliar'
        SELECT id INTO v_rol_id FROM public.roles WHERE nombre = 'Auxiliar' LIMIT 1;
    END IF;

    IF v_rol_id IS NULL THEN
        SELECT id INTO v_rol_id FROM public.roles ORDER BY created_at ASC LIMIT 1;
    END IF;

    INSERT INTO public.perfiles (id, full_name, email, rol_id, activo)
    VALUES (NEW.id, v_full_name, NEW.email, v_rol_id, true)
    ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        email = EXCLUDED.email;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();


-- ==============================================================================
-- 3. ROW LEVEL SECURITY (RLS)
-- ==============================================================================
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perfiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_cuentas ENABLE ROW LEVEL SECURITY;

-- Políticas: ROLES
DROP POLICY IF EXISTS "Roles visibles para usuarios autenticados" ON public.roles;
CREATE POLICY "Roles visibles para usuarios autenticados"
    ON public.roles FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Solo administradores gestionan roles" ON public.roles;
CREATE POLICY "Solo administradores gestionan roles"
    ON public.roles FOR ALL
    TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- Políticas: PERFILES
DROP POLICY IF EXISTS "Usuarios ven su propio perfil o admin ve todos" ON public.perfiles;
CREATE POLICY "Usuarios ven su propio perfil o admin ve todos"
    ON public.perfiles FOR SELECT
    TO authenticated
    USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Usuarios editan su perfil o admin edita cualquiera" ON public.perfiles;
CREATE POLICY "Usuarios editan su perfil o admin edita cualquiera"
    ON public.perfiles FOR UPDATE
    TO authenticated
    USING (id = auth.uid() OR public.is_admin())
    WITH CHECK (id = auth.uid() OR public.is_admin());

-- Políticas: MENUS
DROP POLICY IF EXISTS "Menus visibles segun rol o para admin" ON public.menus;
CREATE POLICY "Menus visibles segun rol o para admin"
    ON public.menus FOR SELECT
    TO authenticated
    USING (
        public.is_admin() OR
        EXISTS (
            SELECT 1 FROM public.menu_roles mr
            JOIN public.perfiles p ON p.rol_id = mr.rol_id
            WHERE mr.menu_id = public.menus.id
              AND p.id = auth.uid()
              AND public.menus.activo = true
        )
    );

DROP POLICY IF EXISTS "Solo admin gestiona menus" ON public.menus;
CREATE POLICY "Solo admin gestiona menus"
    ON public.menus FOR ALL
    TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- Políticas: MENU_ROLES
DROP POLICY IF EXISTS "Menu roles visible para autenticados" ON public.menu_roles;
CREATE POLICY "Menu roles visible para autenticados"
    ON public.menu_roles FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Solo admin gestiona menu_roles" ON public.menu_roles;
CREATE POLICY "Solo admin gestiona menu_roles"
    ON public.menu_roles FOR ALL
    TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- Políticas: EMPRESAS
DROP POLICY IF EXISTS "Empresas visibles para usuarios autenticados" ON public.empresas;
CREATE POLICY "Empresas visibles para usuarios autenticados"
    ON public.empresas FOR SELECT
    TO authenticated
    USING (activo = true OR public.is_admin());

DROP POLICY IF EXISTS "Admin y Contadores insertan empresas" ON public.empresas;
CREATE POLICY "Admin y Contadores insertan empresas"
    ON public.empresas FOR INSERT
    TO authenticated
    WITH CHECK (
        public.get_current_user_role() IN ('Administrador', 'Contador')
    );

DROP POLICY IF EXISTS "Admin y Contadores actualizan empresas" ON public.empresas;
CREATE POLICY "Admin y Contadores actualizan empresas"
    ON public.empresas FOR UPDATE
    TO authenticated
    USING (
        public.get_current_user_role() IN ('Administrador', 'Contador')
    )
    WITH CHECK (
        public.get_current_user_role() IN ('Administrador', 'Contador')
    );

DROP POLICY IF EXISTS "Solo administradores eliminan empresas" ON public.empresas;
CREATE POLICY "Solo administradores eliminan empresas"
    ON public.empresas FOR DELETE
    TO authenticated
    USING (public.is_admin());

-- Políticas: PLAN_CUENTAS
DROP POLICY IF EXISTS "Plan de cuentas visible para usuarios autenticados" ON public.plan_cuentas;
CREATE POLICY "Plan de cuentas visible para usuarios autenticados"
    ON public.plan_cuentas FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Admin y Contadores gestionan plan de cuentas" ON public.plan_cuentas;
CREATE POLICY "Admin y Contadores gestionan plan de cuentas"
    ON public.plan_cuentas FOR INSERT
    TO authenticated
    WITH CHECK (
        public.get_current_user_role() IN ('Administrador', 'Contador')
    );

CREATE POLICY "Admin y Contadores modifican plan de cuentas"
    ON public.plan_cuentas FOR UPDATE
    TO authenticated
    USING (
        public.get_current_user_role() IN ('Administrador', 'Contador')
    )
    WITH CHECK (
        public.get_current_user_role() IN ('Administrador', 'Contador')
    );

CREATE POLICY "Admin y Contadores eliminan cuentas"
    ON public.plan_cuentas FOR DELETE
    TO authenticated
    USING (
        public.get_current_user_role() IN ('Administrador', 'Contador')
    );


-- ==============================================================================
-- 4. DATOS SEMILLA (ROLES, MENÚS Y PERMISOS BASE)
-- ==============================================================================
INSERT INTO public.roles (nombre, descripcion)
VALUES
    ('Administrador', 'Control total del sistema contable, configuración de menús, usuarios y roles.'),
    ('Contador', 'Gestión de empresas, catálogo de cuentas contables, parametrización y reportes.'),
    ('Auxiliar', 'Consulta de cuentas, registros asistenciales y operaciones básicas.')
ON CONFLICT (nombre) DO UPDATE
SET descripcion = EXCLUDED.descripcion;

INSERT INTO public.menus (titulo, ruta, icono, orden, activo)
VALUES
    ('Dashboard', '/dashboard', 'layout-dashboard', 1, true),
    ('Empresas', '/empresas', 'building-2', 2, true),
    ('Plan de Cuentas', '/plan-cuentas', 'book-open', 3, true),
    ('Gestión de Menú', '/configuracion/menus', 'menu', 4, true),
    ('Roles y Usuarios', '/configuracion/roles', 'shield-check', 5, true)
ON CONFLICT DO NOTHING;

DO $$
DECLARE
    v_admin_id UUID;
    v_contador_id UUID;
    v_auxiliar_id UUID;

    v_menu_dash UUID;
    v_menu_emp UUID;
    v_menu_puc UUID;
    v_menu_men UUID;
    v_menu_rol UUID;
BEGIN
    SELECT id INTO v_admin_id FROM public.roles WHERE nombre = 'Administrador';
    SELECT id INTO v_contador_id FROM public.roles WHERE nombre = 'Contador';
    SELECT id INTO v_auxiliar_id FROM public.roles WHERE nombre = 'Auxiliar';

    SELECT id INTO v_menu_dash FROM public.menus WHERE ruta = '/dashboard';
    SELECT id INTO v_menu_emp  FROM public.menus WHERE ruta = '/empresas';
    SELECT id INTO v_menu_puc  FROM public.menus WHERE ruta = '/plan-cuentas';
    SELECT id INTO v_menu_men  FROM public.menus WHERE ruta = '/configuracion/menus';
    SELECT id INTO v_menu_rol  FROM public.menus WHERE ruta = '/configuracion/roles';

    -- Permisos Administrador
    INSERT INTO public.menu_roles (menu_id, rol_id) VALUES
        (v_menu_dash, v_admin_id),
        (v_menu_emp,  v_admin_id),
        (v_menu_puc,  v_admin_id),
        (v_menu_men,  v_admin_id),
        (v_menu_rol,  v_admin_id)
    ON CONFLICT (menu_id, rol_id) DO NOTHING;

    -- Permisos Contador
    INSERT INTO public.menu_roles (menu_id, rol_id) VALUES
        (v_menu_dash, v_contador_id),
        (v_menu_emp,  v_contador_id),
        (v_menu_puc,  v_contador_id)
    ON CONFLICT (menu_id, rol_id) DO NOTHING;

    -- Permisos Auxiliar
    INSERT INTO public.menu_roles (menu_id, rol_id) VALUES
        (v_menu_dash, v_auxiliar_id),
        (v_menu_puc,  v_auxiliar_id)
    ON CONFLICT (menu_id, rol_id) DO NOTHING;
END $$;

-- SEGURIDAD (igual a migrations/07_seguridad.sql)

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

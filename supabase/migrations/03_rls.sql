-- ==============================================================================
-- 03_RLS.SQL: Políticas de Seguridad a Nivel de Fila (Row Level Security)
-- ==============================================================================

-- 1. HABILITAR RLS EN TODAS LAS TABLAS
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perfiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_cuentas ENABLE ROW LEVEL SECURITY;

-- 2. POLÍTICAS PARA: ROLES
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

-- 3. POLÍTICAS PARA: PERFILES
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

-- 4. POLÍTICAS PARA: MENUS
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

-- 5. POLÍTICAS PARA: MENU_ROLES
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

-- 6. POLÍTICAS PARA: EMPRESAS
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

-- 7. POLÍTICAS PARA: PLAN_CUENTAS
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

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
    ('Contador', 'Empresas, plan de cuentas, asientos de apertura, operación y ajuste, kárdex, reportes y cierre del ejercicio.'),
    ('Auxiliar', 'Registra asientos de operación y movimientos de kárdex; consulta plan de cuentas y reportes.')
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
-- Migration 05: Inventario y Contabilidad
-- Agrega columnas de naturaleza contable y crea tablas para productos, kardex y asientos.

-- 1. Actualización de plan_cuentas
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'plan_cuentas' AND column_name = 'naturaleza'
    ) THEN
        ALTER TABLE plan_cuentas 
        ADD COLUMN naturaleza VARCHAR(10) CHECK (naturaleza IN ('deudora', 'acreedora')) DEFAULT 'deudora';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'plan_cuentas' AND column_name = 'estado_financiero'
    ) THEN
        ALTER TABLE plan_cuentas 
        ADD COLUMN estado_financiero VARCHAR(30) CHECK (estado_financiero IN ('situacion_financiera', 'resultados')) DEFAULT 'situacion_financiera';
    END IF;

    -- Grupo del estado financiero (Activo corriente, Gastos de administración, ...): ordena los reportes
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'plan_cuentas' AND column_name = 'grupo'
    ) THEN
        ALTER TABLE plan_cuentas ADD COLUMN grupo VARCHAR(60);
    END IF;
END $$;

-- Tipos del ciclo Carchi: Costos (5.4 costo de ventas) y Cierre (6.1 resumen de pérdidas y ganancias)
ALTER TABLE plan_cuentas DROP CONSTRAINT IF EXISTS plan_cuentas_tipo_check;
ALTER TABLE plan_cuentas ADD CONSTRAINT plan_cuentas_tipo_check
    CHECK (tipo IN ('Activo', 'Pasivo', 'Patrimonio', 'Ingresos', 'Gastos', 'Costos', 'Cierre'));

-- 2. Tabla productos
CREATE TABLE IF NOT EXISTS productos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    codigo VARCHAR(50) NOT NULL,
    nombre VARCHAR(255) NOT NULL,
    cuenta_inventario_id UUID REFERENCES plan_cuentas(id),
    cuenta_costo_id UUID REFERENCES plan_cuentas(id),
    cuenta_ingreso_id UUID REFERENCES plan_cuentas(id),
    created_at TIMESTAMPTZ DEFAULT now(),
    CONSTRAINT uq_productos_empresa_codigo UNIQUE(empresa_id, codigo)
);

-- 3. Tabla asientos_cabecera
CREATE TABLE IF NOT EXISTS asientos_cabecera (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    numero_asiento INT NOT NULL,
    fecha DATE NOT NULL,
    periodo VARCHAR(10) NOT NULL,
    tipo VARCHAR(30) NOT NULL CHECK (tipo IN ('apertura', 'operacion', 'ajuste', 'cierre')),
    concepto_general TEXT NOT NULL,
    estado VARCHAR(20) DEFAULT 'registrado',
    creado_por UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ DEFAULT now(),
    CONSTRAINT uq_asientos_empresa_periodo_num UNIQUE(empresa_id, periodo, numero_asiento)
);

-- 4. Tabla asientos_detalle
CREATE TABLE IF NOT EXISTS asientos_detalle (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asiento_cabecera_id UUID NOT NULL REFERENCES asientos_cabecera(id) ON DELETE CASCADE,
    cuenta_id UUID NOT NULL REFERENCES plan_cuentas(id),
    debe NUMERIC(14, 2) DEFAULT 0 NOT NULL CHECK (debe >= 0),
    haber NUMERIC(14, 2) DEFAULT 0 NOT NULL CHECK (haber >= 0),
    orden INT DEFAULT 1 NOT NULL
);

-- 5. Tabla kardex_movimientos
CREATE TABLE IF NOT EXISTS kardex_movimientos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    producto_id UUID NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    fecha DATE NOT NULL,
    periodo VARCHAR(10) NOT NULL,
    tipo_operacion VARCHAR(25) NOT NULL CHECK (tipo_operacion IN ('saldo_inicial', 'entrada', 'salida', 'devolucion_compra')),
    numero_comprobante VARCHAR(50),
    cantidad NUMERIC(12, 2) NOT NULL,
    costo_unitario NUMERIC(14, 4) NOT NULL,
    costo_total NUMERIC(14, 2) NOT NULL,
    saldo_cantidad NUMERIC(12, 2) NOT NULL,
    saldo_costo_unitario NUMERIC(14, 4) NOT NULL,
    saldo_costo_total NUMERIC(14, 2) NOT NULL,
    asiento_id UUID REFERENCES asientos_cabecera(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Indices para rendimiento
CREATE INDEX IF NOT EXISTS idx_asientos_empresa_periodo ON asientos_cabecera(empresa_id, periodo);
CREATE INDEX IF NOT EXISTS idx_asientos_detalle_cabecera ON asientos_detalle(asiento_cabecera_id);
CREATE INDEX IF NOT EXISTS idx_asientos_detalle_cuenta ON asientos_detalle(cuenta_id);
CREATE INDEX IF NOT EXISTS idx_kardex_producto_fecha ON kardex_movimientos(producto_id, fecha, created_at);

-- RLS
ALTER TABLE productos ENABLE ROW LEVEL SECURITY;
ALTER TABLE asientos_cabecera ENABLE ROW LEVEL SECURITY;
ALTER TABLE asientos_detalle ENABLE ROW LEVEL SECURITY;
ALTER TABLE kardex_movimientos ENABLE ROW LEVEL SECURITY;

-- Roles: todos con rol activo leen; Administrador y Contador escriben directo.
-- El Auxiliar registra asientos de operación solo vía fn_registrar_asiento (valida su rol) y movimientos de kárdex.
DROP POLICY IF EXISTS "Acceso total a productos para autenticados" ON productos;
DROP POLICY IF EXISTS "Leer productos" ON productos;
CREATE POLICY "Leer productos" ON productos FOR SELECT TO authenticated USING (public.get_current_user_role() IS NOT NULL);
DROP POLICY IF EXISTS "Admin y Contador gestionan productos" ON productos;
CREATE POLICY "Admin y Contador gestionan productos" ON productos FOR ALL TO authenticated
    USING (public.get_current_user_role() IN ('Administrador', 'Contador'))
    WITH CHECK (public.get_current_user_role() IN ('Administrador', 'Contador'));
DROP POLICY IF EXISTS "Acceso total a asientos_cabecera para autenticados" ON asientos_cabecera;
DROP POLICY IF EXISTS "Leer asientos_cabecera" ON asientos_cabecera;
CREATE POLICY "Leer asientos_cabecera" ON asientos_cabecera FOR SELECT TO authenticated USING (public.get_current_user_role() IS NOT NULL);
DROP POLICY IF EXISTS "Admin y Contador gestionan asientos_cabecera" ON asientos_cabecera;
CREATE POLICY "Admin y Contador gestionan asientos_cabecera" ON asientos_cabecera FOR ALL TO authenticated
    USING (public.get_current_user_role() IN ('Administrador', 'Contador'))
    WITH CHECK (public.get_current_user_role() IN ('Administrador', 'Contador'));
DROP POLICY IF EXISTS "Acceso total a asientos_detalle para autenticados" ON asientos_detalle;
DROP POLICY IF EXISTS "Leer asientos_detalle" ON asientos_detalle;
CREATE POLICY "Leer asientos_detalle" ON asientos_detalle FOR SELECT TO authenticated USING (public.get_current_user_role() IS NOT NULL);
DROP POLICY IF EXISTS "Admin y Contador gestionan asientos_detalle" ON asientos_detalle;
CREATE POLICY "Admin y Contador gestionan asientos_detalle" ON asientos_detalle FOR ALL TO authenticated
    USING (public.get_current_user_role() IN ('Administrador', 'Contador'))
    WITH CHECK (public.get_current_user_role() IN ('Administrador', 'Contador'));
DROP POLICY IF EXISTS "Acceso total a kardex_movimientos para autenticados" ON kardex_movimientos;
DROP POLICY IF EXISTS "Leer kardex_movimientos" ON kardex_movimientos;
CREATE POLICY "Leer kardex_movimientos" ON kardex_movimientos FOR SELECT TO authenticated USING (public.get_current_user_role() IS NOT NULL);
DROP POLICY IF EXISTS "Admin y Contador gestionan kardex_movimientos" ON kardex_movimientos;
CREATE POLICY "Admin y Contador gestionan kardex_movimientos" ON kardex_movimientos FOR ALL TO authenticated
    USING (public.get_current_user_role() IN ('Administrador', 'Contador'))
    WITH CHECK (public.get_current_user_role() IN ('Administrador', 'Contador'));
DROP POLICY IF EXISTS "Auxiliar registra kardex" ON kardex_movimientos;
CREATE POLICY "Auxiliar registra kardex" ON kardex_movimientos FOR INSERT TO authenticated
    WITH CHECK (public.get_current_user_role() = 'Auxiliar');
-- Migration 06: Stored Procedures para Partida Doble y Kárdex Atómico

-- 1. Función atómica para registrar asientos contables
CREATE OR REPLACE FUNCTION fn_registrar_asiento(
    p_cabecera JSONB,
    p_detalles JSONB
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_empresa_id UUID;
    v_fecha DATE;
    v_periodo VARCHAR(10);
    v_tipo VARCHAR(30);
    v_concepto TEXT;
    v_creado_por UUID;
    v_nuevo_numero INT;
    v_asiento_id UUID;
    v_suma_debe NUMERIC(14, 2) := 0;
    v_suma_haber NUMERIC(14, 2) := 0;
    v_detalle JSONB;
    v_cuenta_id UUID;
    v_debe NUMERIC(14, 2);
    v_haber NUMERIC(14, 2);
    v_orden INT := 1;
    v_es_movimiento BOOLEAN;
    v_result JSONB;
BEGIN
    v_empresa_id := (p_cabecera->>'empresa_id')::UUID;
    v_fecha := (p_cabecera->>'fecha')::DATE;
    v_periodo := p_cabecera->>'periodo';
    v_tipo := p_cabecera->>'tipo';
    v_concepto := p_cabecera->>'concepto_general';
    v_creado_por := (p_cabecera->>'creado_por')::UUID;

    -- Roles: Auxiliar solo registra operaciones; apertura, ajustes y cierre son del Contador o Administrador
    IF public.get_current_user_role() IS NULL THEN
        RAISE EXCEPTION 'Usuario sin rol activo: no puede registrar asientos.';
    END IF;
    IF v_tipo <> 'operacion' AND public.get_current_user_role() NOT IN ('Administrador', 'Contador') THEN
        RAISE EXCEPTION 'Solo el Contador o el Administrador pueden registrar asientos de %.', v_tipo;
    END IF;

    IF jsonb_array_length(p_detalles) < 2 THEN
        RAISE EXCEPTION 'Un asiento contable debe tener al menos 2 registros (partida doble).';
    END IF;

    -- Validar sumas y cuentas de movimiento
    FOR v_detalle IN SELECT * FROM jsonb_array_elements(p_detalles)
    LOOP
        v_debe := COALESCE((v_detalle->>'debe')::NUMERIC, 0);
        v_haber := COALESCE((v_detalle->>'haber')::NUMERIC, 0);
        v_cuenta_id := (v_detalle->>'cuenta_id')::UUID;

        SELECT permite_movimiento INTO v_es_movimiento FROM plan_cuentas WHERE id = v_cuenta_id AND empresa_id = v_empresa_id;
        IF v_es_movimiento IS NOT TRUE THEN
            RAISE EXCEPTION 'La cuenta con ID % no es de movimiento o no pertenece a la empresa.', v_cuenta_id;
        END IF;

        v_suma_debe := v_suma_debe + v_debe;
        v_suma_haber := v_suma_haber + v_haber;
    END LOOP;

    IF ABS(v_suma_debe - v_suma_haber) > 0.001 THEN
        RAISE EXCEPTION 'Asiento descuadrado: Debe ($%) != Haber ($%). Diferencia: $%.',
            v_suma_debe, v_suma_haber, ABS(v_suma_debe - v_suma_haber);
    END IF;

    -- Obtener siguiente número de asiento
    SELECT COALESCE(MAX(numero_asiento), 0) + 1 INTO v_nuevo_numero
    FROM asientos_cabecera
    WHERE empresa_id = v_empresa_id AND periodo = v_periodo;

    -- Insertar cabecera
    INSERT INTO asientos_cabecera (
        empresa_id, numero_asiento, fecha, periodo, tipo, concepto_general, creado_por
    ) VALUES (
        v_empresa_id, v_nuevo_numero, v_fecha, v_periodo, v_tipo, v_concepto, v_creado_por
    ) RETURNING id INTO v_asiento_id;

    -- Insertar detalles
    FOR v_detalle IN SELECT * FROM jsonb_array_elements(p_detalles)
    LOOP
        v_cuenta_id := (v_detalle->>'cuenta_id')::UUID;
        v_debe := COALESCE((v_detalle->>'debe')::NUMERIC, 0);
        v_haber := COALESCE((v_detalle->>'haber')::NUMERIC, 0);

        INSERT INTO asientos_detalle (
            asiento_cabecera_id, cuenta_id, debe, haber, orden
        ) VALUES (
            v_asiento_id, v_cuenta_id, v_debe, v_haber, v_orden
        );
        v_orden := v_orden + 1;
    END LOOP;

    SELECT jsonb_build_object(
        'id', v_asiento_id,
        'empresa_id', v_empresa_id,
        'numero_asiento', v_nuevo_numero,
        'fecha', v_fecha,
        'periodo', v_periodo,
        'tipo', v_tipo,
        'concepto_general', v_concepto,
        'total_debe', v_suma_debe,
        'total_haber', v_suma_haber
    ) INTO v_result;

    RETURN v_result;
END;
$$;

-- 1b. Cierre del ejercicio: varios asientos (ingresos, costos y gastos, traslado de la utilidad) en una sola transacción
CREATE OR REPLACE FUNCTION fn_registrar_cierre(
    p_asientos JSONB  -- arreglo de { "cabecera": {...}, "detalles": [...] }
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_cab JSONB := p_asientos->0->'cabecera';
    v_item JSONB;
    v_res JSONB := '[]'::JSONB;
BEGIN
    -- Serializa cierres simultáneos de la misma empresa y periodo
    PERFORM pg_advisory_xact_lock(hashtext((v_cab->>'empresa_id') || ':' || (v_cab->>'periodo')));
    IF EXISTS (
        SELECT 1 FROM asientos_cabecera
        WHERE empresa_id = (v_cab->>'empresa_id')::UUID AND periodo = v_cab->>'periodo' AND tipo = 'cierre'
    ) THEN
        RAISE EXCEPTION 'Ya existe un asiento de cierre para el periodo %.', v_cab->>'periodo';
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_asientos)
    LOOP
        v_res := v_res || jsonb_build_array(fn_registrar_asiento(v_item->'cabecera', v_item->'detalles'));
    END LOOP;
    RETURN v_res;
END;
$$;

-- 2. Función atómica para registrar Kárdex y su Asiento contable opcional
CREATE OR REPLACE FUNCTION fn_registrar_kardex_con_asiento(
    p_movimiento JSONB,
    p_asiento_cabecera JSONB DEFAULT NULL,
    p_asiento_detalles JSONB DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_empresa_id UUID;
    v_producto_id UUID;
    v_fecha DATE;
    v_periodo VARCHAR(10);
    v_tipo_operacion VARCHAR(25);
    v_numero_comprobante VARCHAR(50);
    v_cantidad NUMERIC(12, 2);
    v_costo_unitario NUMERIC(14, 4);
    v_costo_total NUMERIC(14, 2);
    
    v_ult_cant NUMERIC(12, 2) := 0;
    v_ult_costo_unit NUMERIC(14, 4) := 0;
    v_ult_costo_total NUMERIC(14, 2) := 0;

    v_saldo_cant NUMERIC(12, 2);
    v_saldo_costo_unit NUMERIC(14, 4);
    v_saldo_costo_total NUMERIC(14, 2);

    v_asiento_res JSONB := NULL;
    v_asiento_id UUID := NULL;
    v_movimiento_id UUID;
    v_result JSONB;
BEGIN
    v_empresa_id := (p_movimiento->>'empresa_id')::UUID;
    v_producto_id := (p_movimiento->>'producto_id')::UUID;
    v_fecha := (p_movimiento->>'fecha')::DATE;
    v_periodo := p_movimiento->>'periodo';
    v_tipo_operacion := p_movimiento->>'tipo_operacion';
    v_numero_comprobante := p_movimiento->>'numero_comprobante';
    v_cantidad := (p_movimiento->>'cantidad')::NUMERIC;
    v_costo_unitario := COALESCE((p_movimiento->>'costo_unitario')::NUMERIC, 0);
    v_costo_total := COALESCE((p_movimiento->>'costo_total')::NUMERIC, 0);

    -- Bloquear y consultar último saldo del producto
    SELECT saldo_cantidad, saldo_costo_unitario, saldo_costo_total
    INTO v_ult_cant, v_ult_costo_unit, v_ult_costo_total
    FROM kardex_movimientos
    WHERE producto_id = v_producto_id
    ORDER BY fecha DESC, created_at DESC
    LIMIT 1
    FOR UPDATE;

    v_ult_cant := COALESCE(v_ult_cant, 0);
    v_ult_costo_unit := COALESCE(v_ult_costo_unit, 0);
    v_ult_costo_total := COALESCE(v_ult_costo_total, 0);

    -- Lógica de Promedio Ponderado
    IF v_tipo_operacion IN ('saldo_inicial', 'entrada') THEN
        IF v_costo_total <= 0 AND v_costo_unitario > 0 THEN
            v_costo_total := ROUND(v_cantidad * v_costo_unitario, 2);
        ELSIF v_costo_unitario <= 0 AND v_costo_total > 0 THEN
            v_costo_unitario := ROUND(v_costo_total / v_cantidad, 2);
        END IF;

        v_saldo_cant := v_ult_cant + v_cantidad;
        v_saldo_costo_total := v_ult_costo_total + v_costo_total;
        v_saldo_costo_unit := ROUND(v_saldo_costo_total / v_saldo_cant, 2);

    ELSIF v_tipo_operacion = 'salida' THEN
        IF v_cantidad > v_ult_cant THEN
            RAISE EXCEPTION 'Stock insuficiente para la salida. Solicitado: %, Disponible: %', v_cantidad, v_ult_cant;
        END IF;

        v_costo_unitario := v_ult_costo_unit;
        v_costo_total := ROUND(v_cantidad * v_costo_unitario, 2);
        v_saldo_cant := v_ult_cant - v_cantidad;
        v_saldo_costo_total := v_ult_costo_total - v_costo_total;
        v_saldo_costo_unit := CASE WHEN v_saldo_cant > 0 THEN ROUND(v_saldo_costo_total / v_saldo_cant, 2) ELSE 0 END;

    ELSIF v_tipo_operacion = 'devolucion_compra' THEN
        IF v_cantidad > v_ult_cant THEN
            RAISE EXCEPTION 'No se puede devolver más unidades que el saldo en existencia.';
        END IF;

        v_costo_total := ROUND(v_cantidad * v_costo_unitario, 2);
        v_saldo_cant := v_ult_cant - v_cantidad;
        v_saldo_costo_total := v_ult_costo_total - v_costo_total;
        v_saldo_costo_unit := CASE WHEN v_saldo_cant > 0 THEN ROUND(v_saldo_costo_total / v_saldo_cant, 2) ELSE 0 END;
    ELSE
        RAISE EXCEPTION 'Tipo de operación no válida: %', v_tipo_operacion;
    END IF;

    -- Si se envía asiento contable asociado, generarlo atómicamente
    IF p_asiento_cabecera IS NOT NULL AND p_asiento_detalles IS NOT NULL THEN
        v_asiento_res := fn_registrar_asiento(p_asiento_cabecera, p_asiento_detalles);
        v_asiento_id := (v_asiento_res->>'id')::UUID;
    END IF;

    -- Insertar movimiento
    INSERT INTO kardex_movimientos (
        empresa_id, producto_id, fecha, periodo, tipo_operacion, numero_comprobante,
        cantidad, costo_unitario, costo_total, saldo_cantidad, saldo_costo_unitario, saldo_costo_total,
        asiento_id
    ) VALUES (
        v_empresa_id, v_producto_id, v_fecha, v_periodo, v_tipo_operacion, v_numero_comprobante,
        v_cantidad, v_costo_unitario, v_costo_total, v_saldo_cant, v_saldo_costo_unit, v_saldo_costo_total,
        v_asiento_id
    ) RETURNING id INTO v_movimiento_id;

    SELECT jsonb_build_object(
        'id', v_movimiento_id,
        'producto_id', v_producto_id,
        'tipo_operacion', v_tipo_operacion,
        'cantidad', v_cantidad,
        'costo_unitario', v_costo_unitario,
        'costo_total', v_costo_total,
        'saldo_cantidad', v_saldo_cant,
        'saldo_costo_unitario', v_saldo_costo_unit,
        'saldo_costo_total', v_saldo_costo_total,
        'asiento_id', v_asiento_id
    ) INTO v_result;

    RETURN v_result;
END;
$$;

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

-- 2. Las funciones SECURITY DEFINER saltan RLS: nadie sin sesión debe poder llamarlas.
REVOKE EXECUTE ON FUNCTION public.fn_registrar_asiento(JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_registrar_asiento(JSONB, JSONB) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.fn_registrar_kardex_con_asiento(JSONB, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_registrar_kardex_con_asiento(JSONB, JSONB, JSONB) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.fn_registrar_cierre(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_registrar_cierre(JSONB) TO authenticated;

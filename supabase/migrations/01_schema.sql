-- ==============================================================================
-- 01_SCHEMA.SQL: Definición de Tablas, Índices y Restricciones
-- ==============================================================================

-- 1. EXTENSIONES
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. TABLA: ROLES
CREATE TABLE IF NOT EXISTS public.roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre VARCHAR(50) UNIQUE NOT NULL,
    descripcion TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. TABLA: PERFILES (Extensión de auth.users)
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

-- 4. TABLA: MENUS (Gestión Dinámica de Navegación)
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

-- 5. TABLA: MENU_ROLES (Asociación N:M entre Menús y Roles permitidos)
CREATE TABLE IF NOT EXISTS public.menu_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    menu_id UUID NOT NULL REFERENCES public.menus(id) ON DELETE CASCADE,
    rol_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT uq_menu_rol UNIQUE (menu_id, rol_id)
);

CREATE INDEX IF NOT EXISTS idx_menu_roles_menu_id ON public.menu_roles(menu_id);
CREATE INDEX IF NOT EXISTS idx_menu_roles_rol_id ON public.menu_roles(rol_id);

-- 6. TABLA: EMPRESAS (Entidad Contable Multi-empresa)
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

-- 7. TABLA: PLAN_CUENTAS (Catálogo Contable Jerárquico)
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

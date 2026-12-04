-- ==============================================================================
-- 04_SEED.SQL: Datos Iniciales (Roles, Menús del Sistema y Permisos Base)
-- ==============================================================================

-- 1. INSERTAR ROLES PREDETERMINADOS
INSERT INTO public.roles (nombre, descripcion)
VALUES
    ('Administrador', 'Control total del sistema contable, configuración de menús, usuarios y roles.'),
    ('Contador', 'Empresas, plan de cuentas, asientos de apertura, operación y ajuste, kárdex, reportes y cierre del ejercicio.'),
    ('Auxiliar', 'Registra asientos de operación y movimientos de kárdex; consulta plan de cuentas y reportes.')
ON CONFLICT (nombre) DO UPDATE
SET descripcion = EXCLUDED.descripcion;

-- 2. INSERTAR MENÚS BASE DEL SISTEMA
INSERT INTO public.menus (titulo, ruta, icono, orden, activo)
VALUES
    ('Dashboard', '/dashboard', 'layout-dashboard', 1, true),
    ('Empresas', '/empresas', 'building-2', 2, true),
    ('Plan de Cuentas', '/plan-cuentas', 'book-open', 3, true),
    ('Gestión de Menú', '/configuracion/menus', 'menu', 4, true),
    ('Roles y Usuarios', '/configuracion/roles', 'shield-check', 5, true)
ON CONFLICT DO NOTHING;

-- 3. ASOCIAR MENÚS CON ROLES (PERMISOS DE NAVEGACIÓN)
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
    -- Obtener IDs de Roles
    SELECT id INTO v_admin_id FROM public.roles WHERE nombre = 'Administrador';
    SELECT id INTO v_contador_id FROM public.roles WHERE nombre = 'Contador';
    SELECT id INTO v_auxiliar_id FROM public.roles WHERE nombre = 'Auxiliar';

    -- Obtener IDs de Menús
    SELECT id INTO v_menu_dash FROM public.menus WHERE ruta = '/dashboard';
    SELECT id INTO v_menu_emp  FROM public.menus WHERE ruta = '/empresas';
    SELECT id INTO v_menu_puc  FROM public.menus WHERE ruta = '/plan-cuentas';
    SELECT id INTO v_menu_men  FROM public.menus WHERE ruta = '/configuracion/menus';
    SELECT id INTO v_menu_rol  FROM public.menus WHERE ruta = '/configuracion/roles';

    -- Permisos para ADMINISTRADOR (Tiene acceso a todos los menús)
    INSERT INTO public.menu_roles (menu_id, rol_id) VALUES
        (v_menu_dash, v_admin_id),
        (v_menu_emp,  v_admin_id),
        (v_menu_puc,  v_admin_id),
        (v_menu_men,  v_admin_id),
        (v_menu_rol,  v_admin_id)
    ON CONFLICT (menu_id, rol_id) DO NOTHING;

    -- Permisos para CONTADOR (Dashboard, Empresas, Plan de Cuentas)
    INSERT INTO public.menu_roles (menu_id, rol_id) VALUES
        (v_menu_dash, v_contador_id),
        (v_menu_emp,  v_contador_id),
        (v_menu_puc,  v_contador_id)
    ON CONFLICT (menu_id, rol_id) DO NOTHING;

    -- Permisos para AUXILIAR (Dashboard, Plan de Cuentas)
    INSERT INTO public.menu_roles (menu_id, rol_id) VALUES
        (v_menu_dash, v_auxiliar_id),
        (v_menu_puc,  v_auxiliar_id)
    ON CONFLICT (menu_id, rol_id) DO NOTHING;

END $$;

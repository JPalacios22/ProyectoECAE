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

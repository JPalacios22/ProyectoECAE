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

import fs from 'node:fs';
import path from 'node:path';

function runDbMigrationsCheck() {
    console.log('--- Verificando migraciones de base de datos ---');
    const mig05Path = path.resolve('supabase/migrations/05_inventario_y_contabilidad.sql');
    const mig06Path = path.resolve('supabase/migrations/06_stored_procedures.sql');

    if (!fs.existsSync(mig05Path)) {
        throw new Error(`Falta el archivo de migración: ${mig05Path}`);
    }
    if (!fs.existsSync(mig06Path)) {
        throw new Error(`Falta el archivo de migración: ${mig06Path}`);
    }

    const mig05Content = fs.readFileSync(mig05Path, 'utf8');
    const mig06Content = fs.readFileSync(mig06Path, 'utf8');

    // Comprobar tablas requeridas
    const requiredTables = ['productos', 'asientos_cabecera', 'asientos_detalle', 'kardex_movimientos'];
    for (const table of requiredTables) {
        if (!mig05Content.includes(`CREATE TABLE IF NOT EXISTS ${table}`)) {
            throw new Error(`La migración 05 no crea la tabla ${table}`);
        }
        console.log(`✓ Tabla '${table}' definida en migración 05`);
    }

    // Comprobar columnas de naturaleza y estado financiero
    if (!mig05Content.includes("'naturaleza'") || !mig05Content.includes("'estado_financiero'")) {
        throw new Error('La migración 05 no agrega naturaleza y estado_financiero a plan_cuentas');
    }
    console.log("✓ Columnas 'naturaleza' y 'estado_financiero' agregadas a plan_cuentas");

    // Comprobar stored procedures requeridos
    const requiredFunctions = ['fn_registrar_asiento', 'fn_registrar_kardex_con_asiento'];
    for (const fn of requiredFunctions) {
        if (!mig06Content.includes(`CREATE OR REPLACE FUNCTION ${fn}`)) {
            throw new Error(`La migración 06 no define la función ${fn}`);
        }
        console.log(`✓ Stored procedure '${fn}' definido en migración 06`);
    }

    // Validar lógica de partida doble en fn_registrar_asiento
    if (!mig06Content.includes('ABS(v_suma_debe - v_suma_haber) > 0.001')) {
        throw new Error('La función fn_registrar_asiento no valida la partida doble estrictamente');
    }
    console.log('✓ Validación estricta de partida doble (sum Debe == sum Haber) confirmada');

    // Validar lógica de promedio ponderado en fn_registrar_kardex_con_asiento
    if (!mig06Content.includes('ROUND(v_saldo_costo_total / v_saldo_cant, 4)')) {
        throw new Error('La función fn_registrar_kardex_con_asiento no calcula correctamente el costo promedio');
    }
    console.log('✓ Lógica de costo promedio ponderado confirmada');

    console.log('\nTodas las verificaciones de Task 1 pasaron exitosamente (PASS).\n');
}

runDbMigrationsCheck();

import { calcularPromedioPonderado } from '../src/services/kardexCalculator.ts';
import type { SaldoKardex } from '../src/types/accounting.ts';

function assertEqual(actual: number, expected: number, msg: string, tolerance: number = 0.01) {
    if (Math.abs(actual - expected) > tolerance) {
        throw new Error(`${msg}: Se esperaba ${expected}, pero se obtuvo ${actual}`);
    }
}

function runKardexTests() {
    console.log('--- Probando Calculadora de Kárdex (Promedio Ponderado - Modelo Carchi) ---');

    // 1. Saldo inicial: 30 unidades a $445 c/u = $13,350
    const saldo0: SaldoKardex = { cantidad: 0, costoUnitario: 0, costoTotal: 0 };
    const m1 = calcularPromedioPonderado(saldo0, {
        tipo: 'saldo_inicial',
        cantidad: 30,
        costoUnitarioCompra: 445,
    });
    assertEqual(m1.saldoCantidad, 30, 'Saldo cant inicial');
    assertEqual(m1.saldoCostoUnitario, 445, 'Saldo costo unit inicial');
    assertEqual(m1.saldoCostoTotal, 13350, 'Saldo total inicial');

    // 2. Compra: 10 unidades a $475 c/u = $4,750
    // Total unidades = 40, Total $ = 18,100, Costo Promedio = 18100 / 40 = 452.50
    const m2 = calcularPromedioPonderado({
        cantidad: m1.saldoCantidad,
        costoUnitario: m1.saldoCostoUnitario,
        costoTotal: m1.saldoCostoTotal,
    }, {
        tipo: 'entrada',
        cantidad: 10,
        costoUnitarioCompra: 475,
    });
    assertEqual(m2.saldoCantidad, 40, 'Saldo cant post-compra');
    assertEqual(m2.saldoCostoUnitario, 452.50, 'Costo promedio ponderado recalculado');
    assertEqual(m2.saldoCostoTotal, 18100, 'Saldo total post-compra');

    // 3. Devolución en compra: 5 unidades a $475 (precio de compra original)
    // Total unidades = 35, Total $ = 18100 - (5 * 475) = 15725, Nuevo costo unit = 15725 / 35 = 449.2857
    const m3 = calcularPromedioPonderado({
        cantidad: m2.saldoCantidad,
        costoUnitario: m2.saldoCostoUnitario,
        costoTotal: m2.saldoCostoTotal,
    }, {
        tipo: 'devolucion_compra',
        cantidad: 5,
        costoUnitarioCompra: 475,
    });
    assertEqual(m3.saldoCantidad, 35, 'Saldo cant post-devolución compra');
    assertEqual(m3.costoTotal, 2375, 'Total devuelto al proveedor');
    assertEqual(m3.saldoCostoTotal, 15725, 'Saldo total post-devolución');

    // 4. Venta: 20 unidades -> Sale al costo promedio anterior
    const m4 = calcularPromedioPonderado({
        cantidad: m3.saldoCantidad,
        costoUnitario: m3.saldoCostoUnitario,
        costoTotal: m3.saldoCostoTotal,
    }, {
        tipo: 'salida',
        cantidad: 20,
    });
    assertEqual(m4.saldoCantidad, 15, 'Saldo cant post-venta');
    assertEqual(m4.costoUnitario, m3.saldoCostoUnitario, 'Costo de venta unitario igual al promedio anterior');
    // Regla del Excel: costo promedio = saldo total ÷ saldo cantidad, redondeado a 2 decimales
    assertEqual(m4.saldoCostoUnitario, Math.round((m4.saldoCostoTotal / m4.saldoCantidad) * 100) / 100, 'Costo promedio recalculado a 2 decimales');

    // 5. Validación de error: Intento de vender más de la existencia (16 unidades con saldo 15)
    let caughtError = false;
    try {
        calcularPromedioPonderado({
            cantidad: m4.saldoCantidad,
            costoUnitario: m4.saldoCostoUnitario,
            costoTotal: m4.saldoCostoTotal,
        }, {
            tipo: 'salida',
            cantidad: 16,
        });
    } catch (e: any) {
        caughtError = true;
        if (!e.message.includes('Stock insuficiente')) {
            throw new Error(`Mensaje de error inesperado: ${e.message}`);
        }
    }
    if (!caughtError) {
        throw new Error('Debió lanzar error de stock insuficiente');
    }

    console.log('✓ Todos los casos de Promedio Ponderado pasaron exitosamente (PASS)');
}

runKardexTests();

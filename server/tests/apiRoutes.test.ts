import { app } from '../src/index.ts';
import http from 'node:http';

async function runApiRoutesTests() {
    console.log('--- Probando Rutas de API REST (ContaSys Server) ---');
    const server = http.createServer(app);

    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', () => resolve());
    });

    const address = server.address();
    if (!address || typeof address === 'string') {
        server.close();
        throw new Error('No se pudo obtener la dirección del servidor');
    }

    const baseUrl = `http://127.0.0.1:${address.port}`;

    const validUuid1 = '11111111-1111-4111-8111-111111111111';
    const validUuid2 = '22222222-2222-4222-8222-222222222222';
    const validUuid3 = '33333333-3333-4333-8333-333333333333';

    try {
        // 1. Probar rechazo de asiento descuadrado en POST /api/contabilidad/asientos
        const resAsientoDescuadrado = await fetch(`${baseUrl}/api/contabilidad/asientos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                empresaId: validUuid1,
                fecha: '2026-12-01',
                periodo: '2026-12',
                tipo: 'operacion',
                conceptoGeneral: 'Asiento descuadrado de prueba',
                detalles: [
                    { cuentaId: validUuid2, debe: 100, haber: 0 },
                    { cuentaId: validUuid3, debe: 0, haber: 90 },
                ],
            }),
        });

        if (resAsientoDescuadrado.status !== 400) {
            throw new Error(`Se esperaba 400 para asiento descuadrado, pero se obtuvo ${resAsientoDescuadrado.status}`);
        }
        const jsonDescuadrado = await resAsientoDescuadrado.json();
        if (!jsonDescuadrado.message?.includes('descuadrado')) {
            throw new Error(`Mensaje de error inesperado: ${JSON.stringify(jsonDescuadrado)}`);
        }
        console.log('✓ POST /api/contabilidad/asientos rechazó asiento descuadrado con 400 Bad Request');

        // 2. Probar rechazo de movimiento de inventario con cantidad inválida
        const resKardexInvalido = await fetch(`${baseUrl}/api/inventario/movimientos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                empresaId: validUuid1,
                productoId: validUuid2,
                fecha: '2026-12-01',
                periodo: '2026-12',
                tipo: 'salida',
                cantidad: -5,
            }),
        });

        if (resKardexInvalido.status !== 400) {
            throw new Error(`Se esperaba 400 para cantidad negativa de kárdex, pero se obtuvo ${resKardexInvalido.status}`);
        }
        console.log('✓ POST /api/inventario/movimientos rechazó cantidad negativa con 400 Bad Request');

        // 3. Probar GET /api/reportes/balance-comprobacion con empresaId
        const resBalance = await fetch(`${baseUrl}/api/reportes/balance-comprobacion?empresaId=${validUuid1}&periodo=2026-12`);
        if (resBalance.status !== 200) {
            throw new Error(`Se esperaba 200 en balance de comprobación, se obtuvo ${resBalance.status}`);
        }
        const jsonBalance = await resBalance.json();
        if (typeof jsonBalance.totalDebe !== 'number') {
            throw new Error('Estructura de balance inválida');
        }
        console.log('✓ GET /api/reportes/balance-comprobacion respondió exitosamente');

        // 4. Probar POST /api/seed/carchi
        const resSeed = await fetch(`${baseUrl}/api/seed/carchi`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ empresaId: validUuid1 }),
        });
        if (resSeed.status !== 200) {
            throw new Error(`Se esperaba 200 en seed carchi, se obtuvo ${resSeed.status}`);
        }
        const jsonSeed = await resSeed.json();
        if (!jsonSeed.cuentasCount || !jsonSeed.productosCount) {
            throw new Error('Seed no retornó el conteo de cuentas y productos');
        }
        console.log(`✓ POST /api/seed/carchi pobló ${jsonSeed.cuentasCount} cuentas y ${jsonSeed.productosCount} productos`);

        console.log('\nTask 5 PASS.\n');
    } finally {
        server.close();
    }
}

runApiRoutesTests().catch((err) => {
    console.error('Error en apiRoutes.test.ts:', err);
    process.exit(1);
});

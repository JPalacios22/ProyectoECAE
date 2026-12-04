import { app } from '../src/index.ts';
import { clienteDelUsuario } from '../src/config/supabase.ts';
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

    const auth = { Authorization: 'Bearer token-de-prueba' };

    try {
        // 0. Sin token, el API rechaza con 401
        const resSinToken = await fetch(`${baseUrl}/api/productos?empresaId=${validUuid1}`);
        if (resSinToken.status !== 401) {
            throw new Error(`Se esperaba 401 sin token, pero se obtuvo ${resSinToken.status}`);
        }
        console.log('✓ Petición sin token rechazada con 401');

        // 1. Probar rechazo de asiento descuadrado en POST /api/contabilidad/asientos
        const resAsientoDescuadrado = await fetch(`${baseUrl}/api/contabilidad/asientos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...auth },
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
            headers: { 'Content-Type': 'application/json', ...auth },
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
        const resBalance = await fetch(`${baseUrl}/api/reportes/balance-comprobacion?empresaId=${validUuid1}&periodo=2026-12`, { headers: auth });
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
            headers: { 'Content-Type': 'application/json', ...auth },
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

        // 5. Kárdex: un movimiento con fecha anterior al último se rechaza
        const postKardex = (fecha: string) => fetch(`${baseUrl}/api/inventario/movimientos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...auth },
            body: JSON.stringify({ empresaId: validUuid1, productoId: validUuid3, fecha, periodo: '2026-12', tipo: 'entrada', cantidad: 10, costoUnitarioCompra: 5 }),
        });
        const resK1 = await postKardex('2026-12-10');
        if (resK1.status !== 201) throw new Error(`Se esperaba 201 en primera entrada de kárdex, se obtuvo ${resK1.status}`);
        const resK2 = await postKardex('2026-12-05');
        if (resK2.status !== 400) throw new Error(`Se esperaba 400 para kárdex con fecha anterior, se obtuvo ${resK2.status}`);
        console.log('✓ POST /api/inventario/movimientos rechazó fecha anterior al último movimiento');

        // 6. El diario no acepta asientos de cierre: se generan solo en /cierre-anual
        const resAsientoCierre = await fetch(`${baseUrl}/api/contabilidad/asientos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...auth },
            body: JSON.stringify({
                empresaId: validUuid1, fecha: '2026-12-31', periodo: '2026-12', tipo: 'cierre', conceptoGeneral: 'Cierre de prueba',
                detalles: [{ cuentaId: validUuid2, debe: 50, haber: 0 }, { cuentaId: validUuid3, debe: 0, haber: 50 }],
            }),
        });
        if (resAsientoCierre.status !== 400) throw new Error(`Se esperaba 400 para cierre manual en el diario, se obtuvo ${resAsientoCierre.status}`);
        console.log('✓ POST /api/contabilidad/asientos rechazó un asiento de cierre manual');

        // 7. Con un cierre ya registrado en el periodo, un segundo cierre responde 409
        await clienteDelUsuario('token-de-prueba').from('asientos_cabecera').insert({
            empresa_id: validUuid1, numero_asiento: 99, fecha: '2026-12-31', periodo: '2026-12', tipo: 'cierre', concepto_general: 'Cierre previo',
        });
        const resCierre = await fetch(`${baseUrl}/api/contabilidad/cierre-anual`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...auth },
            body: JSON.stringify({ empresaId: validUuid1, periodo: '2026-12', fecha: '2026-12-31', cuentaUtilidadId: validUuid2 }),
        });
        if (resCierre.status !== 409) throw new Error(`Se esperaba 409 para cierre repetido, se obtuvo ${resCierre.status}`);
        console.log('✓ POST /api/contabilidad/cierre-anual rechazó un segundo cierre con 409');

        console.log('\nTask 5 PASS.\n');
    } finally {
        server.close();
    }
}

runApiRoutesTests().catch((err) => {
    console.error('Error en apiRoutes.test.ts:', err);
    process.exit(1);
});

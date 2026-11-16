import { app } from '../src/index.ts';
import http from 'node:http';

async function runHealthTest() {
    console.log('--- Probando Endpoint de Salud (GET /api/health) ---');
    const server = http.createServer(app);

    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', () => resolve());
    });

    const address = server.address();
    if (!address || typeof address === 'string') {
        server.close();
        throw new Error('No se pudo obtener la dirección del servidor');
    }

    const url = `http://127.0.0.1:${address.port}/api/health`;
    console.log(`Conectando a: ${url}`);

    try {
        const response = await fetch(url);
        if (response.status !== 200) {
            throw new Error(`Código inesperado: ${response.status}, se esperaba 200`);
        }

        const data = await response.json();
        if (data.status !== 'ok' || data.service !== 'contasys-api') {
            throw new Error(`Cuerpo inesperado: ${JSON.stringify(data)}`);
        }

        console.log('✓ Endpoint /api/health respondió exitosamente con status: "ok"');
        console.log('\nTask 2 PASS.\n');
    } finally {
        server.close();
    }
}

runHealthTest().catch((err) => {
    console.error('Error en health test:', err);
    process.exit(1);
});

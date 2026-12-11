import { execSync } from 'node:child_process';

console.log('================================================================');
console.log('   SUITE DE VERIFICACIÓN END-TO-END: CICLO CONTABLE CARCHI      ');
console.log('   Arquitectura Cliente-Servidor Desacoplada (ContaSys ERP)    ');
console.log('================================================================\n');

const testSuites = [
    {
        name: 'Módulo 1: Esquemas de Validación Base (Zod & Reglas de Negocio)',
        command: 'node scripts/verify-modules.mjs',
    },
    {
        name: 'Módulo 2: Migraciones y Stored Procedures (Partida Doble & Kárdex)',
        command: 'node scripts/test-db-functions.mjs',
    },
    {
        name: 'Módulo 3: Kárdex de Mercaderías - Método Promedio Ponderado',
        command: 'node --experimental-strip-types server/tests/kardexCalculator.test.ts',
    },
    {
        name: 'Módulo 4: Principio Contable de Partida Doble (Debe == Haber)',
        command: 'node --experimental-strip-types server/tests/contabilidadValidator.test.ts',
    },
    {
        name: 'Módulo 5: Motor de Reportes (Mayor, Balance Ajustado, Resultados, Balance General y Cierre)',
        command: 'node --experimental-strip-types server/tests/reportesService.test.ts',
    },
    {
        name: 'Módulo 6: Ciclo completo del Excel Carchi (kárdex, diario, reportes y cierre)',
        command: 'node --experimental-strip-types server/tests/cicloCarchi.test.ts',
    },
    {
        name: 'Módulo 7: Rutas de API REST y Catálogo Carchi',
        command: 'env MOCK_DB=true node --experimental-strip-types server/tests/apiRoutes.test.ts',
    },
    {
        name: 'Módulo 8: IA - Asiento desde texto (Gemini simulado)',
        command: 'env MOCK_DB=true NODE_ENV=test node --experimental-strip-types server/tests/iaRoutes.test.ts',
    },
];

let allPassed = true;

for (let i = 0; i < testSuites.length; i++) {
    const suite = testSuites[i];
    console.log(`[Paso ${i + 1}/${testSuites.length}] Ejecutando: ${suite.name}...`);
    try {
        const output = execSync(suite.command, { encoding: 'utf8', stdio: 'pipe' });
        console.log(`  ✓ Éxito.`);
    } catch (error) {
        console.error(`  ❌ FALLÓ ${suite.name}:`);
        console.error(error.stdout || error.stderr || error.message);
        allPassed = false;
        break;
    }
}

if (!allPassed) {
    console.error('\n❌ La suite de verificación falló. Revisa los errores anteriores.\n');
    process.exit(1);
} else {
    console.log('\n================================================================');
    console.log('  ✓ TODAS LAS PRUEBAS DEL CICLO CONTABLE PASARON CON ÉXITO (PASS)');
    console.log('  ✓ 8/8 Hojas del modelo Carchi Cía. Ltda. implementadas y verificadas.');
    console.log('================================================================\n');
}

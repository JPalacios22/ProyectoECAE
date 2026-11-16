import { validarPartidaDoble } from '../src/services/contabilidadValidator.ts';
import type { AsientoDetalleInput } from '../src/types/accounting.ts';

function runContabilidadValidatorTests() {
    console.log('--- Probando Validador de Partida Doble (Principio Contable) ---');

    // 1. Asiento perfectamente cuadrado: Debe $100, Haber $100
    const detallesOk: AsientoDetalleInput[] = [
        { cuentaId: 'c1', debe: 100, haber: 0 },
        { cuentaId: 'c2', debe: 0, haber: 100 },
    ];
    const r1 = validarPartidaDoble(detallesOk);
    if (!r1.valido || r1.diferencia !== 0) {
        throw new Error(`Asiento cuadrado fue marcado como inválido: ${JSON.stringify(r1)}`);
    }

    // 2. Asiento descuadrado: Debe $100, Haber $99.90
    const detallesFail: AsientoDetalleInput[] = [
        { cuentaId: 'c1', debe: 100, haber: 0 },
        { cuentaId: 'c2', debe: 0, haber: 99.90 },
    ];
    const r2 = validarPartidaDoble(detallesFail);
    if (r2.valido) {
        throw new Error('Asiento descuadrado fue marcado como válido erróneamente');
    }
    if (Math.abs(r2.diferencia - 0.10) > 0.001) {
        throw new Error(`Diferencia esperada 0.10, obtenida: ${r2.diferencia}`);
    }

    // 3. Menos de 2 líneas
    const r3 = validarPartidaDoble([{ cuentaId: 'c1', debe: 100, haber: 0 }]);
    if (r3.valido || !r3.mensaje?.includes('al menos 2')) {
        throw new Error('Debió rechazar asiento con menos de 2 líneas');
    }

    // 4. Fraccionamiento flotante: 33.33 + 33.33 + 33.34 = 100.00
    const detallesFloat: AsientoDetalleInput[] = [
        { cuentaId: 'c1', debe: 33.33, haber: 0 },
        { cuentaId: 'c2', debe: 33.33, haber: 0 },
        { cuentaId: 'c3', debe: 33.34, haber: 0 },
        { cuentaId: 'c4', debe: 0, haber: 100.00 },
    ];
    const r4 = validarPartidaDoble(detallesFloat);
    if (!r4.valido) {
        throw new Error(`Asiento flotante cuadrante fue marcado inválido: dif=${r4.diferencia}`);
    }

    console.log('✓ Todos los casos de Partida Doble pasaron exitosamente (PASS)');
}

runContabilidadValidatorTests();

// Prueba de /api/ia/sugerir-asiento sin red: Gemini se simula interceptando fetch
process.env.GEMINI_API_KEY = 'clave-de-prueba';
import http from 'node:http';
import { app } from '../src/index.ts';
import { clienteDelUsuario } from '../src/config/supabase.ts';

const empresaId = '44444444-4444-4444-8444-444444444444';
const db: any = clienteDelUsuario('token');
await db.from('plan_cuentas').insert([
    { id: 'c-caja', empresa_id: empresaId, codigo: '1.1.1', nombre: 'Caja', naturaleza: 'deudora', permite_movimiento: true },
    { id: 'c-ventas', empresa_id: empresaId, codigo: '4.1.1', nombre: 'Ventas', naturaleza: 'acreedora', permite_movimiento: true },
]);

let respuestaGemini: { status: number; body: any } = { status: 200, body: {} };
const fetchReal = globalThis.fetch;
globalThis.fetch = (async (url: any, init?: any) => {
    if (String(url).includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify(respuestaGemini.body), { status: respuestaGemini.status });
    }
    return fetchReal(url, init);
}) as typeof fetch;

const geminiDice = (obj: unknown) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });

const server = http.createServer(app);
await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
const { port } = server.address() as any;
const pedir = (texto: string) => fetchReal(`http://127.0.0.1:${port}/api/ia/sugerir-asiento`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token' },
    body: JSON.stringify({ empresaId, texto }),
});

function assert(cond: unknown, msg: string) {
    if (!cond) throw new Error(msg);
    console.log('✓', msg);
}

try {
    // Cuentas válidas se mapean a ids; un código inventado se descarta y se avisa
    respuestaGemini = { status: 200, body: geminiDice({
        concepto: 'Venta de contado',
        lineas: [
            { codigo: '1.1.1', debe: 100, haber: 0 },
            { codigo: '4.1.1', debe: 0, haber: 100 },
            { codigo: '9.9.9', debe: 0, haber: 15 },
        ],
        nota: '',
    }) };
    let res = await pedir('Vendí mercadería al contado por $100');
    let json: any = await res.json();
    assert(res.status === 200, 'Responde 200 con una sugerencia válida');
    assert(json.data.lineas.length === 2 && json.data.lineas[0].cuentaId === 'c-caja', 'Mapea códigos a cuentas de la empresa');
    assert(json.data.nota.includes('9.9.9'), 'Avisa de las cuentas inexistentes que descartó');

    // JSON mal formado de la IA no rompe el servidor
    respuestaGemini = { status: 200, body: { candidates: [{ content: { parts: [{ text: 'no es json' }] } }] } };
    res = await pedir('Pagué la luz con $20');
    assert(res.status === 502, 'Respuesta ilegible de la IA da 502');

    // Límite del nivel gratuito
    respuestaGemini = { status: 429, body: { error: { message: 'quota' } } };
    res = await pedir('Pagué la luz con $20');
    json = await res.json();
    assert(res.status === 429 && json.message.includes('límite'), 'Límite gratuito de Gemini da 429 con mensaje claro');

    // Texto demasiado corto se rechaza antes de llamar a la IA
    res = await pedir('hola');
    assert(res.status === 400, 'Texto muy corto da 400');
} finally {
    server.close();
}

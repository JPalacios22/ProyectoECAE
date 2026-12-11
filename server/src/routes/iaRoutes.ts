import { Router } from 'express';
import { z } from 'zod';

export const iaRouter = Router();

const PeticionSchema = z.object({
    empresaId: z.string().uuid(),
    texto: z.string().trim().min(5, 'Describe la transacción con un poco más de detalle').max(600, 'Máximo 600 caracteres'),
});

// Lo que Gemini debe devolver (se vuelve a validar abajo: es una entrada externa)
const RespuestaSchema = z.object({
    concepto: z.string(),
    lineas: z.array(z.object({
        codigo: z.string(),
        debe: z.number().min(0),
        haber: z.number().min(0),
    })),
    nota: z.string(),
});

const esquemaGemini = {
    type: 'object',
    properties: {
        concepto: { type: 'string', description: 'Glosa corta del asiento' },
        lineas: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    codigo: { type: 'string', description: 'Código exacto de una cuenta de la lista' },
                    debe: { type: 'number' },
                    haber: { type: 'number' },
                },
                required: ['codigo', 'debe', 'haber'],
            },
        },
        nota: { type: 'string', description: 'Supuestos hechos o datos que faltan; vacío si no hay' },
    },
    required: ['concepto', 'lineas', 'nota'],
};

iaRouter.post('/sugerir-asiento', async (req, res, next) => {
    try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            res.status(503).json({ success: false, message: 'La IA no está configurada: falta GEMINI_API_KEY en el archivo .env del servidor.' });
            return;
        }

        const { empresaId, texto } = PeticionSchema.parse(req.body);

        const { data: cuentas, error } = await res.locals.db
            .from('plan_cuentas')
            .select('id, codigo, nombre, naturaleza')
            .eq('empresa_id', empresaId)
            .eq('permite_movimiento', true)
            .order('codigo');
        if (error) throw error;
        if (!cuentas?.length) {
            res.status(400).json({ success: false, message: 'La empresa no tiene cuentas de movimiento en su plan de cuentas.' });
            return;
        }

        const plan = cuentas.map((c: any) => `${c.codigo} | ${c.nombre} | ${c.naturaleza}`).join('\n');
        const instrucciones = `Eres un contador ecuatoriano. Convierte la transacción que describe el usuario en un asiento de partida doble.
Reglas:
- Usa SOLO códigos de esta lista de cuentas (código | nombre | naturaleza):
${plan}
- La suma del debe debe ser igual a la suma del haber. Cada línea va solo en debe o solo en haber (el otro lado en 0).
- IVA en Ecuador: 15%, salvo que el usuario indique otra tarifa o que el valor ya incluye IVA.
- Montos en dólares con 2 decimales.
- Si falta un dato (forma de pago, si incluye IVA), asume lo más común y explícalo en "nota".
- Si el texto no describe una transacción contable, devuelve "lineas" vacío y explica en "nota".`;

        const modelo = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
        const respuesta = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: instrucciones }] },
                contents: [{ role: 'user', parts: [{ text: texto }] }],
                generationConfig: { responseMimeType: 'application/json', responseJsonSchema: esquemaGemini },
            }),
            signal: AbortSignal.timeout(30_000),
        }).catch((e) => {
            if (e?.name === 'TimeoutError') return null;
            throw e;
        });
        if (!respuesta) {
            res.status(504).json({ success: false, message: 'Gemini tardó demasiado en responder. Intenta de nuevo o registra el asiento a mano.' });
            return;
        }

        const cuerpo: any = await respuesta.json().catch(() => ({}));
        if (!respuesta.ok) {
            const limite = respuesta.status === 429;
            console.error('[IA] Gemini respondió', respuesta.status, cuerpo?.error?.message);
            res.status(limite ? 429 : 502).json({
                success: false,
                message: limite
                    ? 'Se alcanzó el límite gratuito de Gemini. Intenta en unos minutos o registra el asiento a mano.'
                    : 'Gemini no pudo procesar la solicitud. Registra el asiento a mano o intenta de nuevo.',
            });
            return;
        }

        const textoJson = cuerpo?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
        let sugerencia;
        try {
            sugerencia = RespuestaSchema.parse(JSON.parse(textoJson));
        } catch {
            res.status(502).json({ success: false, message: 'La IA devolvió una respuesta que no se pudo leer. Intenta describirlo de otra forma.' });
            return;
        }

        // Solo se aceptan cuentas que existen en el plan de esta empresa
        const porCodigo = new Map(cuentas.map((c: any) => [c.codigo, c]));
        const desconocidas = sugerencia.lineas.filter((l) => !porCodigo.has(l.codigo)).map((l) => l.codigo);
        const lineas = sugerencia.lineas
            .filter((l) => porCodigo.has(l.codigo) && (l.debe > 0 || l.haber > 0))
            .map((l) => {
                const c: any = porCodigo.get(l.codigo);
                return { cuentaId: c.id, codigo: c.codigo, nombre: c.nombre, debe: l.debe, haber: l.haber };
            });

        const notas = [sugerencia.nota];
        if (desconocidas.length) notas.push(`Se descartaron cuentas que no existen en tu plan: ${desconocidas.join(', ')}.`);

        res.json({ success: true, data: { concepto: sugerencia.concepto, lineas, nota: notas.filter(Boolean).join(' ') } });
    } catch (err) {
        next(err);
    }
});

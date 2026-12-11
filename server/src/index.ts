import express from 'express';
import cors from 'cors';
import { errorHandler } from './middleware/errorHandler.ts';
import { clienteDelUsuario } from './config/supabase.ts';
import { productosRouter } from './routes/productosRoutes.ts';
import { kardexRouter } from './routes/kardexRoutes.ts';
import { contabilidadRouter } from './routes/contabilidadRoutes.ts';
import { reportesRouter } from './routes/reportesRoutes.ts';
import { seedRouter } from './routes/seedRoutes.ts';
import { iaRouter } from './routes/iaRoutes.ts';

export const app = express();
const PORT = Number(process.env.API_PORT || 3001);

app.use(cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:4321',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json());

// Health Check
app.get('/api/health', (req, res) => {
    res.status(200).json({
        status: 'ok',
        service: 'contasys-api',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
    });
});

// Todo lo que sigue exige la sesión de Supabase del usuario (Authorization: Bearer <access_token>)
app.use('/api', (req, res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) {
        res.status(401).json({ success: false, message: 'No autenticado. Por favor inicia sesión.' });
        return;
    }
    res.locals.db = clienteDelUsuario(token);
    next();
});

// Rutas de API
app.use('/api/productos', productosRouter);
app.use('/api/inventario/movimientos', kardexRouter);
app.use('/api/contabilidad', contabilidadRouter);
app.use('/api/reportes', reportesRouter);
app.use('/api/seed', seedRouter);
app.use('/api/ia', iaRouter);

// Middleware de errores centralizado
app.use(errorHandler);

// Iniciar servidor si es el script principal ejecutado directamente
const isMain = process.argv[1]?.endsWith('index.ts') || process.argv[1]?.endsWith('index.js');
if (isMain && process.env.NODE_ENV !== 'test') {
    app.listen(PORT, '0.0.0.0', () => {
        console.log(`[ContaSys API] Servidor backend escuchando en http://localhost:${PORT}`);
    });
}

import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export function errorHandler(
    err: unknown,
    req: Request,
    res: Response,
    next: NextFunction
): void {
    if (err instanceof ZodError) {
        res.status(400).json({
            success: false,
            message: 'Error de validación en los datos enviados',
            errors: err.issues.map((i) => ({
                campo: i.path.join('.'),
                mensaje: i.message,
            })),
        });
        return;
    }

    if (err instanceof Error) {
        console.error('[ContaSys API Error]:', err.message);
        // Errores de negocio de base de datos o validación contable
        const isClientError =
            err.message.includes('descuadrado') ||
            err.message.includes('Stock insuficiente') ||
            err.message.includes('no es de movimiento') ||
            err.message.includes('partida doble') ||
            err.message.includes('Ya existe un asiento de cierre') ||
            err.message.includes('Solo el Contador') ||
            err.message.includes('sin rol activo') ||
            err.message.includes('row-level security');

        const status = isClientError ? 400 : 500;
        res.status(status).json({
            success: false,
            message: err.message,
        });
        return;
    }

    res.status(500).json({
        success: false,
        message: 'Error interno no controlado en el servidor',
    });
}

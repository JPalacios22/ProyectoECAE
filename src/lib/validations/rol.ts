import { z } from 'zod';

export const rolSchema = z.object({
  nombre: z
    .string({ required_error: 'El nombre del rol es requerido' })
    .min(3, 'El nombre del rol debe tener al menos 3 caracteres')
    .max(50, 'El nombre del rol no puede exceder 50 caracteres')
    .trim(),
  descripcion: z
    .string()
    .max(255, 'La descripción no puede exceder 255 caracteres')
    .trim()
    .optional()
    .or(z.literal(''))
});

export type RolInput = z.infer<typeof rolSchema>;

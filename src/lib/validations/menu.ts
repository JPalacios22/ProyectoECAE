import { z } from 'zod';

export const menuSchema = z.object({
  titulo: z
    .string({ required_error: 'El título es requerido' })
    .min(2, 'El título debe tener al menos 2 caracteres')
    .max(60, 'El título no puede exceder 60 caracteres')
    .trim(),
  ruta: z
    .string({ required_error: 'La ruta es requerida' })
    .startsWith('/', 'La ruta debe iniciar con "/"')
    .trim(),
  icono: z
    .string({ required_error: 'El icono es requerido' })
    .min(2, 'El icono es requerido')
    .trim(),
  orden: z.coerce
    .number({ required_error: 'El orden debe ser un número' })
    .int('El orden debe ser un número entero')
    .min(0, 'El orden no puede ser negativo'),
  activo: z.coerce.boolean().default(true),
  rolesPermitidos: z.array(z.string().uuid('ID de rol inválido')).min(1, 'Selecciona al menos un rol permitido')
});

export type MenuInput = z.infer<typeof menuSchema>;

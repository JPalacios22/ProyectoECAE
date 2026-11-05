import { z } from 'zod';

export const empresaSchema = z.object({
  rucNit: z
    .string({ required_error: 'El RUC / NIT es requerido' })
    .min(8, 'El RUC / NIT debe tener al menos 8 caracteres')
    .max(20, 'El RUC / NIT no puede exceder 20 caracteres')
    .trim(),
  razonSocial: z
    .string({ required_error: 'La razón social es requerida' })
    .min(3, 'La razón social debe tener al menos 3 caracteres')
    .max(160, 'La razón social no puede exceder 160 caracteres')
    .trim(),
  nombreComercial: z
    .string()
    .max(160, 'El nombre comercial no puede exceder 160 caracteres')
    .trim()
    .optional()
    .or(z.literal('')),
  direccion: z
    .string()
    .max(255, 'La dirección no puede exceder 255 caracteres')
    .trim()
    .optional()
    .or(z.literal('')),
  telefono: z
    .string()
    .max(30, 'El teléfono no puede exceder 30 caracteres')
    .trim()
    .optional()
    .or(z.literal('')),
  email: z
    .string()
    .email('Ingresa un correo electrónico válido')
    .trim()
    .optional()
    .or(z.literal('')),
  monedaBase: z
    .string({ required_error: 'La moneda principal es requerida' })
    .min(2, 'Moneda inválida')
    .max(10, 'Moneda inválida')
    .default('USD'),
  activo: z.coerce.boolean().default(true)
});

export type EmpresaInput = z.infer<typeof empresaSchema>;

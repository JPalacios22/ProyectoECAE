import { z } from 'zod';

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'El correo electrónico es requerido' })
    .email('Ingresa un correo electrónico válido')
    .trim()
    .toLowerCase(),
  password: z
    .string({ required_error: 'La contraseña es requerida' })
    .min(6, 'La contraseña debe tener al menos 6 caracteres')
});

export const registerSchema = z
  .object({
    fullName: z
      .string({ required_error: 'El nombre completo es requerido' })
      .min(3, 'El nombre debe tener al menos 3 caracteres')
      .max(100, 'El nombre no puede exceder 100 caracteres')
      .trim(),
    email: z
      .string({ required_error: 'El correo electrónico es requerido' })
      .email('Ingresa un correo electrónico válido')
      .trim()
      .toLowerCase(),
    password: z
      .string({ required_error: 'La contraseña es requerida' })
      .min(6, 'La contraseña debe tener al menos 6 caracteres'),
    confirmPassword: z
      .string({ required_error: 'Confirma tu contraseña' })
      .min(6, 'La confirmación debe tener al menos 6 caracteres')
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword']
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;

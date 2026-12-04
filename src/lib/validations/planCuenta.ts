import { z } from 'zod';

export const planCuentaSchema = z.object({
  empresaId: z
    .string({ required_error: 'La empresa es requerida' })
    .uuid('ID de empresa inválido'),
  codigo: z
    .string({ required_error: 'El código contable es requerido' })
    .min(1, 'El código debe tener al menos 1 dígito')
    .max(40, 'El código no puede exceder 40 caracteres')
    .regex(/^[0-9]+(\.[0-9]+)*$/, 'El código debe tener formato jerárquico numérico (ej: 1, 1.1, 1.1.01)')
    .trim(),
  nombre: z
    .string({ required_error: 'El nombre de la cuenta es requerido' })
    .min(2, 'El nombre debe tener al menos 2 caracteres')
    .max(160, 'El nombre no puede exceder 160 caracteres')
    .trim(),
  tipo: z.enum(['Activo', 'Pasivo', 'Patrimonio', 'Ingresos', 'Gastos', 'Costos', 'Cierre'], {
    required_error: 'El tipo de cuenta es requerido'
  }),
  naturaleza: z.enum(['deudora', 'acreedora']).optional(),
  // Sección del estado de resultados (ej. "Costo de ventas", "Gastos financieros"); vacío = por clase
  grupo: z.string().trim().max(60, 'El grupo no puede exceder 60 caracteres').optional().or(z.literal('')),
  nivel: z.coerce
    .number()
    .int()
    .min(1, 'El nivel mínimo es 1')
    .default(1),
  permiteMovimiento: z.coerce.boolean().default(false),
  cuentaPadreId: z
    .string()
    .uuid('ID de cuenta padre inválido')
    .nullable()
    .optional()
    .or(z.literal(''))
});

export type PlanCuentaInput = z.infer<typeof planCuentaSchema>;

// Columnas que los reportes leen; la naturaleza explícita cubre cuentas reguladoras (ej. depreciación acumulada)
export function atributosContables(tipo: PlanCuentaInput['tipo'], naturaleza?: PlanCuentaInput['naturaleza'], grupo?: string) {
  return {
    naturaleza: naturaleza ?? (['Activo', 'Gastos', 'Costos'].includes(tipo) ? 'deudora' : 'acreedora'),
    estado_financiero: ['Ingresos', 'Gastos', 'Costos', 'Cierre'].includes(tipo) ? 'resultados' : 'situacion_financiera',
    grupo: grupo || null,
  };
}

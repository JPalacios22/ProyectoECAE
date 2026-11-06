import { loginSchema, registerSchema } from '../src/lib/validations/auth.ts';
import { empresaSchema } from '../src/lib/validations/empresa.ts';
import { planCuentaSchema } from '../src/lib/validations/planCuenta.ts';
import { menuSchema } from '../src/lib/validations/menu.ts';
import { rolSchema } from '../src/lib/validations/rol.ts';

console.log('--- 🧪 INICIANDO PRUEBAS DE INTEGRACIÓN DE ESQUEMAS Y REGLAS DE NEGOCIO ---');

let passedTests = 0;
let totalTests = 0;

function assert(condition, testName) {
  totalTests++;
  if (condition) {
    console.log(`  ✅ [PASS] ${testName}`);
    passedTests++;
  } else {
    console.error(`  ❌ [FAIL] ${testName}`);
    process.exitCode = 1;
  }
}

// 1. Pruebas de Autenticación
const validLogin = loginSchema.safeParse({
  email: 'admin@contasys.com',
  password: 'password123'
});
assert(validLogin.success, 'Login válido es aceptado');

const invalidLogin = loginSchema.safeParse({
  email: 'correo-invalido',
  password: '123'
});
assert(!invalidLogin.success, 'Login con email o contraseña inválidos es rechazado');

const validRegister = registerSchema.safeParse({
  fullName: 'Contador Principal',
  email: 'contador@empresa.com',
  password: 'securePassword123',
  confirmPassword: 'securePassword123'
});
assert(validRegister.success, 'Registro con confirmación correcta es aceptado');

const mismatchRegister = registerSchema.safeParse({
  fullName: 'Contador Principal',
  email: 'contador@empresa.com',
  password: 'passwordA',
  confirmPassword: 'passwordB'
});
assert(!mismatchRegister.success, 'Registro con contraseñas que no coinciden es rechazado');

// 2. Pruebas de Empresa
const validEmpresa = empresaSchema.safeParse({
  rucNit: '1790012345001',
  razonSocial: 'Corporación Contable Andina S.A.',
  nombreComercial: 'Andina Corp',
  monedaBase: 'USD',
  activo: true
});
assert(validEmpresa.success, 'Empresa con datos fiscales válidos es aceptada');

const invalidEmpresa = empresaSchema.safeParse({
  rucNit: '123', // Muy corto
  razonSocial: '', // Vacía
  monedaBase: 'USD'
});
assert(!invalidEmpresa.success, 'Empresa con RUC muy corto o sin razón social es rechazada');

// 3. Pruebas de Plan de Cuentas
const validCuenta = planCuentaSchema.safeParse({
  empresaId: '550e8400-e29b-41d4-a716-446655440000',
  codigo: '1.1.01.001',
  nombre: 'Caja Chica',
  tipo: 'Activo',
  permiteMovimiento: true
});
assert(validCuenta.success, 'Cuenta contable con código jerárquico numérico es aceptada');

const invalidCuentaCodigo = planCuentaSchema.safeParse({
  empresaId: '550e8400-e29b-41d4-a716-446655440000',
  codigo: 'codigo-invalido-abc',
  nombre: 'Cuenta Mala',
  tipo: 'Activo'
});
assert(!invalidCuentaCodigo.success, 'Cuenta con código no jerárquico es rechazada');

// 4. Pruebas de Menú
const validMenu = menuSchema.safeParse({
  titulo: 'Reportes Financieros',
  ruta: '/reportes/balance',
  icono: 'book-open',
  orden: 10,
  activo: true,
  rolesPermitidos: ['550e8400-e29b-41d4-a716-446655440000']
});
assert(validMenu.success, 'Menú dinámico con ruta y roles válidos es aceptado');

// 5. Pruebas de Rol
const validRol = rolSchema.safeParse({
  nombre: 'Auditor Externo',
  descripcion: 'Revisión y arqueo de cuentas y balances'
});
assert(validRol.success, 'Rol con nombre y descripción válidos es aceptado');

const invalidRol = rolSchema.safeParse({
  nombre: 'ab' // Muy corto (< 3)
});
assert(!invalidRol.success, 'Rol con nombre menor a 3 caracteres es rechazado');

console.log(`\n🎉 RESULTADO FINAL: ${passedTests}/${totalTests} pruebas pasaron exitosamente.`);

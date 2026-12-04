export type RolNombre = 'Administrador' | 'Contador' | 'Auxiliar' | (string & {});

export interface Rol {
  id: string;
  nombre: RolNombre;
  descripcion: string | null;
  created_at: string;
}

export interface Perfil {
  id: string; // FK a auth.users.id
  full_name: string;
  rol_id: string;
  activo: boolean;
  created_at: string;
  rol?: Rol;
}

export interface Menu {
  id: string;
  titulo: string;
  ruta: string;
  icono: string;
  orden: number;
  activo: boolean;
  roles_permitidos?: string[]; // IDs de roles
}

export interface Empresa {
  id: string;
  ruc_nit: string;
  razon_social: string;
  nombre_comercial: string | null;
  direccion: string | null;
  telefono: string | null;
  moneda_base: string;
  creado_por: string | null;
  activo: boolean;
  created_at: string;
}

export type TipoCuentaContable = 'Activo' | 'Pasivo' | 'Patrimonio' | 'Ingresos' | 'Gastos' | 'Costos' | 'Cierre';

export interface PlanCuenta {
  id: string;
  empresa_id: string;
  codigo: string; // Ej: 1, 1.1, 1.1.01
  nombre: string;
  tipo: TipoCuentaContable;
  nivel: number;
  permite_movimiento: boolean;
  cuenta_padre_id: string | null;
  naturaleza?: 'deudora' | 'acreedora' | null;
  grupo?: string | null;
  created_at: string;
  hijos?: PlanCuenta[];
}

# 📊 Sistema Contable Básico (ContaSys)

Sistema de gestión contable básico, modular y escalable desarrollado con **Astro** (en modo SSR) y **Supabase** (PostgreSQL, Auth y Row Level Security - RLS).

---

## 🎯 1. Objetivo y Alcance del Proyecto

El objetivo es proveer una plataforma contable moderna, segura y de alto rendimiento que permita gestionar los elementos fundamentales de la contabilidad empresarial:
- **Control de Acceso y Autenticación:** Registro, login, control de sesiones persistentes y gestión de usuarios mediante Supabase Auth.
- **Autorización basada en Roles (RBAC):** Restricción de vistas, operaciones CRUD y menús según el rol asignado (ej. *Administrador*, *Contador*, *Auxiliar*).
- **Gestión Dinámica de Menú:** Navegación contextual y formulario CRUD para administrar opciones y accesos del sistema.
- **Gestión Multi-Empresa:** Registro y administración de empresas (RUC/NIT, razón social, configuración contable y empresa activa).
- **Plan Único de Cuentas (PUC / Catálogo Contable):** Estructura jerárquica de cuentas (Activo, Pasivo, Patrimonio, Ingresos, Gastos) con validaciones de código contable, nivel y cuentas de movimiento.

---

## 🛠️ 2. Stack Tecnológico y Arquitectura

| Capa | Tecnología | Justificación Técnica |
| :--- | :--- | :--- |
| **Framework Fullstack** | **Astro 5.x** (Modo SSR) | Renderizado ultra-rápido en servidor, endpoints API integrados, middleware nativo para validación de sesiones y baja huella de JavaScript en cliente. |
| **Base de Datos & Auth** | **Supabase** (PostgreSQL) | Motor relacional robusto con integridad referencial, autenticación lista para producción (`auth.users`) y seguridad a nivel de filas (**RLS**). |
| **Seguridad de Sesión** | `@supabase/ssr` | Manejo seguro de tokens y cookies `HttpOnly`, previniendo vulnerabilidades XSS en el cliente. |
| **Estilos & UI** | **Tailwind CSS** | Sistema de diseño ágil, limpio, responsivo y consistente con componentes reutilizables. |
| **Validaciones** | **Zod** | Tipado estricto y validación de esquemas tanto en cliente como en servidor para formularios y APIs. |

---

## 🗄️ 3. Modelo de Datos Relacional (Supabase)

El esquema de base de datos contempla las siguientes entidades relacionales con integridad referencial y políticas RLS:

```mermaid
erDiagram
    ROLES ||--o{ PERFILES : "asigna a"
    USUARIOS_AUTH ||--|| PERFILES : "extiende"
    EMPRESAS ||--o{ PLAN_CUENTAS : "posee"
    EMPRESAS ||--o{ EMPRESA_USUARIOS : "asocia"
    PERFILES ||--o{ EMPRESA_USUARIOS : "participa en"
    ROLES ||--o{ MENU_ROLES : "permite"
    MENUS ||--o{ MENU_ROLES : "restringe a"
    PLAN_CUENTAS ||--o{ PLAN_CUENTAS : "padre / hijo"

    ROLES {
        uuid id PK
        varchar nombre
        text descripcion
        timestamp created_at
    }

    PERFILES {
        uuid id PK "FK a auth.users.id"
        varchar full_name
        uuid rol_id FK
        boolean activo
        timestamp created_at
    }

    MENUS {
        uuid id PK
        varchar titulo
        varchar ruta
        varchar icono
        integer orden
        boolean activo
    }

    MENU_ROLES {
        uuid id PK
        uuid menu_id FK
        uuid rol_id FK
    }

    EMPRESAS {
        uuid id PK
        varchar ruc_nit UK
        varchar razon_social
        varchar nombre_comercial
        varchar direccion
        varchar telefono
        varchar moneda_base
        uuid creado_por FK
        boolean activo
        timestamp created_at
    }

    PLAN_CUENTAS {
        uuid id PK
        uuid empresa_id FK
        varchar codigo "Ej: 1.1.01"
        varchar nombre
        varchar tipo "Activo, Pasivo, etc."
        integer nivel
        boolean permite_movimiento
        uuid cuenta_padre_id FK "Auto-referencial"
        timestamp created_at
    }
```

---

## 📦 4. Módulos y Requerimientos Funcionales (CRUDs)

### 1. Formulario de Login & Autenticación
- Formulario con validación de credenciales (correo electrónico y contraseña).
- Persistencia de sesión mediante cookies seguras en Astro Middleware.
- Manejo de errores claro (credenciales inválidas, cuenta inactiva).
- Redirección inteligente al dashboard tras autenticación exitosa.

### 2. Formulario de Registro
- Creación de nuevo usuario en `auth.users` de Supabase.
- Disparador (trigger) o endpoint para creación automática del registro en `public.perfiles`.
- Asignación de rol inicial por defecto con posibilidad de aprobación o configuración.

### 3. Funcionamiento de Acceso y Roles (RBAC)
- Matriz de roles del sistema:
  - **Administrador:** Acceso total (Empresas, Menú, Roles, Usuarios, Cuentas).
  - **Contador:** Gestión de Empresas asignadas y Plan de Cuentas completo.
  - **Auxiliar:** Consulta y operaciones restringidas según permisos.
- Middleware en Astro (`src/middleware.ts`) que intercepta cada petición y valida:
  - Sesión activa.
  - Existencia y estado del perfil.
  - Permiso del rol para la ruta solicitada.

### 4. Formulario de Menú (CRUD Dinámico)
- **Select (Listar):** Vista de opciones de navegación del sistema organizadas por jerarquía u orden.
- **Insert (Crear):** Formulario para registrar nueva opción de menú (título, ruta, icono, orden, roles permitidos).
- **Update (Editar):** Modificación de etiquetas, rutas o asignación de roles autorizados.
- **Delete (Eliminar):** Eliminación lógica o física de accesos a menús.
- **Renderizado Dinámico:** El sidebar/navbar del layout lee las opciones autorizadas para el rol del usuario conectado.

### 5. Formulario de Empresa (CRUD)
- **Select (Listar):** Catálogo de empresas registradas con buscador y estado.
- **Insert (Crear):** Registro de empresa con RUC/NIT, razón social, dirección, teléfono, email de contacto y moneda principal.
- **Update (Editar):** Actualización de datos corporativos y configuración contable.
- **Delete (Eliminar):** Baja lógica (`activo = false`) para preservar integridad histórica de transacciones contables.
- **Selector de Empresa Activa:** Selector global en el encabezado para contextualizar el trabajo contable en curso.

### 6. Formulario de Plan de Cuentas (CRUD)
- **Select (Listar):** Visualización en árbol o tabla jerárquica con filtros por clase (Activo, Pasivo, Patrimonio, Ingreso, Gasto).
- **Insert (Crear):** Creación de cuenta indicando código contable (ej. `1`, `1.1`, `1.1.01`), nombre, tipo, nivel y si admite transacciones directas (`permite_movimiento`).
- **Update (Editar):** Modificación de nombre y propiedades no críticas (protegiendo la integridad del código si tiene subcuentas).
- **Delete (Eliminar):** Eliminación con validación preventiva: no permite eliminar cuentas que tengan subcuentas dependientes o movimientos.

---

## 🗂️ 5. Estructura del Proyecto

```text
proyecto-ecae/
├── public/                 # Archivos estáticos e iconos
├── src/
│   ├── components/         # Componentes modulares reutilizables
│   │   ├── auth/           # Formularios Login / Registro
│   │   ├── empresas/       # Tabla, modales y formularios de Empresa
│   │   ├── plan-cuentas/   # Árbol contable, tabla y formulario de Cuentas
│   │   ├── menu/           # Gestión CRUD de Menú y Roles
│   │   └── ui/             # Botones, inputs, badges, modales, alertas
│   ├── layouts/            # Plantillas maestras
│   │   ├── AuthLayout.astro      # Para páginas de Login y Registro
│   │   └── DashboardLayout.astro # Con Navbar, Sidebar dinámico y Footer
│   ├── lib/                # Utilidades, clientes e interfaces
│   │   ├── supabase/       # Clientes cliente/servidor y helpers SSR
│   │   ├── types/          # Definiciones de TypeScript del modelo
│   │   └── validations/    # Esquemas Zod para formularios
│   ├── middleware.ts       # Control de sesión y autorización por roles
│   └── pages/              # Rutas y páginas de la aplicación
│       ├── api/            # Endpoints backend para operaciones CRUD
│       │   ├── auth/
│       │   ├── empresas/
│       │   ├── menu/
│       │   └── plan-cuentas/
│       ├── auth/           # /auth/login y /auth/register
│       ├── dashboard/      # Panel principal
│       ├── empresas/       # Gestión de empresas
│       ├── plan-cuentas/   # Gestión del plan contable
│       ├── configuracion/  # Gestión de menús y accesos
│       └── index.astro     # Redirección inteligente
├── supabase/
│   ├── migrations/         # Scripts SQL de creación de tablas
│   ├── rls.sql             # Políticas de seguridad RLS
│   └── seed.sql            # Datos semilla iniciales (roles, menús base)
├── .env.example            # Variables de entorno requeridas
├── astro.config.mjs        # Configuración de Astro (modo SSR)
├── package.json            # Dependencias del proyecto
└── README.md               # Este documento
```

---

## 🚀 6. Plan de Ejecución Modular (Paso a Paso)

Para garantizar un desarrollo ordenado, libre de cortes de tokens y verificado en cada etapa, el proyecto se construirá bajo la siguiente secuencia estricta:

- [x] **Paso 1: Setup & Inicialización del Entorno**
  - Inicializar proyecto Astro con soporte SSR y TypeScript.
  - Instalar dependencias esenciales (`@astrojs/node`, `@supabase/supabase-js`, `@supabase/ssr`, `tailwindcss`, `zod`).
  - Configurar `.env.example` y variables de entorno.
- [x] **Paso 2: Arquitectura de Base de Datos en Supabase**
  - Crear script SQL con tablas: `roles`, `perfiles`, `menus`, `menu_roles`, `empresas`, `plan_cuentas`.
  - Configurar triggers de sincronización para nuevos usuarios en `auth.users`.
  - Definir políticas de seguridad RLS (*Row Level Security*) y datos semilla iniciales.
- [x] **Paso 3: Módulo de Autenticación & Layout Base**
  - Implementar cliente Supabase SSR para Astro.
  - Implementar formulario de **Registro** y formulario de **Login**.
  - Configurar manejo de sesión mediante cookies y endpoints de autenticación (`/api/auth/*`).
- [ ] **Paso 4: Middleware de Acceso, Roles & Menú Dinámico**
  - Configurar `middleware.ts` para proteger rutas privadas y validar roles.
  - Implementar el layout principal (`DashboardLayout`) con renderizado de navegación según rol.
  - Implementar formulario CRUD para la administración de **Menús y Permisos**.
- [ ] **Paso 5: Módulo CRUD de Empresa**
  - Diseñar interfaz para listado de empresas con estados y buscador.
  - Implementar formulario modal/página para Crear, Actualizar y Eliminar (baja lógica) empresas.
  - Implementar selector de empresa activa en la sesión.
- [ ] **Paso 6: Módulo CRUD de Plan de Cuentas**
  - Diseñar vista jerárquica del catálogo de cuentas contables.
  - Implementar formulario de alta y edición con validación de niveles y jerarquías.
  - Implementar validación de eliminación segura (sin subcuentas huérfanas).
- [ ] **Paso 7: Pruebas de Integración, Pulido & Verificación Final**
  - Validación completa del flujo de cada rol.
  - Verificación de políticas RLS y seguridad de endpoints.

---

## ⚙️ 7. Configuración Local del Entorno

### Prerrequisitos
- Node.js >= 18.x (recomendado v20.x o v24.x)
- Cuenta o instancia local en Supabase

### Variables de Entorno (`.env`)
Crear un archivo `.env` en la raíz con las credenciales de tu proyecto de Supabase:

```env
PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
PUBLIC_SUPABASE_ANON_KEY=tu-anon-key-publica
SUPABASE_SERVICE_ROLE_KEY=tu-service-role-key-privada # Para operaciones administrativas en servidor
```

### Comandos de Desarrollo
```bash
# Instalar dependencias
npm install

# Iniciar servidor de desarrollo local
npm run dev

# Compilar para producción
npm run build

# Previsualizar compilación de producción
npm run preview
```

---

## 📝 Convenciones de Código y Buenas Prácticas
1. **Server-Side Rendering (SSR):** Las operaciones sensibles y la lectura de sesiones se realizan en el servidor de Astro para máxima seguridad.
2. **Defensa en Profundidad:** La seguridad no depende únicamente del frontend; Supabase RLS valida cada consulta a nivel de base de datos.
3. **Validación Estricta:** Todo dato entrante en formularios o APIs debe validarse con esquemas Zod antes de procesarse.
4. **Respuestas Modulares:** Cada módulo se desarrollará y probará individualmente antes de pasar al siguiente.

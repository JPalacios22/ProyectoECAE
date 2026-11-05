/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    user: import('@supabase/supabase-js').User | null;
    perfil: import('./lib/types/database').Perfil | null;
    rolNombre: import('./lib/types/database').RolNombre | null;
  }
}

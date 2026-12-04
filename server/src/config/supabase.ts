import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';

function loadRootEnv() {
    const rootEnvPath = path.resolve('.env');
    if (fs.existsSync(rootEnvPath)) {
        const lines = fs.readFileSync(rootEnvPath, 'utf8').split('\n');
        for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
                const [key, ...values] = trimmed.split('=');
                const val = values.join('=').trim().replace(/^["']|["']$/g, '');
                if (!process.env[key.trim()]) {
                    process.env[key.trim()] = val;
                }
            }
        }
    }
}

loadRootEnv();

function sanitizeSupabaseUrl(url: string | undefined): string {
    if (!url) return '';
    return url.trim().replace(/\/+$/, '').replace(/\/rest\/v1\/?$/, '');
}

const supabaseUrl = sanitizeSupabaseUrl(process.env.PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL);
const supabaseAnonKey = process.env.PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';

// In-Memory Mock Store para pruebas locales / offline sin red
class MockQueryBuilder {
    private table: string;
    private store: Map<string, any[]>;
    private filters: Array<(row: any) => boolean> = [];
    private _limit?: number;

    constructor(table: string, store: Map<string, any[]>) {
        this.table = table;
        this.store = store;
        if (!this.store.has(table)) {
            this.store.set(table, []);
        }
    }

    select(cols?: string) {
        return this;
    }

    eq(column: string, value: any) {
        this.filters.push((row) => {
            const actual = row[column] ?? row[column.replace(/_([a-z])/g, (_, l) => l.toUpperCase())];
            return actual === value;
        });
        return this;
    }

    neq(column: string, value: any) {
        this.filters.push((row) => row[column] !== value);
        return this;
    }

    order(column: string, opts?: { ascending?: boolean }) {
        return this;
    }

    limit(n: number) {
        this._limit = n;
        return this;
    }

    insert(records: any | any[]) {
        const list = Array.isArray(records) ? records : [records];
        const rows = list.map((r) => ({
            id: r.id || `mock-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            created_at: new Date().toISOString(),
            ...r,
        }));
        const current = this.store.get(this.table) || [];
        current.push(...rows);
        this.store.set(this.table, current);

        // Como supabase-js: se puede esperar directo o encadenar .select().single()
        const result: any = Promise.resolve({ data: Array.isArray(records) ? rows : rows[0], error: null });
        result.select = () => ({ single: async () => ({ data: rows[0], error: null }) });
        return result;
    }

    async upsert(records: any | any[], opts?: any) {
        const list = Array.isArray(records) ? records : [records];
        const current = this.store.get(this.table) || [];
        for (const item of list) {
            const idx = current.findIndex(
                (r) => r.empresa_id === item.empresa_id && r.codigo === item.codigo
            );
            if (idx >= 0) {
                current[idx] = { ...current[idx], ...item };
            } else {
                current.push({
                    id: item.id || `mock-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                    ...item,
                });
            }
        }
        this.store.set(this.table, current);
        return { data: list, error: null };
    }

    async single() {
        const rows = this.getFilteredRows();
        return { data: rows[0] || null, error: rows.length ? null : new Error('No rows found') };
    }

    async maybeSingle() {
        const rows = this.getFilteredRows();
        return { data: rows[0] || null, error: null };
    }

    then(resolve: any, reject: any) {
        const rows = this.getFilteredRows();
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
    }

    private getFilteredRows() {
        let rows = this.store.get(this.table) || [];
        for (const f of this.filters) {
            rows = rows.filter(f);
        }
        if (this._limit) {
            rows = rows.slice(0, this._limit);
        }
        return rows;
    }
}

class MockSupabaseClient {
    public store = new Map<string, any[]>();

    from(table: string) {
        return new MockQueryBuilder(table, this.store);
    }

    async rpc(name: string, params: any) {
        return { data: null, error: new Error('Mock RPC fallback to manual insert') };
    }
}

export const isMock = process.env.MOCK_DB === 'true';
const mockClient = isMock ? (new MockSupabaseClient() as any) : null;

// Cliente por petición con el token del usuario: así Postgres aplica RLS como ese usuario.
// En pruebas (MOCK_DB=true) se usa el mock en memoria compartido.
export function clienteDelUsuario(token: string) {
    return mockClient ?? createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
    });
}

export { supabaseUrl, supabaseAnonKey };

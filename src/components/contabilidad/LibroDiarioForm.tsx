import React, { useState, useMemo } from 'react';
import { authHeaders, API_BASE_URL } from '../../lib/supabase/client';

export interface CuentaOption {
    id: string;
    codigo: string;
    nombre: string;
    naturaleza?: string;
    es_movimiento?: boolean;
}

interface DetalleFila {
    id: string;
    cuentaId: string;
    debe: string;
    haber: string;
}

interface Props {
    empresaId: string;
    periodoDefault?: string;
    cuentas: CuentaOption[];
    apiBaseUrl?: string;
    rolNombre?: string;
    onAsientoGuardado?: () => void;
}

export default function LibroDiarioForm({
    empresaId,
    periodoDefault = '2026-12',
    cuentas = [],
    apiBaseUrl = API_BASE_URL,
    rolNombre,
    onAsientoGuardado,
}: Props) {
    const today = new Date().toISOString().split('T')[0];
    const [fecha, setFecha] = useState(today);
    const [periodo, setPeriodo] = useState(periodoDefault);
    const [tipo, setTipo] = useState<'apertura' | 'operacion' | 'ajuste'>('operacion');
    // Apertura y ajustes son del Contador o Administrador; el cierre se genera en Contabilidad → Cierre
    const puedeAjustar = rolNombre === 'Administrador' || rolNombre === 'Contador';
    const [conceptoGeneral, setConceptoGeneral] = useState('');

    const [filas, setFilas] = useState<DetalleFila[]>([
        { id: '1', cuentaId: '', debe: '', haber: '' },
        { id: '2', cuentaId: '', debe: '', haber: '' },
    ]);

    const [guardando, setGuardando] = useState(false);
    const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

    // Cuentas de movimiento disponibles para selección
    const cuentasMovimiento = useMemo(() => {
        return cuentas.filter((c) => c.es_movimiento !== false);
    }, [cuentas]);

    // Cálculo dinámico de totales y estado de cuadre
    const { totalDebe, totalHaber, diferencia, estaCuadrado } = useMemo(() => {
        let sumDebe = 0;
        let sumHaber = 0;

        for (const fila of filas) {
            const d = parseFloat(fila.debe) || 0;
            const h = parseFloat(fila.haber) || 0;
            sumDebe += d;
            sumHaber += h;
        }

        sumDebe = Math.round(sumDebe * 100) / 100;
        sumHaber = Math.round(sumHaber * 100) / 100;
        const dif = Math.round(Math.abs(sumDebe - sumHaber) * 100) / 100;
        const cuadrado = dif < 0.01 && (sumDebe > 0 || sumHaber > 0);

        return {
            totalDebe: sumDebe,
            totalHaber: sumHaber,
            diferencia: dif,
            estaCuadrado: cuadrado,
        };
    }, [filas]);

    const agregarFila = () => {
        setFilas((prev) => [
            ...prev,
            { id: Math.random().toString(36).substring(2, 9), cuentaId: '', debe: '', haber: '' },
        ]);
    };

    const eliminarFila = (index: number) => {
        if (filas.length <= 2) {
            alert('Un asiento debe tener al menos 2 registros.');
            return;
        }
        setFilas((prev) => prev.filter((_, i) => i !== index));
    };

    const actualizarFila = (index: number, campo: keyof DetalleFila, valor: string) => {
        setFilas((prev) => {
            const next = [...prev];
            const item = { ...next[index], [campo]: valor };

            // Regla contable UX: si ingresa Debe, limpia Haber y viceversa
            if (campo === 'debe' && parseFloat(valor) > 0) {
                item.haber = '';
            } else if (campo === 'haber' && parseFloat(valor) > 0) {
                item.debe = '';
            }

            next[index] = item;
            return next;
        });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setMensaje(null);

        if (!estaCuadrado) {
            setMensaje({
                tipo: 'error',
                texto: `El asiento está descuadrado: Debe ($${totalDebe.toFixed(2)}) != Haber ($${totalHaber.toFixed(2)}).`,
            });
            return;
        }

        for (let i = 0; i < filas.length; i++) {
            const f = filas[i];
            if (!f.cuentaId) {
                setMensaje({ tipo: 'error', texto: `Selecciona una cuenta en la fila ${i + 1}.` });
                return;
            }
            const d = parseFloat(f.debe) || 0;
            const h = parseFloat(f.haber) || 0;
            if (d === 0 && h === 0) {
                setMensaje({ tipo: 'error', texto: `La fila ${i + 1} debe tener un valor en Debe o Haber.` });
                return;
            }
        }

        setGuardando(true);

        try {
            const payload = {
                empresaId,
                fecha,
                periodo,
                tipo,
                conceptoGeneral,
                detalles: filas.map((f, idx) => ({
                    cuentaId: f.cuentaId,
                    debe: parseFloat(f.debe) || 0,
                    haber: parseFloat(f.haber) || 0,
                    orden: idx + 1,
                })),
            };

            const res = await fetch(`${apiBaseUrl}/contabilidad/asientos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                body: JSON.stringify(payload),
            });

            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.message || 'Error al guardar el asiento contable');
            }

            setMensaje({
                tipo: 'ok',
                texto: `Asiento N.º ${data.data?.numero_asiento || ''} guardado con éxito y balance comprobado.`,
            });

            // Resetear formulario
            setConceptoGeneral('');
            setFilas([
                { id: '1', cuentaId: '', debe: '', haber: '' },
                { id: '2', cuentaId: '', debe: '', haber: '' },
            ]);

            if (onAsientoGuardado) onAsientoGuardado();
        } catch (err: any) {
            setMensaje({ tipo: 'error', texto: err.message });
        } finally {
            setGuardando(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                    <h2 className="text-lg font-bold text-slate-800">Registrar Asiento Contable</h2>
                    <p className="text-xs text-slate-500">
                        Principio de Partida Doble: la suma del Debe debe ser exactamente igual a la suma del Haber.
                    </p>
                </div>

                {/* Badge de estado en vivo */}
                <div className="flex items-center gap-2">
                    {estaCuadrado ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                            Partida Doble Cuadrada (${totalDebe.toFixed(2)})
                        </span>
                    ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                            Descuadrado por ${diferencia.toFixed(2)}
                        </span>
                    )}
                </div>
            </div>

            {mensaje && (
                <div
                    className={`p-3 rounded-lg text-sm font-medium ${
                        mensaje.tipo === 'ok'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border border-rose-200'
                    }`}
                >
                    {mensaje.texto}
                </div>
            )}

            {/* Cabecera del asiento */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Fecha</label>
                    <input
                        type="date"
                        value={fecha}
                        onChange={(e) => setFecha(e.target.value)}
                        required
                        className="w-full text-sm rounded-lg border border-slate-300 px-3 py-2 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                </div>
                <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Periodo Fiscal</label>
                    <input
                        type="text"
                        value={periodo}
                        onChange={(e) => setPeriodo(e.target.value)}
                        placeholder="2026-12"
                        required
                        className="w-full text-sm rounded-lg border border-slate-300 px-3 py-2 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                </div>
                <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Tipo de Asiento</label>
                    <select
                        value={tipo}
                        onChange={(e) => setTipo(e.target.value as any)}
                        className="w-full text-sm rounded-lg border border-slate-300 px-3 py-2 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    >
                        <option value="operacion">Operación</option>
                        {puedeAjustar && <option value="apertura">Apertura</option>}
                        {puedeAjustar && <option value="ajuste">Ajuste</option>}
                    </select>
                </div>
                <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Concepto General (Glosa)</label>
                    <input
                        type="text"
                        value={conceptoGeneral}
                        onChange={(e) => setConceptoGeneral(e.target.value)}
                        placeholder="Ej. Registro de ventas de contado..."
                        required
                        className="w-full text-sm rounded-lg border border-slate-300 px-3 py-2 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                </div>
            </div>

            {/* Tabla interactiva de detalles */}
            <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                        <tr>
                            <th className="py-2.5 px-3 w-12 text-center">#</th>
                            <th className="py-2.5 px-3 min-w-[280px]">Cuenta Contable</th>
                            <th className="py-2.5 px-3 w-40 text-right">Debe (USD)</th>
                            <th className="py-2.5 px-3 w-40 text-right">Haber (USD)</th>
                            <th className="py-2.5 px-3 w-14 text-center">Acción</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {filas.map((fila, idx) => (
                            <tr key={fila.id} className="hover:bg-slate-50/50">
                                <td className="py-2 px-3 text-center text-xs text-slate-400 font-medium">
                                    {idx + 1}
                                </td>
                                <td className="py-2 px-3">
                                    <select
                                        value={fila.cuentaId}
                                        onChange={(e) => actualizarFila(idx, 'cuentaId', e.target.value)}
                                        required
                                        className="w-full text-xs rounded border border-slate-300 px-2.5 py-1.5 focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                                    >
                                        <option value="">-- Seleccionar Cuenta de Movimiento --</option>
                                        {cuentasMovimiento.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.codigo} — {c.nombre} {c.naturaleza ? `(${c.naturaleza})` : ''}
                                            </option>
                                        ))}
                                    </select>
                                </td>
                                <td className="py-2 px-3">
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        placeholder="0.00"
                                        value={fila.debe}
                                        onChange={(e) => actualizarFila(idx, 'debe', e.target.value)}
                                        className="w-full text-right text-xs font-mono rounded border border-slate-300 px-2 py-1.5 focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                                    />
                                </td>
                                <td className="py-2 px-3">
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        placeholder="0.00"
                                        value={fila.haber}
                                        onChange={(e) => actualizarFila(idx, 'haber', e.target.value)}
                                        className="w-full text-right text-xs font-mono rounded border border-slate-300 px-2 py-1.5 focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                                    />
                                </td>
                                <td className="py-2 px-3 text-center">
                                    <button
                                        type="button"
                                        onClick={() => eliminarFila(idx)}
                                        className="text-slate-400 hover:text-rose-600 p-1 rounded"
                                        title="Eliminar fila"
                                    >
                                        ✕
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot className="bg-slate-50 font-semibold border-t border-slate-200">
                        <tr>
                            <td colSpan={2} className="py-2.5 px-3 text-right text-xs text-slate-600 uppercase">
                                Totales del Asiento:
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-sm text-slate-800">
                                ${totalDebe.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-sm text-slate-800">
                                ${totalHaber.toFixed(2)}
                            </td>
                            <td></td>
                        </tr>
                    </tfoot>
                </table>
            </div>

            {/* Acciones del formulario */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <button
                    type="button"
                    onClick={agregarFila}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 transition-colors"
                >
                    + Agregar Fila
                </button>

                <div className="flex items-center gap-3">
                    <button
                        type="submit"
                        disabled={!estaCuadrado || guardando}
                        className={`px-5 py-2 rounded-lg text-sm font-semibold transition-all ${
                            estaCuadrado && !guardando
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm hover:shadow'
                                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                        }`}
                    >
                        {guardando ? 'Guardando Asiento...' : 'Guardar Asiento Contable'}
                    </button>
                </div>
            </div>
        </form>
    );
}

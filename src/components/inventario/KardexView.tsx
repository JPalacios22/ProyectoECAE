import React, { useState, useEffect } from 'react';
import { authHeaders, API_BASE_URL, mensajeDeError } from '../../lib/supabase/client';
import { calcularPromedioPonderado } from '../../../server/src/services/kardexCalculator.ts';

export interface Producto {
    id: string;
    codigo: string;
    nombre: string;
}

export interface MovimientoKardex {
    id: string;
    fecha: string;
    tipo_operacion: 'saldo_inicial' | 'entrada' | 'salida' | 'devolucion_compra';
    numero_comprobante?: string;
    cantidad: number;
    costo_unitario: number;
    costo_total: number;
    saldo_cantidad: number;
    saldo_costo_unitario: number;
    saldo_costo_total: number;
}

interface Props {
    empresaId: string;
    periodoDefault?: string;
    productos: Producto[];
    apiBaseUrl?: string;
}

export default function KardexView({
    empresaId,
    periodoDefault = '2026-12',
    productos = [],
    apiBaseUrl = API_BASE_URL,
}: Props) {
    const [productoSeleccionado, setProductoSeleccionado] = useState<string>(productos[0]?.id || '');
    const [periodo, setPeriodo] = useState(periodoDefault);
    const [movimientos, setMovimientos] = useState<MovimientoKardex[]>([]);
    const [cargando, setCargando] = useState(false);

    // Modal para nuevo movimiento
    const [modalAbierto, setModalAbierto] = useState(false);
    const [tipoOp, setTipoOp] = useState<'entrada' | 'salida' | 'devolucion_compra' | 'saldo_inicial'>('entrada');
    const [fechaOp, setFechaOp] = useState(new Date().toISOString().split('T')[0]);
    const [comprobanteOp, setComprobanteOp] = useState('');
    const [cantOp, setCantOp] = useState('');
    const [costoUnitOp, setCostoUnitOp] = useState('');
    const [guardando, setGuardando] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const cargarMovimientos = async () => {
        if (!productoSeleccionado || !empresaId) return;
        setCargando(true);
        try {
            const url = `${apiBaseUrl}/inventario/movimientos?empresaId=${empresaId}&productoId=${productoSeleccionado}&periodo=${periodo}`;
            const res = await fetch(url, { headers: await authHeaders() });
            const data = await res.json();
            if (res.ok) {
                setMovimientos(data.data || []);
            }
        } catch (e) {
            console.error('Error cargando kárdex:', e);
        } finally {
            setCargando(false);
        }
    };

    // "Nuevo registro" llega con ?nuevo=1 para abrir el formulario directo
    useEffect(() => {
        if (new URLSearchParams(window.location.search).has('nuevo')) setModalAbierto(true);
    }, []);

    useEffect(() => {
        cargarMovimientos();
    }, [productoSeleccionado, periodo]);

    const handleGuardarMovimiento = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg(null);
        setGuardando(true);

        try {
            const res = await fetch(`${apiBaseUrl}/inventario/movimientos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
                body: JSON.stringify({
                    empresaId,
                    productoId: productoSeleccionado,
                    fecha: fechaOp,
                    periodo,
                    tipo: tipoOp,
                    numeroComprobante: comprobanteOp || undefined,
                    cantidad: parseFloat(cantOp),
                    costoUnitarioCompra: tipoOp !== 'salida' ? parseFloat(costoUnitOp) : undefined,
                }),
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.message || 'Error al registrar movimiento');

            setModalAbierto(false);
            setCantOp('');
            setCostoUnitOp('');
            setComprobanteOp('');
            await cargarMovimientos();
        } catch (err: any) {
            setErrorMsg(mensajeDeError(err));
        } finally {
            setGuardando(false);
        }
    };

    const ultSaldo = movimientos[movimientos.length - 1];

    // Vista previa con el mismo cálculo que usa el servidor
    const previa = (() => {
        const cantidad = parseFloat(cantOp);
        if (!cantidad) return null;
        try {
            return calcularPromedioPonderado(
                {
                    cantidad: Number(ultSaldo?.saldo_cantidad) || 0,
                    costoUnitario: Number(ultSaldo?.saldo_costo_unitario) || 0,
                    costoTotal: Number(ultSaldo?.saldo_costo_total) || 0,
                },
                { tipo: tipoOp, cantidad, costoUnitarioCompra: parseFloat(costoUnitOp) || 0 } as any
            );
        } catch (e: any) {
            return { error: e.message as string };
        }
    })();

    return (
        <div className="space-y-6">
            {/* Barra superior con selector de producto y acciones */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">Producto:</label>
                    <select
                        value={productoSeleccionado}
                        onChange={(e) => setProductoSeleccionado(e.target.value)}
                        className="text-sm font-semibold text-slate-800 rounded-lg border border-slate-300 px-3 py-1.5 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    >
                        {productos.map((p) => (
                            <option key={p.id} value={p.id}>
                                {p.codigo} — {p.nombre}
                            </option>
                        ))}
                    </select>

                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider ml-2">Periodo:</label>
                    <input
                        type="text"
                        value={periodo}
                        onChange={(e) => setPeriodo(e.target.value)}
                        placeholder="2026-12"
                        className="text-sm rounded-lg border border-slate-300 px-3 py-1.5 w-28 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                </div>

                <div className="flex items-center gap-3">
                    <button
                        onClick={() => setModalAbierto(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-all"
                    >
                        + Nuevo Movimiento (Kárdex)
                    </button>
                </div>
            </div>

            {/* Resumen de Existencia y Costo Promedio actual */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <p className="text-xs font-medium text-slate-500">Existencias Actuales</p>
                    <p className="text-2xl font-bold text-slate-800 font-mono mt-1">
                        {ultSaldo ? ultSaldo.saldo_cantidad : 0} <span className="text-sm font-normal text-slate-400">unidades</span>
                    </p>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <p className="text-xs font-medium text-slate-500">Costo Promedio Ponderado</p>
                    <p className="text-2xl font-bold text-emerald-600 font-mono mt-1">
                        ${ultSaldo ? Number(ultSaldo.saldo_costo_unitario).toFixed(2) : '0.00'}
                    </p>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <p className="text-xs font-medium text-slate-500">Valor Total en Existencia</p>
                    <p className="text-2xl font-bold text-slate-800 font-mono mt-1">
                        ${ultSaldo ? Number(ultSaldo.saldo_costo_total).toFixed(2) : '0.00'}
                    </p>
                </div>
            </div>

            {/* Tabla Kárdex Promedio Ponderado con formato Carchi */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-800">
                        Kárdex de Mercaderías — Método Promedio Ponderado (USD)
                    </h3>
                    <span className="text-xs text-slate-400">Reglas: Compras recalcula costo; Ventas salen al promedio anterior</span>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                        <thead>
                            <tr className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200">
                                <th rowSpan={2} className="py-2.5 px-3 border-r border-slate-200">Fecha</th>
                                <th rowSpan={2} className="py-2.5 px-3 border-r border-slate-200">Detalle / Operación</th>
                                <th rowSpan={2} className="py-2.5 px-3 border-r border-slate-200">Comprobante</th>
                                <th colSpan={3} className="py-1.5 px-3 text-center border-r border-slate-200 bg-emerald-50 text-emerald-800">
                                    ENTRADAS (Compras)
                                </th>
                                <th colSpan={3} className="py-1.5 px-3 text-center border-r border-slate-200 bg-amber-50 text-amber-800">
                                    SALIDAS (Ventas)
                                </th>
                                <th colSpan={3} className="py-1.5 px-3 text-center bg-sky-50 text-sky-800">
                                    SALDOS (Existencias)
                                </th>
                            </tr>
                            <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                                <th className="py-1.5 px-2 text-right">Cant.</th>
                                <th className="py-1.5 px-2 text-right">Costo U.</th>
                                <th className="py-1.5 px-2 text-right border-r border-slate-200">Total</th>
                                <th className="py-1.5 px-2 text-right">Cant.</th>
                                <th className="py-1.5 px-2 text-right">Costo U.</th>
                                <th className="py-1.5 px-2 text-right border-r border-slate-200">Total</th>
                                <th className="py-1.5 px-2 text-right">Cant.</th>
                                <th className="py-1.5 px-2 text-right">Costo Prom.</th>
                                <th className="py-1.5 px-2 text-right">Total</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono">
                            {movimientos.length === 0 ? (
                                <tr>
                                    <td colSpan={12} className="py-8 text-center text-slate-400 font-sans">
                                        No hay movimientos registrados para este producto y periodo.
                                    </td>
                                </tr>
                            ) : (
                                movimientos.map((m) => {
                                    const esEntrada = m.tipo_operacion === 'entrada' || m.tipo_operacion === 'saldo_inicial';
                                    const esSalida = m.tipo_operacion === 'salida' || m.tipo_operacion === 'devolucion_compra';

                                    return (
                                        <tr key={m.id} className="hover:bg-slate-50/70">
                                            <td className="py-2 px-3 text-slate-600 font-sans">{m.fecha}</td>
                                            <td className="py-2 px-3 font-sans capitalize font-medium text-slate-800">
                                                {m.tipo_operacion.replace('_', ' ')}
                                            </td>
                                            <td className="py-2 px-3 text-slate-500 font-sans">{m.numero_comprobante || '—'}</td>

                                            {/* ENTRADAS */}
                                            <td className="py-2 px-2 text-right text-slate-700">
                                                {esEntrada ? m.cantidad : ''}
                                            </td>
                                            <td className="py-2 px-2 text-right text-slate-700">
                                                {esEntrada ? `$${Number(m.costo_unitario).toFixed(2)}` : ''}
                                            </td>
                                            <td className="py-2 px-2 text-right text-slate-900 font-semibold border-r border-slate-200">
                                                {esEntrada ? `$${Number(m.costo_total).toFixed(2)}` : ''}
                                            </td>

                                            {/* SALIDAS */}
                                            <td className="py-2 px-2 text-right text-amber-700">
                                                {esSalida ? m.cantidad : ''}
                                            </td>
                                            <td className="py-2 px-2 text-right text-amber-700">
                                                {esSalida ? `$${Number(m.costo_unitario).toFixed(2)}` : ''}
                                            </td>
                                            <td className="py-2 px-2 text-right text-amber-900 font-semibold border-r border-slate-200">
                                                {esSalida ? `$${Number(m.costo_total).toFixed(2)}` : ''}
                                            </td>

                                            {/* SALDOS */}
                                            <td className="py-2 px-2 text-right text-sky-900 font-bold bg-sky-50/30">
                                                {m.saldo_cantidad}
                                            </td>
                                            <td className="py-2 px-2 text-right text-sky-800 font-bold bg-sky-50/30">
                                                ${Number(m.saldo_costo_unitario).toFixed(2)}
                                            </td>
                                            <td className="py-2 px-2 text-right text-slate-900 font-bold bg-sky-50/40">
                                                ${Number(m.saldo_costo_total).toFixed(2)}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Modal para registrar nuevo movimiento */}
            {modalAbierto && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                            <h3 className="text-base font-bold text-slate-800">Registrar Movimiento en Kárdex</h3>
                            <button onClick={() => setModalAbierto(false)} className="text-slate-400 hover:text-slate-600">
                                ✕
                            </button>
                        </div>

                        {errorMsg && (
                            <div className="p-3 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold border border-rose-200">
                                {errorMsg}
                            </div>
                        )}

                        <form onSubmit={handleGuardarMovimiento} className="space-y-4 text-xs">
                            <div>
                                <label className="block font-semibold text-slate-600 mb-1">Tipo de Operación</label>
                                <select
                                    value={tipoOp}
                                    onChange={(e) => setTipoOp(e.target.value as any)}
                                    className="w-full rounded-lg border border-slate-300 p-2 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                                >
                                    <option value="entrada">Compra (Entrada)</option>
                                    <option value="salida">Venta (Salida)</option>
                                    <option value="devolucion_compra">Devolución en compra</option>
                                    <option value="saldo_inicial">Saldo inicial</option>
                                </select>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Fecha</label>
                                    <input
                                        type="date"
                                        value={fechaOp}
                                        onChange={(e) => setFechaOp(e.target.value)}
                                        required
                                        className="w-full rounded-lg border border-slate-300 p-2 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">N.º Comprobante</label>
                                    <input
                                        type="text"
                                        value={comprobanteOp}
                                        onChange={(e) => setComprobanteOp(e.target.value)}
                                        placeholder="Ej. Factura 001"
                                        className="w-full rounded-lg border border-slate-300 p-2 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Cantidad (Unidades)</label>
                                    <input
                                        type="number"
                                        step="1"
                                        min="1"
                                        value={cantOp}
                                        onChange={(e) => setCantOp(e.target.value)}
                                        required
                                        className="w-full rounded-lg border border-slate-300 p-2 font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">
                                        {tipoOp === 'salida' ? 'Costo Promedio (Automático)' : 'Costo Unitario Compra ($)'}
                                    </label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        disabled={tipoOp === 'salida'}
                                        value={tipoOp === 'salida' ? ultSaldo?.saldo_costo_unitario || 0 : costoUnitOp}
                                        onChange={(e) => setCostoUnitOp(e.target.value)}
                                        required={tipoOp !== 'salida'}
                                        className={`w-full rounded-lg border border-slate-300 p-2 font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-none ${
                                            tipoOp === 'salida' ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : ''
                                        }`}
                                    />
                                </div>
                            </div>

                            <div aria-live="polite" className="rounded-lg border border-slate-200 p-3 space-y-2">
                                <p className="font-semibold text-slate-700 text-sm">Así quedará el saldo</p>
                                <div className="grid grid-cols-2 gap-2">
                                    <div className="rounded-lg bg-slate-50 p-2.5">
                                        <p className="text-slate-500">Hoy</p>
                                        <p className="text-base font-bold text-slate-900">{Number(ultSaldo?.saldo_cantidad) || 0} u</p>
                                        <p className="text-slate-600">a ${(Number(ultSaldo?.saldo_costo_unitario) || 0).toFixed(2)} c/u</p>
                                    </div>
                                    <div className={`rounded-lg p-2.5 ${previa && !('error' in previa) ? 'bg-blue-50 ring-2 ring-blue-700' : 'bg-slate-50'}`}>
                                        <p className="text-slate-500">Después</p>
                                        <p className="text-base font-bold text-slate-900">{previa && !('error' in previa) ? previa.saldoCantidad : '—'} u</p>
                                        <p className="text-slate-600">a ${previa && !('error' in previa) ? previa.saldoCostoUnitario.toFixed(2) : '—'} c/u</p>
                                    </div>
                                </div>
                                {previa && 'error' in previa && (
                                    <p role="alert" className="text-rose-700 font-semibold">{previa.error}</p>
                                )}
                            </div>

                            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setModalAbierto(false)}
                                    className="px-4 py-2 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 font-medium"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={guardando || !!(previa && 'error' in previa)}
                                    className="px-5 py-2 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition-all"
                                >
                                    {guardando ? 'Calculando y Guardando...' : 'Confirmar Movimiento'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

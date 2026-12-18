// Payments data from Supabase and mock data

import { supabase } from '@/lib/supabase/client'
import {
  fechaVencimientoDesdeExpiresAt,
  mensajeGiftCardExpiradaLovable,
  MSG_FOLIO_ANULADO_LOVABLE,
  verificarFolioEnLovable,
} from '@/lib/data/gift-card-lovable-verify'
import { esRegistroVipPass } from '@/lib/data/gift-cards'

export interface Pago {
  id: string
  citaId: string
  clienteId: string | null
  clienteNombre: string
  monto: number
  metodoPago: "efectivo" | "tarjeta" | "transferencia" | "otro"
  estado: "pendiente" | "completado" | "reembolsado" | "cancelado"
  fecha: string
  hora: string
  sucursalId: string
  empleadoId: string | null
  empleadoNombre: string
  servicios: string[]
  notas?: string
  referencia?: string
  // Campos de detalle de caja
  subtotal?: number
  descuentoMonto?: number
  descuentoTipo?: string
  descuentoCodigo?: string
  propina?: number
  montoEfectivo?: number
  montoTarjeta?: number
  giftCardCodigo?: string
  /** Si es true, el cobro se muestra pero no suma en totales de caja/reportes. */
  excluirDeTotales?: boolean
  /** Venta de saldo inicial de GC vendida en luna27.mx (Lovable), registrada en sucursal. */
  ventaSaldoGcEnLinea?: boolean
}

/** Texto guardado en GC/Pagos al activar un folio ya cobrado en luna27.mx (no es cobro en mostrador). */
export const METODO_PAGO_REGISTRO_GC_TIENDA_EN_LINEA = 'Tienda en línea (luna27.mx)' as const

/** Cobros que deben incluirse en totales de ingresos y caja. */
export function cuentaEnTotales(p: Pick<Pago, 'excluirDeTotales'>): boolean {
  return !p.excluirDeTotales
}

/** Registro en Cobros de activación de GC vendida en luna27.mx (no es ingreso de caja del día). */
export function cobroVentaSaldoGcEsTiendaEnLinea(
  p: Pago,
  origenGiftCard?: string | null,
): boolean {
  if (!esVentaSaldoGiftCard(p)) return false
  if (p.ventaSaldoGcEnLinea) return true
  if (origenGiftCard === 'en_linea') return true
  if (p.excluirDeTotales) return true
  const svc = (p.servicios ?? []).join(' ')
  const notas = p.notas ?? ''
  if (svc.includes('(tienda en línea)')) return true
  if (/luna27\.mx/i.test(notas)) return true
  if (/activación gc tienda en línea/i.test(notas)) return true
  if (/tienda en línea/i.test(notas) && /gift card/i.test(notas)) return true
  return false
}

/** Ingresos que suman al resumen del día en Pagos (sidebar). */
export function pagoIngresaEnTotalResumenDia(p: Pago): boolean {
  if (p.estado !== 'completado') return false
  if (cobroVentaSaldoGcEsTiendaEnLinea(p)) return false
  return cuentaEnTotales(p)
}

export function pagosCompletadosParaTotales(pagos: Pago[]): Pago[] {
  return pagos.filter(p => pagoIngresaEnTotalResumenDia(p))
}

/** Monto por canal para corte de caja y reportes (pago mixto sin duplicar el total). */
export type DistribucionPagoMetodos = {
  efectivo: number
  tarjeta: number
  transferencia: number
  otro: number
}

/**
 * Reparte el monto de un cobro entre efectivo / tarjeta / transferencia / otro.
 * Si existen `montoEfectivo` o `montoTarjeta`, se usan como desglose y el resto del `monto`
 * va a transferencia u "otro" según `metodoPago`.
 */
export function distribuirMontoPago(
  p: Pick<Pago, "monto" | "metodoPago" | "montoEfectivo" | "montoTarjeta">,
): DistribucionPagoMetodos {
  const monto = Number(p.monto) || 0
  const efStored = Number(p.montoEfectivo) || 0
  const tarStored = Number(p.montoTarjeta) || 0
  const metodo = (p.metodoPago || "otro") as string

  if (efStored > 0 || tarStored > 0) {
    const remainder = Math.max(0, monto - efStored - tarStored)
    let transferencia = 0
    let otro = 0
    if (metodo === "transferencia") transferencia = remainder
    else if (remainder > 0.009) otro = remainder
    return { efectivo: efStored, tarjeta: tarStored, transferencia, otro }
  }

  switch (metodo) {
    case "efectivo":
      return { efectivo: monto, tarjeta: 0, transferencia: 0, otro: 0 }
    case "tarjeta":
      return { efectivo: 0, tarjeta: monto, transferencia: 0, otro: 0 }
    case "transferencia":
      return { efectivo: 0, tarjeta: 0, transferencia: monto, otro: 0 }
    default:
      return { efectivo: 0, tarjeta: 0, transferencia: 0, otro: monto }
  }
}

/** Etiqueta legible para UI (ej. "Efectivo + Tarjeta") según el desglose real del cobro. */
export function etiquetaMetodosPago(p: Pago): string {
  if (p.ventaSaldoGcEnLinea) return "Tienda en línea"
  if (p.descuentoTipo === "cortesia") return "Cortesía"
  // VIP Pass con monto $0 (cubrió 100 % del servicio)
  if (p.descuentoTipo === "vip_pass" && (Number(p.monto) || 0) <= 0.009) return "VIP Pass"
  const d = distribuirMontoPago(p)
  const parts: string[] = []
  if (d.efectivo > 0.009) parts.push("Efectivo")
  if (d.tarjeta > 0.009) parts.push("Tarjeta")
  if (d.transferencia > 0.009) parts.push("Transferencia")
  if (d.otro > 0.009) {
    if (p.descuentoTipo === "vip_pass") parts.push("VIP Pass")
    else if (p.giftCardCodigo || p.descuentoTipo === "gift_card") parts.push("Gift Card")
    else parts.push("Otro")
  }
  if (parts.length >= 2) return parts.join(" + ")
  if (parts.length === 1) return parts[0]
  const labels: Record<string, string> = {
    efectivo: "Efectivo",
    tarjeta: "Tarjeta",
    transferencia: "Transferencia",
    otro: "Otro",
  }
  const k = (p.metodoPago || "").toLowerCase()
  return labels[k] ?? p.metodoPago ?? "—"
}

/** Si conviene persistir como mixto efectivo+tarjeta en BD (`metodo_pago = otro` + montos separados). */
export function debePersistirMetodoMixtoEfectivoTarjeta(montoEfectivo?: number, montoTarjeta?: number): boolean {
  const ef = Number(montoEfectivo) || 0
  const tar = Number(montoTarjeta) || 0
  return ef > 0.009 && tar > 0.009
}

/** Valores del selector al editar un cobro (mixto ≠ `otro` de BD: en BD el mixto se guarda como `metodo_pago = otro`). */
export type MetodoPagoEdicionUI =
  | 'efectivo'
  | 'tarjeta'
  | 'transferencia'
  | 'mixto'
  | 'gift_card'
  | 'vip_pass'
  | 'otro'
  | 'cortesia'

const ROUND2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

/** Valores iniciales de desglose al cambiar el método en el formulario (total = monto del cobro). */
export function sincronizarMontosDesgloseParaMetodoUI(
  montoTotal: number,
  metodoUI: MetodoPagoEdicionUI,
): { monto_efectivo: number; monto_tarjeta: number } {
  const m = ROUND2(montoTotal)
  switch (metodoUI) {
    case 'efectivo':
      return { monto_efectivo: m, monto_tarjeta: 0 }
    case 'tarjeta':
      return { monto_efectivo: 0, monto_tarjeta: m }
    case 'transferencia':
    case 'gift_card':
    case 'vip_pass':
    case 'otro':
    case 'cortesia':
      return { monto_efectivo: 0, monto_tarjeta: 0 }
    case 'mixto':
      return { monto_efectivo: m, monto_tarjeta: 0 }
    default:
      return { monto_efectivo: 0, monto_tarjeta: 0 }
  }
}

/**
 * Garantiza consistencia entre `metodo_pago`, `monto_efectivo` y `monto_tarjeta` antes de persistir en Supabase.
 * Transferencia: montos en 0; el total del cobro sigue en `pagos.monto`. Mixto en BD → `otro` + dos montos.
 */
export function normalizarMetodoYMontosPago(params: {
  montoTotal: number
  metodoUI: MetodoPagoEdicionUI
  montoEfectivoInput: number
  montoTarjetaInput: number
}):
  | { ok: true; metodo_pago: Pago['metodoPago']; monto_efectivo: number; monto_tarjeta: number }
  | { ok: false; error: string } {
  const total = ROUND2(params.montoTotal)
  const efIn = ROUND2(params.montoEfectivoInput)
  const tarIn = ROUND2(params.montoTarjetaInput)
  const tol = 0.02

  switch (params.metodoUI) {
    case 'efectivo':
      return { ok: true, metodo_pago: 'efectivo', monto_efectivo: total, monto_tarjeta: 0 }
    case 'tarjeta':
      return { ok: true, metodo_pago: 'tarjeta', monto_efectivo: 0, monto_tarjeta: total }
    case 'transferencia':
      return { ok: true, metodo_pago: 'transferencia', monto_efectivo: 0, monto_tarjeta: 0 }
    case 'mixto': {
      if (Math.abs(efIn + tarIn - total) > tol) {
        return {
          ok: false,
          error: `La suma de efectivo y tarjeta debe coincidir con el total (${total.toFixed(2)}).`,
        }
      }
      if (efIn <= 0.009 || tarIn <= 0.009) {
        return { ok: false, error: 'En pago mixto, ingresa monto mayor a cero en efectivo y en tarjeta.' }
      }
      return { ok: true, metodo_pago: 'otro', monto_efectivo: efIn, monto_tarjeta: tarIn }
    }
    case 'otro':
      return { ok: true, metodo_pago: 'otro', monto_efectivo: 0, monto_tarjeta: 0 }
    case 'gift_card':
      return { ok: true, metodo_pago: 'otro', monto_efectivo: 0, monto_tarjeta: 0 }
    case 'vip_pass':
      return { ok: true, metodo_pago: 'otro', monto_efectivo: 0, monto_tarjeta: 0 }
    case 'cortesia':
      return { ok: true, metodo_pago: 'otro', monto_efectivo: 0, monto_tarjeta: 0 }
    default:
      return { ok: false, error: 'Método de pago no válido' }
  }
}

/** Mapea un pago cargado al valor del `<select>` de edición (mixto explícito si hay desglose efectivo+tarjeta). */
export function metodoPagoAParaEdicionUI(p: Pick<Pago, 'metodoPago' | 'montoEfectivo' | 'montoTarjeta' | 'giftCardCodigo'> & { descuentoTipo?: string }): MetodoPagoEdicionUI {
  if (p.descuentoTipo === "cortesia") return "cortesia"
  if (p.descuentoTipo === "vip_pass") return "vip_pass"
  if (debePersistirMetodoMixtoEfectivoTarjeta(p.montoEfectivo, p.montoTarjeta)) return 'mixto'
  if (p.giftCardCodigo) return 'gift_card'
  const m = (p.metodoPago || 'efectivo') as MetodoPagoEdicionUI
  if (m === 'efectivo' || m === 'tarjeta' || m === 'transferencia' || m === 'otro') return m
  return 'otro'
}

// ─── Tipos auxiliares de Caja ───────────────────────────────────────────────

export interface PromocionValidada {
  id: string
  nombre: string
  tipo: 'porcentaje' | 'monto_fijo'
  valor: number
  codigo: string
}

export interface GiftCardValidada {
  id: string
  codigo: string
  saldoActual: number
}

export interface RegistrarPagoParams {
  citaId: string | null   // null = venta directa sin cita (punto de venta)
  clienteId: string
  empleadoId: string | null  // null = venta directa sin empleado asignado
  sucursalId: string
  servicioNombre: string
  subtotal: number
  descuentoMonto: number
  descuentoTipo?: string
  descuentoCodigo?: string
  descuentoGcId?: string    // ID de la gift card usada como descuento (evita búsqueda por código)
  propina: number
  total: number
  metodoPago: 'efectivo' | 'tarjeta' | 'transferencia' | 'otro'
  montoEfectivo?: number
  montoTarjeta?: number
  montoGiftCard?: number
  giftCardId?: string       // ID de la gift card usada para descontar saldo
  giftCardCodigo?: string   // Código/folio de la GC o VIP Pass usado como pago
  clienteNombre?: string    // Nombre del cliente que canjea (para historial de GC)
  referencia?: string       // Referencia de transferencia
  notas?: string
}

// ─── Tipo para historial de cliente ────────────────────────────────────────
export interface HistorialCliente {
  id: string
  fecha: string
  hora: string
  servicios: string[]
  monto: number
  metodoPago: string
}

// ─── Tipo para resumen de caja diario ──────────────────────────────────────
export interface ResumenCajaDiario {
  fecha: string
  totalVentas: number
  cantidadTransacciones: number
  ticketPromedio: number
  totalPropinas: number
  totalDescuentos: number
  porMetodo: {
    efectivo: number
    tarjeta: number
    transferencia: number
    otro: number
  }
  porMetodoCantidad: {
    efectivo: number
    tarjeta: number
    transferencia: number
    otro: number
  }
}

export const MOCK_PAGOS: Pago[] = [
  {
    id: "1",
    citaId: "1",
    clienteId: "1",
    clienteNombre: "Ana García",
    monto: 850,
    metodoPago: "tarjeta",
    estado: "completado",
    fecha: "2024-01-18",
    hora: "11:00",
    sucursalId: "1",
    empleadoId: "1",
    empleadoNombre: "María González",
    servicios: ["Masaje Relajante"],
    referencia: "TXN-2024-001",
  },
  {
    id: "2",
    citaId: "2",
    clienteId: "2",
    clienteNombre: "Carlos López",
    monto: 650,
    metodoPago: "efectivo",
    estado: "completado",
    fecha: "2024-01-18",
    hora: "12:15",
    sucursalId: "1",
    empleadoId: "2",
    empleadoNombre: "Laura Martínez",
    servicios: ["Facial Hidratante"],
  },
  {
    id: "3",
    citaId: "3",
    clienteId: "3",
    clienteNombre: "Sofia Martínez",
    monto: 750,
    metodoPago: "tarjeta",
    estado: "pendiente",
    fecha: "2024-01-18",
    hora: "14:30",
    sucursalId: "1",
    empleadoId: "3",
    empleadoNombre: "Carmen López",
    servicios: ["Manicure & Pedicure"],
  },
  {
    id: "4",
    citaId: "4",
    clienteId: "4",
    clienteNombre: "Roberto Díaz",
    monto: 1200,
    metodoPago: "transferencia",
    estado: "completado",
    fecha: "2024-01-18",
    hora: "16:00",
    sucursalId: "1",
    empleadoId: "1",
    empleadoNombre: "María González",
    servicios: ["Tratamiento Corporal"],
    referencia: "TRANS-2024-045",
  },
  {
    id: "5",
    citaId: "5",
    clienteId: "5",
    clienteNombre: "Laura Hernández",
    monto: 850,
    metodoPago: "tarjeta",
    estado: "completado",
    fecha: "2024-01-17",
    hora: "17:00",
    sucursalId: "1",
    empleadoId: "2",
    empleadoNombre: "Laura Martínez",
    servicios: ["Masaje Relajante"],
    referencia: "TXN-2024-002",
  },
]

export function getPagosByFecha(fecha: string): Pago[] {
  return MOCK_PAGOS.filter((p) => p.fecha === fecha)
}

export function getPagosPendientes(): Pago[] {
  return MOCK_PAGOS.filter((p) => p.estado === "pendiente")
}

const PAGOS_FROM_DB_COLUMNS = `
  id, cita_id, cliente_id, empleado_id, sucursal_id,
  monto, metodo_pago, estado, fecha, hora, servicios,
  notas, referencia, subtotal,
  descuento_monto, descuento_tipo, descuento_codigo,
  propina, monto_efectivo, monto_tarjeta, gift_card_codigo, excluir_de_totales
`

export type PagosKpiStats = {
  ingresosTotales: number
  totalServicios: number
  ticketPromedio: number
}

function mapPagoFromDbRowPlain(pago: any): Pago {
  return {
    id: pago.id,
    citaId: pago.cita_id || '',
    clienteId: pago.cliente_id ?? null,
    clienteNombre: pago.cliente_id ? 'Cliente desconocido' : 'Sin cliente',
    monto: Number(pago.monto) || 0,
    metodoPago: pago.metodo_pago,
    estado: pago.estado,
    fecha: pago.fecha,
    hora: pago.hora || '',
    sucursalId: pago.sucursal_id,
    empleadoId: pago.empleado_id ?? null,
    empleadoNombre: 'Sin empleado',
    servicios: pago.servicios || [],
    notas: pago.notas || undefined,
    referencia: pago.referencia || undefined,
    subtotal: Number(pago.subtotal) || 0,
    descuentoMonto: Number(pago.descuento_monto) || 0,
    descuentoTipo: pago.descuento_tipo || undefined,
    descuentoCodigo: pago.descuento_codigo || undefined,
    propina: Number(pago.propina) || 0,
    montoEfectivo: Number(pago.monto_efectivo) || 0,
    montoTarjeta: Number(pago.monto_tarjeta) || 0,
    giftCardCodigo: pago.gift_card_codigo || undefined,
    excluirDeTotales: Boolean(pago.excluir_de_totales),
  }
}

async function enrichPagosWithNombres(pagos: Pago[]): Promise<Pago[]> {
  if (!pagos.length) return pagos

  const clienteIds = [...new Set(
    pagos.map(p => p.clienteId).filter((id): id is string => Boolean(id)),
  )]
  const empleadoIds = [...new Set(
    pagos.map(p => p.empleadoId).filter((id): id is string => Boolean(id)),
  )]

  const clientesMap = new Map<string, string>()
  const empleadosMap = new Map<string, string>()
  const BATCH = 200

  for (let i = 0; i < clienteIds.length; i += BATCH) {
    const { data } = await supabase
      .from('clientes')
      .select('id, nombre, apellido')
      .in('id', clienteIds.slice(i, i + BATCH))
    for (const c of data ?? []) {
      clientesMap.set(c.id, `${c.nombre} ${c.apellido}`.trim())
    }
  }

  for (let i = 0; i < empleadoIds.length; i += BATCH) {
    const { data } = await supabase
      .from('empleados')
      .select('id, nombre, apellido')
      .in('id', empleadoIds.slice(i, i + BATCH))
    for (const e of data ?? []) {
      empleadosMap.set(e.id, `${e.nombre} ${e.apellido}`.trim())
    }
  }

  return pagos.map(p => ({
    ...p,
    clienteNombre: p.clienteId
      ? (clientesMap.get(p.clienteId) ?? 'Cliente desconocido')
      : 'Sin cliente',
    empleadoNombre: p.empleadoId
      ? (empleadosMap.get(p.empleadoId) ?? 'Sin empleado')
      : 'Sin empleado',
  }))
}

type PagosQueryFilters = {
  sucursalId?: string
  fecha?: string
  fechaDesde?: string
  fechaHasta?: string
}

function applyPagosListFilters<T>(query: T, filters: PagosQueryFilters): T {
  let q = query as any
  if (filters.sucursalId) q = q.eq('sucursal_id', filters.sucursalId)
  if (filters.fecha) q = q.eq('fecha', filters.fecha)
  if (filters.fechaDesde) q = q.gte('fecha', filters.fechaDesde)
  if (filters.fechaHasta) q = q.lte('fecha', filters.fechaHasta)
  return q
}

/** KPIs de reportes sin tope de 1000 filas (count exacto + suma paginada). */
export async function getPagosKpiStatsFromDB(
  sucursalId?: string,
  fecha?: string,
  fechaDesde?: string,
  fechaHasta?: string,
): Promise<PagosKpiStats> {
  const filters: PagosQueryFilters = { sucursalId, fecha, fechaDesde, fechaHasta }
  const empty: PagosKpiStats = { ingresosTotales: 0, totalServicios: 0, ticketPromedio: 0 }

  try {
    let countQuery = applyPagosListFilters(
      supabase
        .from('pagos')
        .select('id', { count: 'exact', head: true })
        .eq('estado', 'completado')
        .or('excluir_de_totales.is.null,excluir_de_totales.eq.false'),
      filters,
    )

    const { count, error: countError } = await countQuery
    if (countError) {
      console.error('Error contando pagos para KPI:', countError)
      return empty
    }

    const totalServicios = count ?? 0
    let ingresosTotales = 0
    const PAGE = 1000
    let offset = 0

    for (;;) {
      let sumQuery = applyPagosListFilters(
        supabase
          .from('pagos')
          .select('monto')
          .eq('estado', 'completado')
          .or('excluir_de_totales.is.null,excluir_de_totales.eq.false')
          .order('id', { ascending: true })
          .range(offset, offset + PAGE - 1),
        filters,
      )

      const { data, error } = await sumQuery
      if (error) {
        console.error('Error sumando ingresos para KPI:', error)
        break
      }

      const chunk = data ?? []
      if (!chunk.length) break

      ingresosTotales += chunk.reduce((s, row) => s + (Number(row.monto) || 0), 0)
      if (chunk.length < PAGE) break
      offset += PAGE
    }

    return {
      ingresosTotales,
      totalServicios,
      ticketPromedio: totalServicios > 0 ? Math.round(ingresosTotales / totalServicios) : 0,
    }
  } catch (error) {
    console.error('Error inesperado en KPI de pagos:', error)
    return empty
  }
}

/** PostgREST limita ~1000 filas por request; paginamos sin joins embebidos (más fiable). */
export async function getPagosFromDB(
  sucursalId?: string,
  fecha?: string,
  fechaDesde?: string,
  fechaHasta?: string,
): Promise<Pago[]> {
  try {
    const filters: PagosQueryFilters = { sucursalId, fecha, fechaDesde, fechaHasta }
    const PAGE = 1000
    const rows: any[] = []
    let offset = 0

    for (;;) {
      let query = applyPagosListFilters(
        supabase
          .from('pagos')
          .select(PAGOS_FROM_DB_COLUMNS)
          .order('fecha', { ascending: false })
          .order('hora', { ascending: false })
          .order('id', { ascending: false })
          .range(offset, offset + PAGE - 1),
        filters,
      )

      const { data, error } = await query

      if (error) {
        console.error('Error obteniendo pagos:', error)
        return []
      }

      const chunk = data ?? []
      if (!chunk.length) break

      rows.push(...chunk)
      if (chunk.length < PAGE) break
      offset += PAGE
    }

    const pagos = rows.map(mapPagoFromDbRowPlain)
    return enrichPagosWithNombres(pagos)
  } catch (error) {
    console.error('Error inesperado obteniendo pagos:', error)
    return []
  }
}

/** Prefijo en `pagos.referencia` para cobros por venta/emisión de gift card. */
export const REFERENCIA_EMISION_GIFT_CARD_PREFIX = 'giftcard_emision:' as const

/** Prefijo en `pagos.referencia` para cobros por recarga de saldo de gift card. */
export const REFERENCIA_RECARGA_GIFT_CARD_PREFIX = 'giftcard_recarga:' as const

export function esReferenciaEmisionGiftCard(referencia?: string | null): boolean {
  return (referencia ?? '').toLowerCase().startsWith(REFERENCIA_EMISION_GIFT_CARD_PREFIX)
}

export function esReferenciaRecargaGiftCard(referencia?: string | null): boolean {
  return (referencia ?? '').toLowerCase().startsWith(REFERENCIA_RECARGA_GIFT_CARD_PREFIX)
}

/** Cobro en `pagos` por venta de saldo inicial al emitir una gift card (no es uso de GC como medio de pago). */
export function esVentaSaldoGiftCard(p: Pick<Pago, 'estado' | 'referencia'>): boolean {
  return p.estado === 'completado' && esReferenciaEmisionGiftCard(p.referencia)
}

/** Cobro en `pagos` por recarga de saldo de una gift card existente. */
export function esRecargaSaldoGiftCard(p: Pick<Pago, 'estado' | 'referencia'>): boolean {
  return p.estado === 'completado' && esReferenciaRecargaGiftCard(p.referencia)
}

/** Venta inicial o recarga de saldo de gift card (ingreso por vender saldo, no uso de GC). */
export function esCobroSaldoGiftCard(p: Pick<Pago, 'estado' | 'referencia'>): boolean {
  return esVentaSaldoGiftCard(p) || esRecargaSaldoGiftCard(p)
}

export function totalizarVentasSaldoGiftCards(pagos: Pago[]): { monto: number; transacciones: number } {
  const lista = pagos.filter(esCobroSaldoGiftCard)
  return {
    monto: lista.reduce((s, p) => s + p.monto, 0),
    transacciones: lista.length,
  }
}

function nuevoIdReferenciaRecargaGiftCard(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/** Extrae el id de `gift_cards` de una `referencia` tipo `giftcard_emision:<id>`. */
export function extraerGiftCardIdDeReferencia(referencia?: string | null): string | null {
  if (!esReferenciaEmisionGiftCard(referencia)) return null
  const id = (referencia ?? '').slice(REFERENCIA_EMISION_GIFT_CARD_PREFIX.length).trim()
  return id || null
}

/**
 * Cobros de venta de saldo de GC con `origen = en_linea` (confirmadas en Lovable):
 * se mantienen visibles en Cobros bajo la sucursal que registró, marcados y fuera del total del día.
 */
export async function aplicarReglasVentasSaldoGcEnLineaEnPagos(pagos: Pago[]): Promise<Pago[]> {
  const giftCardIdPorPagoId = new Map<string, string>()
  for (const p of pagos) {
    if (!esVentaSaldoGiftCard(p)) continue
    const gcId = extraerGiftCardIdDeReferencia(p.referencia)
    if (gcId) giftCardIdPorPagoId.set(p.id, gcId)
  }
  if (giftCardIdPorPagoId.size === 0) return pagos

  const giftCardIds = Array.from(new Set(giftCardIdPorPagoId.values()))
  const { data, error } = await (supabase as any)
    .from('gift_cards')
    .select('id, origen')
    .in('id', giftCardIds)

  const origenPorGcId = new Map<string, string | null>()
  if (!error && data) {
    for (const gc of data as { id: string; origen?: string | null }[]) {
      origenPorGcId.set(gc.id, gc.origen ?? null)
    }
  }

  const actualizacionesDb: { id: string; excluir: boolean }[] = []

  const mapped = pagos.map(p => {
    const gcId = giftCardIdPorPagoId.get(p.id)
    if (!gcId) return p
    const origen = origenPorGcId.get(gcId)
    const esLinea = cobroVentaSaldoGcEsTiendaEnLinea(p, origen)
    if (!esLinea) return p
    if (!p.excluirDeTotales) {
      actualizacionesDb.push({ id: p.id, excluir: true })
    }
    return {
      ...p,
      excluirDeTotales: true,
      ventaSaldoGcEnLinea: origen === 'en_linea' || p.ventaSaldoGcEnLinea || /luna27\.mx/i.test(p.notas ?? ''),
    }
  })

  if (actualizacionesDb.length > 0) {
    void Promise.all(
      actualizacionesDb.map(({ id }) =>
        (supabase as any).from('pagos').update({ excluir_de_totales: true }).eq('id', id),
      ),
    ).catch(err => console.error('[aplicarReglasVentasSaldoGcEnLinea] persist excluir_de_totales:', err))
  }

  return mapped
}

/** @deprecated Usar aplicarReglasVentasSaldoGcEnLineaEnPagos */
export const excluirVentasSaldoGcOnlineDePagos = aplicarReglasVentasSaldoGcEnLineaEnPagos

/** Quita acentos y pasa a minúsculas (ej. «Cortesía», «EFECTIVO»). */
export function textoMetodoPagoNormalizado(raw: string | null | undefined): string {
  if (!raw?.trim()) return ''
  const sinAcentos = raw.normalize('NFD').replace(/\p{M}/gu, '')
  return sinAcentos.toLowerCase().trim()
}

export function esMetodoPagoCortesia(raw: string | null | undefined): boolean {
  return textoMetodoPagoNormalizado(raw) === 'cortesia'
}

/**
 * Registra el cobro de una gift card recién emitida en `pagos` (caja / Cobros).
 * Cortesía o monto ≤ 0 no generan fila de pago.
 */
export async function registrarPagoEmisionGiftCard(params: {
  giftCardId: string
  codigo: string
  monto: number
  sucursalId: string
  clienteId?: string | null
  empleadoId?: string | null
  metodoPagoRaw?: string | null
  fecha: string
  /** Si se omite, se usa la hora actual (emisión nueva). Para sincronización retroactiva usar p.ej. `12:00:00`. */
  hora?: string
  /** Servicio asociado (p. ej. folio tienda en línea) para el texto en cobros. */
  descripcionServicio?: string | null
  /** GC vendida en luna27.mx; el cobro se lista en sucursal pero no suma al total del día. */
  ventaTiendaEnLinea?: boolean
}): Promise<{ success: boolean; skipped?: boolean; pagoId?: string; error?: string }> {
  try {
    const monto = Math.round((Number(params.monto) || 0) * 100) / 100
    const esLinea = params.ventaTiendaEnLinea === true
    const rawNorm = esLinea
      ? textoMetodoPagoNormalizado(METODO_PAGO_REGISTRO_GC_TIENDA_EN_LINEA)
      : textoMetodoPagoNormalizado(params.metodoPagoRaw)
    if (rawNorm === 'cortesia' || monto <= 0) {
      return { success: true, skipped: true }
    }

    let metodoPago: 'efectivo' | 'tarjeta' | 'transferencia' | 'otro' = 'otro'
    let montoEfectivo = 0
    let montoTarjeta = 0

    if (esLinea) {
      metodoPago = 'otro'
    } else if (rawNorm === 'efectivo') {
      metodoPago = 'efectivo'
      montoEfectivo = monto
    } else if (rawNorm === 'tarjeta') {
      metodoPago = 'tarjeta'
      montoTarjeta = monto
    } else if (rawNorm === 'transferencia' || rawNorm.includes('transfer')) {
      metodoPago = 'transferencia'
    } else {
      metodoPago = 'otro'
    }

    const hora = params.hora ?? new Date().toTimeString().slice(0, 8)

    const lineaServicio = params.descripcionServicio?.trim()
    const prefijoTitulo = esLinea ? 'Venta saldo gift card (tienda en línea)' : 'Venta saldo gift card'
    const tituloServicio = lineaServicio
      ? `${prefijoTitulo} · ${lineaServicio} · ${params.codigo}`
      : `${prefijoTitulo} · ${params.codigo}`
    const notasServicio = esLinea
      ? lineaServicio
        ? `Registro activación GC tienda en línea (luna27.mx) · ${lineaServicio} · ${params.codigo} · $${monto.toFixed(2)} MXN`
        : `Registro activación GC tienda en línea (luna27.mx) · ${params.codigo} · $${monto.toFixed(2)} MXN`
      : lineaServicio
        ? `Venta de saldo inicial gift card · ${lineaServicio} · ${params.codigo} · $${monto.toFixed(2)} MXN`
        : `Venta de saldo inicial gift card · ${params.codigo} · $${monto.toFixed(2)} MXN`

    const { data: pagoData, error: pagoError } = await (supabase as any)
      .from('pagos')
      .insert({
        cita_id: null,
        cliente_id: params.clienteId ?? null,
        empleado_id: params.empleadoId ?? null,
        sucursal_id: params.sucursalId,
        monto,
        metodo_pago: metodoPago,
        estado: 'completado',
        fecha: params.fecha,
        hora,
        servicios: [tituloServicio],
        notas: notasServicio,
        referencia: `${REFERENCIA_EMISION_GIFT_CARD_PREFIX}${params.giftCardId}`,
        subtotal: monto,
        descuento_monto: 0,
        propina: 0,
        monto_efectivo: montoEfectivo,
        monto_tarjeta: montoTarjeta,
        excluir_de_totales: esLinea,
      })
      .select('id')
      .single()

    if (pagoError) {
      console.error('Error registrando pago por emisión gift card:', pagoError)
      return { success: false, error: pagoError.message }
    }

    return { success: true, pagoId: pagoData?.id as string | undefined }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error inesperado'
    console.error('registrarPagoEmisionGiftCard:', err)
    return { success: false, error: msg }
  }
}

/**
 * Registra el cobro de una recarga de saldo de gift card en `pagos` (caja / Cobros).
 * Cortesía o monto ≤ 0 no generan fila de pago.
 * Siempre suma al total del día: el cobro ocurre en mostrador, aunque la tarjeta
 * original se haya vendido en tienda en línea.
 */
export async function registrarPagoRecargaGiftCard(params: {
  giftCardId: string
  codigo: string
  monto: number
  sucursalId: string
  clienteId?: string | null
  empleadoId?: string | null
  metodoPagoRaw?: string | null
  fecha: string
  hora?: string
}): Promise<{ success: boolean; skipped?: boolean; pagoId?: string; error?: string }> {
  try {
    const monto = Math.round((Number(params.monto) || 0) * 100) / 100
    const rawNorm = textoMetodoPagoNormalizado(params.metodoPagoRaw)
    if (rawNorm === 'cortesia' || monto <= 0) {
      return { success: true, skipped: true }
    }

    let metodoPago: 'efectivo' | 'tarjeta' | 'transferencia' | 'otro' = 'otro'
    let montoEfectivo = 0
    let montoTarjeta = 0

    if (rawNorm === 'efectivo') {
      metodoPago = 'efectivo'
      montoEfectivo = monto
    } else if (rawNorm === 'tarjeta') {
      metodoPago = 'tarjeta'
      montoTarjeta = monto
    } else if (rawNorm === 'transferencia' || rawNorm.includes('transfer')) {
      metodoPago = 'transferencia'
    } else {
      metodoPago = 'otro'
    }

    const hora = params.hora ?? new Date().toTimeString().slice(0, 8)
    const tituloServicio = `Recarga saldo gift card · ${params.codigo}`
    const notasServicio = `Recarga de saldo gift card · ${params.codigo} · $${monto.toFixed(2)} MXN`
    const referencia = `${REFERENCIA_RECARGA_GIFT_CARD_PREFIX}${params.giftCardId}:${nuevoIdReferenciaRecargaGiftCard()}`

    const { data: pagoData, error: pagoError } = await (supabase as any)
      .from('pagos')
      .insert({
        cita_id: null,
        cliente_id: params.clienteId ?? null,
        empleado_id: params.empleadoId ?? null,
        sucursal_id: params.sucursalId,
        monto,
        metodo_pago: metodoPago,
        estado: 'completado',
        fecha: params.fecha,
        hora,
        servicios: [tituloServicio],
        notas: notasServicio,
        referencia,
        subtotal: monto,
        descuento_monto: 0,
        propina: 0,
        monto_efectivo: montoEfectivo,
        monto_tarjeta: montoTarjeta,
        excluir_de_totales: false,
      })
      .select('id')
      .single()

    if (pagoError) {
      console.error('Error registrando pago por recarga gift card:', pagoError)
      return { success: false, error: pagoError.message }
    }

    return { success: true, pagoId: pagoData?.id as string | undefined }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error inesperado'
    console.error('registrarPagoRecargaGiftCard:', err)
    return { success: false, error: msg }
  }
}

/** Todas las gift_cards visibles para el usuario (paginado; PostgREST limita ~1000 filas por request). */
async function cargarTodasLasGiftCards(opts?: { sucursalId?: string }): Promise<{ rows: any[]; error?: string }> {
  const PAGE = 1000
  let offset = 0
  const rows: any[] = []
  for (;;) {
    let q = (supabase as any)
      .from('gift_cards')
      .select('*')
      .order('created_at', { ascending: false })
      .range(offset, offset + PAGE - 1)
    if (opts?.sucursalId) q = q.eq('sucursal_id', opts.sucursalId)
    const { data, error } = await q
    if (error) return { rows, error: error.message }
    const chunk = data ?? []
    rows.push(...chunk)
    if (chunk.length < PAGE) break
    offset += PAGE
    if (offset > 100_000) break
  }
  return { rows }
}

async function existePagoPorReferenciaEmisionGc(ref: string): Promise<{ exists: boolean; error?: string }> {
  const { data, error } = await (supabase as any).from('pagos').select('id').eq('referencia', ref).limit(1)
  if (error) return { exists: false, error: error.message }
  return { exists: Array.isArray(data) && data.length > 0 }
}

/**
 * Crea filas en `pagos` para gift cards emitidas antes del registro automático de cobros.
 * Respeta cortesía y omite tarjetas que ya tienen `referencia` giftcard_emision:*.
 */
export async function sincronizarPagosEmisionGiftCardsFaltantes(opts?: {
  sucursalId?: string
}): Promise<{ insertados: number; omitidos: number; errores: string[]; tarjetasRevisadas: number }> {
  const errores: string[] = []
  let insertados = 0
  let omitidos = 0

  const fechaFallback = () => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }

  const { rows: gcs, error: loadErr } = await cargarTodasLasGiftCards({ sucursalId: opts?.sucursalId })
  if (loadErr) {
    return { insertados: 0, omitidos: 0, errores: [loadErr], tarjetasRevisadas: 0 }
  }

  for (const gc of gcs) {
    const ref = `${REFERENCIA_EMISION_GIFT_CARD_PREFIX}${gc.id}`
    const ex = await existePagoPorReferenciaEmisionGc(ref)
    if (ex.error) {
      errores.push(`${gc.codigo}: ${ex.error}`)
      continue
    }
    if (ex.exists) {
      omitidos++
      continue
    }

    let fechaIso = typeof gc.fecha_emision === 'string' ? gc.fecha_emision.slice(0, 10) : ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) fechaIso = fechaFallback()

    const pagoRes = await registrarPagoEmisionGiftCard({
      giftCardId: gc.id,
      codigo: gc.codigo,
      monto: Number(gc.monto_inicial),
      sucursalId: gc.sucursal_id,
      clienteId: gc.cliente_id ?? null,
      empleadoId: gc.empleado_emisor_id ?? null,
      metodoPagoRaw: (gc.metodo_pago as string | null | undefined) ?? null,
      fecha: fechaIso,
      hora: '12:00:00',
      ventaTiendaEnLinea: gc.origen === 'en_linea',
    })

    if (pagoRes.skipped) {
      omitidos++
      continue
    }
    if (!pagoRes.success || !pagoRes.pagoId) {
      errores.push(`${gc.codigo}: ${pagoRes.error ?? 'sin detalle'}`)
      continue
    }

    insertados++
    await (supabase as any)
      .from('gift_card_transacciones')
      .update({ venta_id: pagoRes.pagoId })
      .eq('gift_card_id', gc.id)
      .eq('tipo', 'emision')
      .is('venta_id', null)
  }

  return { insertados, omitidos, errores, tarjetasRevisadas: gcs.length }
}

// Calcula el resumen de caja directamente desde los pagos ya cargados (sin extra roundtrip a DB)
export function calcularResumenDesdePagos(pagos: Pago[], fecha: string): ResumenCajaDiario {
  const completados = pagosCompletadosParaTotales(pagos)
  const resumen: ResumenCajaDiario = {
    fecha,
    totalVentas: 0,
    cantidadTransacciones: completados.length,
    ticketPromedio: 0,
    totalPropinas: 0,
    totalDescuentos: 0,
    porMetodo: { efectivo: 0, tarjeta: 0, transferencia: 0, otro: 0 },
    porMetodoCantidad: { efectivo: 0, tarjeta: 0, transferencia: 0, otro: 0 },
  }
  for (const p of completados) {
    const d = distribuirMontoPago(p)
    resumen.totalVentas += p.monto
    resumen.totalPropinas += p.propina ?? 0
    resumen.totalDescuentos += p.descuentoMonto ?? 0
    if (d.efectivo > 0) {
      resumen.porMetodo.efectivo += d.efectivo
      resumen.porMetodoCantidad.efectivo += 1
    }
    if (d.tarjeta > 0) {
      resumen.porMetodo.tarjeta += d.tarjeta
      resumen.porMetodoCantidad.tarjeta += 1
    }
    if (d.transferencia > 0) {
      resumen.porMetodo.transferencia += d.transferencia
      resumen.porMetodoCantidad.transferencia += 1
    }
    if (d.otro > 0) {
      resumen.porMetodo.otro += d.otro
      resumen.porMetodoCantidad.otro += 1
    }
  }
  resumen.ticketPromedio = resumen.cantidadTransacciones > 0
    ? resumen.totalVentas / resumen.cantidadTransacciones
    : 0
  return resumen
}

// Obtener pagos pendientes desde BD
export async function getPagosPendientesFromDB(sucursalId?: string): Promise<Pago[]> {
  try {
    let query = supabase
      .from('pagos')
      .select(`
        *,
        cliente:clientes(nombre, apellido),
        empleado:empleados(nombre, apellido)
      `)
      .eq('estado', 'pendiente')
      .order('fecha', { ascending: false })
      .order('hora', { ascending: false })
    
    if (sucursalId) {
      query = query.eq('sucursal_id', sucursalId)
    }
    
    const { data, error } = await query
    
    if (error) {
      console.error('Error obteniendo pagos pendientes:', error)
      return []
    }
    
    if (!data) return []
    
    return data.map((pago: any) => ({
      id: pago.id,
      citaId: pago.cita_id || '',
      clienteId: pago.cliente_id ?? null,
      clienteNombre: pago.cliente
        ? `${pago.cliente.nombre} ${pago.cliente.apellido}`
        : pago.cliente_id
          ? 'Cliente desconocido'
          : 'Sin cliente',
      monto: Number(pago.monto) || 0,
      metodoPago: pago.metodo_pago,
      estado: pago.estado,
      fecha: pago.fecha,
      hora: pago.hora || '',
      sucursalId: pago.sucursal_id,
      empleadoId: pago.empleado_id ?? null,
      empleadoNombre: pago.empleado ? `${pago.empleado.nombre} ${pago.empleado.apellido}` : 'Sin empleado',
      servicios: pago.servicios || [],
      notas: pago.notas || undefined,
      referencia: pago.referencia || undefined,
    }))
  } catch (error) {
    console.error('Error inesperado obteniendo pagos pendientes:', error)
    return []
  }
}

// ─── Validar cupón/promoción por código ────────────────────────────────────
export async function validarCuponByCode(
  codigo: string
): Promise<{ valido: boolean; promo?: PromocionValidada; error?: string }> {
  try {
    const codigoLimpio = codigo.trim()
    if (!codigoLimpio) return { valido: false, error: 'Ingresa un código de cupón' }

    const hoy = new Date().toISOString().split('T')[0]

    const { data, error } = await supabase
      .from('promociones')
      .select(
        'id, nombre, tipo, valor, codigo_promo, fecha_inicio, fecha_fin, usos_maximos, usos_actuales, activa'
      )
      .ilike('codigo_promo', codigoLimpio)
      .maybeSingle()

    if (error) {
      console.error('validarCuponByCode:', error)
      return { valido: false, error: 'Error al consultar el cupón' }
    }
    if (!data) return { valido: false, error: 'No existe una promoción con ese código' }

    if (!data.codigo_promo || !String(data.codigo_promo).trim()) {
      return { valido: false, error: 'Este descuento no tiene código de cupón asignado' }
    }

    if (!data.activa) return { valido: false, error: 'Esta promoción está desactivada' }

    const ini = data.fecha_inicio as string
    const fin = data.fecha_fin as string
    if (ini && hoy < ini) return { valido: false, error: 'Esta promoción aún no está vigente' }
    if (fin && hoy > fin) return { valido: false, error: 'Esta promoción ya expiró' }

    const max = data.usos_maximos
    const actuales = Number(data.usos_actuales) || 0
    if (max != null && max > 0 && actuales >= max) {
      return { valido: false, error: 'Esta promoción alcanzó el límite de usos' }
    }

    const tipoDb = String(data.tipo || '')
    const esPorcentaje =
      tipoDb === 'porcentaje' ||
      tipoDb === 'descuento_porcentaje' ||
      tipoDb === '2x1'
    const tipo: 'porcentaje' | 'monto_fijo' = esPorcentaje ? 'porcentaje' : 'monto_fijo'
    let valor = Number(data.valor) || 0
    if (tipoDb === '2x1' && valor <= 0) valor = 50

    const codigoReal = String(data.codigo_promo).trim()

    return {
      valido: true,
      promo: {
        id: data.id,
        nombre: data.nombre,
        tipo,
        valor,
        codigo: codigoReal.toUpperCase(),
      },
    }
  } catch (err) {
    return { valido: false, error: 'Error al consultar el cupón' }
  }
}

/** Suma 1 a `usos_actuales` tras cobrar con cupón. Intenta RPC atómica y hace fallback si no existe. */
async function incrementPromoUsosPorCodigo(codigo: string): Promise<void> {
  const c = codigo.trim()
  if (!c) return

  const { error: rpcErr } = await supabase.rpc('increment_promo_usos', { p_codigo: c })
  if (!rpcErr) return

  console.warn(
    'increment_promo_usos RPC no disponible o falló; actualización directa:',
    rpcErr.message
  )

  const { data: rows } = await supabase
    .from('promociones')
    .select('id, usos_actuales')
    .ilike('codigo_promo', c)
    .limit(1)

  const row = Array.isArray(rows) ? rows[0] : null
  if (!row?.id) return

  await supabase
    .from('promociones')
    .update({
      usos_actuales: (Number(row.usos_actuales) || 0) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq('id', row.id)
}

// ─── Validar gift card por código ──────────────────────────────────────────
export async function validarGiftCard(
  codigo: string
): Promise<{ valida: boolean; gc?: GiftCardValidada; error?: string }> {
  try {
    const codigoLimpio = codigo.trim()
    console.log('validarGiftCard ejecutada:', codigoLimpio)
    if (!codigoLimpio) return { valida: false, error: 'Ingresa un código de gift card' }

    // ilike = búsqueda case-insensitive; evita que códigos con minúsculas fallen
    // .limit(1) en lugar de .single() para no lanzar error cuando no existe
    const { data, error } = await (supabase as any)
      .from('gift_cards')
      .select('id, codigo, saldo_actual, estado, fecha_vencimiento, origen, tipo')
      .ilike('codigo', codigoLimpio)
      .limit(1)

    if (error) {
      console.error('Error consultando gift card:', error)
      return { valida: false, error: 'Error al consultar la gift card' }
    }

    const row = Array.isArray(data) ? data[0] : null
    if (!row) return { valida: false, error: 'Gift card no encontrada' }

    const esVip = esRegistroVipPass({ tipo: row.tipo, codigo: row.codigo })

    if (row.estado === 'pendiente') {
      if (Number(row.saldo_actual) > 0) {
        const hoyISO = new Date().toISOString().split('T')[0]
        const { error: updateError } = await supabase
          .from('gift_cards')
          .update({ estado: 'activa', fecha_activacion: hoyISO })
          .eq('id', row.id)
        if (updateError) {
          console.error('Error activando gift card:', updateError)
          return { valida: false, error: `Error al activar gift card: ${updateError.message}` }
        }
        row.estado = 'activa'
      } else {
        return { valida: false, error: 'Gift card pendiente de activación sin saldo' }
      }
    }
    if (row.estado === 'cancelada') return { valida: false, error: 'Gift card cancelada' }
    if (row.estado === 'expirada')  return { valida: false, error: 'Gift card expirada' }
    if (row.estado === 'agotada')   return { valida: false, error: 'Gift card sin saldo disponible' }

    // GC de tienda en línea: reconsultar Lovable (fuente de vigencia de Promos Especiales).
    // Si Lovable no responde, se usa la fecha_vencimiento local como fallback.
    // VIP Pass: un error/reason inesperado nunca bloquea el cobro.
    if (row.origen === 'en_linea') {
      const lovable = await verificarFolioEnLovable(row.codigo)
      if (lovable.outcome === 'voided') {
        return { valida: false, error: MSG_FOLIO_ANULADO_LOVABLE }
      }
      if (lovable.outcome === 'expired') {
        const fecha = fechaVencimientoDesdeExpiresAt(lovable.giftcard.expires_at)
        const patch: Record<string, unknown> = { estado: 'expirada' }
        if (fecha) patch.fecha_vencimiento = fecha
        await (supabase as any).from('gift_cards').update(patch).eq('id', row.id)
        return {
          valida: false,
          error: mensajeGiftCardExpiradaLovable(lovable.giftcard.expires_at),
        }
      }
      if (lovable.outcome === 'found') {
        const fecha = fechaVencimientoDesdeExpiresAt(lovable.giftcard.expires_at)
        if (fecha && fecha !== row.fecha_vencimiento) {
          await (supabase as any)
            .from('gift_cards')
            .update({ fecha_vencimiento: fecha })
            .eq('id', row.id)
          row.fecha_vencimiento = fecha
        }
      } else if (esVip && (lovable.outcome === 'fetch_failed' || lovable.outcome === 'not_found')) {
        console.warn(
          '[validarGiftCard] Lovable no disponible/inesperado para VIP Pass; se continúa con datos locales',
          lovable,
        )
      }
    }

    // Verificar vencimiento por fecha aunque el estado no sea 'expirada' aún
    if (row.fecha_vencimiento) {
      const hoy = new Date()
      hoy.setHours(0, 0, 0, 0)
      const vence = new Date(row.fecha_vencimiento + 'T00:00:00')
      if (vence < hoy) {
        await (supabase as any)
          .from('gift_cards')
          .update({ estado: 'expirada' })
          .eq('id', row.id)
        return {
          valida: false,
          error: mensajeGiftCardExpiradaLovable(row.fecha_vencimiento),
        }
      }
    }

    if (Number(row.saldo_actual) <= 0) return { valida: false, error: 'Gift card sin saldo disponible' }

    return {
      valida: true,
      gc: { id: row.id, codigo: row.codigo, saldoActual: Number(row.saldo_actual) },
    }
  } catch (err) {
    return { valida: false, error: 'Error al consultar la gift card' }
  }
}

// ─── Registrar pago completo desde Caja ───────────────────────────────────
export async function registrarPago(
  params: RegistrarPagoParams
): Promise<{ success: boolean; pagoId?: string; error?: string }> {
  try {
    const now = new Date()
    // Usar fecha local para que pagos después de las 6 PM no queden en el día siguiente (UTC)
    const fecha = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
    const hora = now.toTimeString().slice(0, 8)

    const efGuardar = Math.min(Math.round((Number(params.montoEfectivo) || 0) * 100) / 100, params.total)
    const tarGuardar = Math.min(Math.round((Number(params.montoTarjeta) || 0) * 100) / 100, params.total)
    /** No usar solo el método “mayor”: efectivo + tarjeta en la misma transacción → siempre `otro` + montos. */
    const metodoPagoGuardar: RegistrarPagoParams["metodoPago"] =
      debePersistirMetodoMixtoEfectivoTarjeta(efGuardar, tarGuardar)
        ? "otro"
        : params.metodoPago

    // 1. Crear registro en tabla pagos
    const { data: pagoData, error: pagoError } = await supabase
      .from('pagos')
      .insert({
        cita_id: params.citaId || null,
        cliente_id: params.clienteId,
        empleado_id: params.empleadoId || null,
        sucursal_id: params.sucursalId,
        monto: params.total,
        metodo_pago: metodoPagoGuardar,
        estado: 'completado',
        fecha,
        hora,
        servicios: [params.servicioNombre],
        notas: params.notas || null,
        subtotal: params.subtotal,
        descuento_monto: params.descuentoMonto,
        descuento_tipo: params.descuentoTipo || null,
        descuento_codigo: params.descuentoCodigo || null,
        propina: params.propina,
        monto_efectivo: efGuardar,
        monto_tarjeta: tarGuardar,
        gift_card_codigo: params.giftCardCodigo ?? null,
      })
      .select('id')
      .single()

    if (pagoError) {
      console.error('Error creando pago:', pagoError)
      return { success: false, error: pagoError.message }
    }

    // 2. Marcar cita como pagada y completada (solo si hay citaId)
    if (params.citaId) {
      const { error: citaError } = await supabase
        .from('citas')
        .update({
          pagado: true,
          estado: 'completada',
          metodo_pago: metodoPagoGuardar,
          updated_at: new Date().toISOString(),
        })
        .eq('id', params.citaId)

      if (citaError) {
        console.error('Error actualizando cita tras cobro:', citaError)
      }
    }

    // 3. Incrementar usos del cupón (si aplica)
    if (params.descuentoTipo === 'cupon' && params.descuentoCodigo) {
      await incrementPromoUsosPorCodigo(params.descuentoCodigo)
    }

    // 4. (eliminado) El descuento de saldo por gift card como descuento lo maneja caja-dialog.tsx
    //    para evitar que se reste dos veces.

    // 5. Descontar saldo de gift card usada como método de pago (pago mixto)
    if (params.giftCardId && (params.montoGiftCard ?? 0) > 0) {
      const { data: gcPago } = await (supabase as any)
        .from('gift_cards')
        .select('saldo_actual')
        .eq('id', params.giftCardId)
        .maybeSingle()
      if (gcPago) {
        const montoGC = params.montoGiftCard ?? 0
        const saldoAnterior = Number(gcPago.saldo_actual)
        const nuevoSaldo = Math.max(0, saldoAnterior - montoGC)
        await (supabase as any)
          .from('gift_cards')
          .update({
            saldo_actual: nuevoSaldo,
            estado: nuevoSaldo === 0 ? 'agotada' : undefined,
          })
          .eq('id', params.giftCardId)

        // Registrar el canje en el historial de la GC
        await (supabase as any)
          .from('gift_card_transacciones')
          .insert({
            gift_card_id: params.giftCardId,
            tipo: 'canje',
            monto: montoGC,
            saldo_anterior: saldoAnterior,
            saldo_nuevo: nuevoSaldo,
            venta_id: pagoData.id,
            empleado_id: params.empleadoId || null,
            sucursal_id: params.sucursalId,
            fecha,
            notas: params.clienteNombre
              ? `Canje · Usó: ${params.clienteNombre} · ${params.servicioNombre}`
              : `Canje · ${params.servicioNombre}`,
          })
      }
    }

    return { success: true, pagoId: pagoData.id }
  } catch (err: any) {
    console.error('Error inesperado registrando pago:', err)
    return { success: false, error: err.message || 'Error desconocido' }
  }
}

// ─── Historial de compras de un cliente ────────────────────────────────────
export async function getHistorialClienteFromDB(
  clienteId: string,
  limit = 5
): Promise<HistorialCliente[]> {
  try {
    const { data, error } = await supabase
      .from('pagos')
      .select('id, fecha, hora, servicios, monto, metodo_pago')
      .eq('cliente_id', clienteId)
      .eq('estado', 'completado')
      .order('fecha', { ascending: false })
      .order('hora', { ascending: false })
      .limit(limit)

    if (error || !data) return []

    return data.map((p: any) => ({
      id: p.id,
      fecha: p.fecha,
      hora: p.hora || '',
      servicios: p.servicios || [],
      monto: Number(p.monto) || 0,
      metodoPago: p.metodo_pago || 'efectivo',
    }))
  } catch {
    return []
  }
}

// ─── Gift card activa de un cliente ────────────────────────────────────────
export async function getGiftCardActivaClienteFromDB(
  clienteId: string
): Promise<GiftCardValidada | null> {
  try {
    // .maybeSingle() no lanza error cuando hay 0 filas (a diferencia de .single())
    const { data, error } = await (supabase as any)
      .from('gift_cards')
      .select('id, codigo, saldo_actual')
      .eq('cliente_id', clienteId)
      .eq('estado', 'activa')
      .gt('saldo_actual', 0)
      .order('saldo_actual', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error || !data) return null

    return { id: data.id, codigo: data.codigo, saldoActual: Number(data.saldo_actual) }
  } catch {
    return null
  }
}

// ─── Balance pendiente de citas no pagadas de un cliente ───────────────────
export async function getSaldoPendienteClienteFromDB(
  clienteId: string
): Promise<number> {
  try {
    const { data, error } = await supabase
      .from('citas')
      .select('precio')
      .eq('cliente_id', clienteId)
      .eq('estado', 'completada')
      .eq('pagado', false)

    if (error || !data) return 0

    return data.reduce((sum: number, c: any) => sum + (Number(c.precio) || 0), 0)
  } catch {
    return 0
  }
}

// ─── Resumen de caja del día actual ────────────────────────────────────────
export async function getResumenCajaDiarioFromDB(
  sucursalId?: string,
  fecha?: string
): Promise<ResumenCajaDiario> {
  const fechaConsulta = fecha ?? new Date().toISOString().split('T')[0]

  const vacio: ResumenCajaDiario = {
    fecha: fechaConsulta,
    totalVentas: 0,
    cantidadTransacciones: 0,
    ticketPromedio: 0,
    totalPropinas: 0,
    totalDescuentos: 0,
    porMetodo: { efectivo: 0, tarjeta: 0, transferencia: 0, otro: 0 },
    porMetodoCantidad: { efectivo: 0, tarjeta: 0, transferencia: 0, otro: 0 },
  }

  try {
    let query = supabase
      .from('pagos')
      .select('monto, metodo_pago, propina, descuento_monto, monto_efectivo, monto_tarjeta')
      .eq('fecha', fechaConsulta)
      .eq('estado', 'completado')

    if (sucursalId) query = query.eq('sucursal_id', sucursalId)

    const { data, error } = await query
    if (error || !data) return vacio

    const resumen: ResumenCajaDiario = { ...vacio }
    resumen.cantidadTransacciones = data.length

    for (const p of data as any[]) {
      const monto = Number(p.monto) || 0
      const d = distribuirMontoPago({
        monto,
        metodoPago: (p.metodo_pago || 'otro') as Pago['metodoPago'],
        montoEfectivo: Number(p.monto_efectivo) || 0,
        montoTarjeta: Number(p.monto_tarjeta) || 0,
      })
      resumen.totalVentas += monto
      resumen.totalPropinas += Number(p.propina) || 0
      resumen.totalDescuentos += Number(p.descuento_monto) || 0
      if (d.efectivo > 0) {
        resumen.porMetodo.efectivo += d.efectivo
        resumen.porMetodoCantidad.efectivo += 1
      }
      if (d.tarjeta > 0) {
        resumen.porMetodo.tarjeta += d.tarjeta
        resumen.porMetodoCantidad.tarjeta += 1
      }
      if (d.transferencia > 0) {
        resumen.porMetodo.transferencia += d.transferencia
        resumen.porMetodoCantidad.transferencia += 1
      }
      if (d.otro > 0) {
        resumen.porMetodo.otro += d.otro
        resumen.porMetodoCantidad.otro += 1
      }
    }

    resumen.ticketPromedio = resumen.cantidadTransacciones > 0
      ? resumen.totalVentas / resumen.cantidadTransacciones
      : 0

    return resumen
  } catch {
    return vacio
  }
}

// ─── Resumen comparativo ayer vs hoy ───────────────────────────────────────
export async function getResumenCajaAyerFromDB(
  sucursalId?: string
): Promise<Pick<ResumenCajaDiario, 'totalVentas' | 'cantidadTransacciones' | 'ticketPromedio'>> {
  const ayerDate = new Date(Date.now() - 86400000)
  const ayer = `${ayerDate.getFullYear()}-${String(ayerDate.getMonth() + 1).padStart(2, "0")}-${String(ayerDate.getDate()).padStart(2, "0")}`
  try {
    let query = supabase
      .from('pagos')
      .select('monto')
      .eq('fecha', ayer)
      .eq('estado', 'completado')
    if (sucursalId) query = query.eq('sucursal_id', sucursalId)
    const { data } = await query
    if (!data) return { totalVentas: 0, cantidadTransacciones: 0, ticketPromedio: 0 }
    const totalVentas = data.reduce((s: number, p: any) => s + (Number(p.monto) || 0), 0)
    const cantidadTransacciones = data.length
    return {
      totalVentas,
      cantidadTransacciones,
      ticketPromedio: cantidadTransacciones > 0 ? totalVentas / cantidadTransacciones : 0,
    }
  } catch {
    return { totalVentas: 0, cantidadTransacciones: 0, ticketPromedio: 0 }
  }
}

// ─── Actualizar un pago existente ──────────────────────────────────────────
/** En operaciones que cambien el método de cobro, pasar siempre `metodo_pago`, `monto_efectivo` y `monto_tarjeta` juntos (coherente con reportes). */
export async function updatePago(
  pagoId: string,
  datos: {
    monto?: number
    subtotal?: number
    propina?: number
    notas?: string
    referencia?: string
    metodo_pago?: string
    monto_efectivo?: number
    monto_tarjeta?: number
    descuento_tipo?: string | null
    descuento_monto?: number
    gift_card_codigo?: string | null
    fecha?: string
    servicios?: string[]
    cliente_id?: string | null
    excluir_de_totales?: boolean
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await (supabase as any)
      .from('pagos')
      .update({ ...datos, updated_at: new Date().toISOString() })
      .eq('id', pagoId)
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error desconocido' }
  }
}

export async function deletePago(
  pagoId: string,
  citaId?: string | null
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await (supabase as any)
      .from('pagos')
      .delete()
      .eq('id', pagoId)
    if (error) return { success: false, error: error.message }

    // Si hay una cita asociada, revertirla a "completada + no pagada"
    // para que vuelva a aparecer en la lista de pendientes por cobrar
    if (citaId) {
      await supabase
        .from('citas')
        .update({ pagado: false, estado: 'completada', updated_at: new Date().toISOString() })
        .eq('id', citaId)
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error desconocido' }
  }
}

"use client"

import { useState, useEffect, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  CreditCard, Banknote, ArrowLeftRight, Plus, ShoppingBag,
  RefreshCw, Receipt, Search, Gift, Loader2, Wallet,
  Eye, Pencil, X, Check, Star, ChevronDown, Trash2, AlertTriangle, MoreVertical,
  ShieldCheck,
} from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Textarea } from "@/components/ui/textarea"
import {
  getPagosFromDB, calcularResumenDesdePagos, updatePago, deletePago,
  distribuirMontoPago,
  cuentaEnTotales,
  pagoIngresaEnTotalResumenDia,
  etiquetaMetodosPago,
  debePersistirMetodoMixtoEfectivoTarjeta,
  esReferenciaEmisionGiftCard,
  esReferenciaRecargaGiftCard,
  sincronizarPagosEmisionGiftCardsFaltantes,
  esVentaSaldoGiftCard,
  esRecargaSaldoGiftCard,
  aplicarReglasVentasSaldoGcEnLineaEnPagos,
  metodoPagoAParaEdicionUI,
  normalizarMetodoYMontosPago,
  sincronizarMontosDesgloseParaMetodoUI,
  type MetodoPagoEdicionUI,
  type Pago, type ResumenCajaDiario,
} from "@/lib/data/pagos"
import { searchClientes, type Cliente } from "@/lib/data/clientes"
import { getCitasByDateAndSucursalFromDB, getCitasByDateAndSucursalesFromDB, updateCita, updateCitaEstado, type Cita } from "@/lib/data/citas"
import { getSucursalesActivasFromDB, getSucursalesByIdsFromDB, getSucursalById, type Sucursal } from "@/lib/data/sucursales"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { CajaDialog } from "@/components/punto-venta/caja-dialog"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { getCurrentUser, collectEffectiveSucursalIds, effectivePrimarySucursalId, isGlobalAdministrator } from "@/lib/auth"
import {
  getGastosFromDB, createGastoInDB, updateGastoInDB, deleteGastoFromDB,
  getNombresLibresGastos, normalizarNombre, CATEGORIAS_GASTO, type Gasto,
} from "@/lib/data/gastos"
import { getEmpleadosFromDB } from "@/lib/data/empleados"
import { supabase } from "@/lib/supabase/client"
import { toast } from "sonner"

// ── Auditoría: registra el snapshot completo antes de eliminar/cancelar ─────
async function registrarEliminacionEnLog(params: {
  tabla: "pagos" | "citas" | "gastos"
  registroId: string
  datosEliminados: unknown
  sucursalId?: string | null
}): Promise<{ success: boolean; error?: string }> {
  const currentUser = getCurrentUser()
  const { error } = await (supabase as any)
    .from("eliminaciones_log")
    .insert({
      tabla: params.tabla,
      registro_id: params.registroId,
      datos_eliminados: params.datosEliminados,
      sucursal_id: params.sucursalId ?? null,
      eliminado_por: currentUser?.id ?? null,
    })
  if (error) return { success: false, error: error.message }
  return { success: true }
}

// ─── helpers ────────────────────────────────────────────────────────────────
const fmtMXN = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n)

const fmtDiaMesCorto = (iso: string) =>
  new Date(iso + "T12:00:00")
    .toLocaleDateString("es-MX", { day: "2-digit", month: "short" })
    .replace(/\./g, "")

const fmtRangoCapacitacion = (inicio?: string | null, fin?: string | null) => {
  if (!inicio || !fin) return null
  return `${fmtDiaMesCorto(inicio)} – ${fmtDiaMesCorto(fin)}`
}

const fmtDiasCapacitacion = (dias: number) =>
  dias === 1 ? "1 día" : `${dias} días`

const etiquetaCapacitacionGasto = (g: Pick<Gasto, "diasCapacitacion" | "capacitacionFechaInicio" | "capacitacionFechaFin">) => {
  if (g.diasCapacitacion != null && g.diasCapacitacion > 0) {
    return fmtDiasCapacitacion(g.diasCapacitacion)
  }
  return fmtRangoCapacitacion(g.capacitacionFechaInicio, g.capacitacionFechaFin)
}

const DIAS_CAPACITACION_OPCIONES = Array.from({ length: 10 }, (_, i) => i + 1)

// Cortesía: creada desde el botón de Caja (descuento_codigo = "CORTESIA") o editada
// manualmente en el formulario (descuento_tipo = "cortesia").
const esPagoCortesia = (p: Pick<Pago, "descuentoTipo" | "descuentoCodigo">) =>
  p.descuentoTipo === "cortesia" || p.descuentoCodigo === "CORTESIA"

// Garantía: creada desde el botón de Caja (descuento_codigo = "GARANTIA").
const esPagoGarantia = (p: Pick<Pago, "descuentoCodigo">) =>
  p.descuentoCodigo === "GARANTIA"

/** Uso de saldo GC en cobro (método de pago o descuento), sin venta de tarjeta nueva ni VIP Pass. */
const esPagoGiftCardCobrada = (p: Pago) => {
  if (
    esReferenciaEmisionGiftCard(p.referencia) ||
    esVentaSaldoGiftCard(p) ||
    esReferenciaRecargaGiftCard(p.referencia) ||
    esRecargaSaldoGiftCard(p)
  ) return false
  if (p.descuentoTipo === "vip_pass") return false
  return !!(p.giftCardCodigo || p.descuentoTipo === "gift_card")
}

const folioGiftCardCobrada = (p: Pago) =>
  p.giftCardCodigo || (p.descuentoTipo === "gift_card" ? p.descuentoCodigo : undefined)

const montoGiftCardCobrada = (p: Pago) => {
  const d = distribuirMontoPago(p)
  if (p.giftCardCodigo && d.otro > 0.009) return d.otro
  if (p.descuentoTipo === "gift_card" && (p.descuentoMonto ?? 0) > 0.009) return p.descuentoMonto!
  if (p.giftCardCodigo && p.metodoPago === "otro" && !(Number(p.montoEfectivo) || Number(p.montoTarjeta))) {
    return Number(p.monto) || 0
  }
  return 0
}

// Usa fecha local para que no cambie de día a las 6 PM (UTC−6)
const hoy = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
}

const PAGOS_FECHA_KEY = "l27-pagos-fecha"
const PAGOS_SUCURSAL_KEY = "l27-pagos-sucursal"

function readStoredFecha(): string {
  if (typeof window === "undefined") return hoy()
  return sessionStorage.getItem(PAGOS_FECHA_KEY) || hoy()
}

// `allowedIds` son los IDs de sucursal a los que el usuario actual tiene acceso.
// Si el valor cacheado en sessionStorage (de una sesión anterior en este mismo
// navegador, p. ej. otro usuario o "todas") ya no es válido para este usuario,
// se ignora y se usa el fallback — evita filtrar por una sucursal ajena.
function readStoredSucursalId(fallback: string, allowedIds: string[], isAdmin: boolean): string {
  if (typeof window === "undefined") return fallback
  const stored = sessionStorage.getItem(PAGOS_SUCURSAL_KEY)
  if (!stored) return fallback
  if (isAdmin || stored === "todas") return isAdmin ? stored : fallback
  return allowedIds.includes(stored) ? stored : fallback
}

// ─── StatRow helper ──────────────────────────────────────────────────────────
function StatRow({
  label, value, highlight = false, onClick, active = false,
}: { label: string; value: string; highlight?: boolean; onClick?: () => void; active?: boolean }) {
  const className = cn(
    "flex justify-between items-center py-1.5 px-2 rounded text-xs",
    highlight ? "bg-amber-50 font-semibold text-amber-900" : "text-muted-foreground",
    onClick && "w-full text-left cursor-pointer border-0 transition-colors hover:bg-black/[0.04]",
    onClick && !highlight && "bg-transparent",
    onClick && highlight && "hover:bg-amber-100/80",
    onClick && active && (highlight
      ? "ring-1 ring-amber-500 bg-amber-100"
      : "ring-1 ring-foreground/25 bg-muted/70"),
  )
  const content = (
    <>
      <span>{label}</span>
      <span className={highlight ? "text-amber-800 font-bold" : "font-medium text-foreground"}>{value}</span>
    </>
  )
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={active} className={className}>
        {content}
      </button>
    )
  }
  return (
    <div className={className}>
      {content}
    </div>
  )
}

type FiltroResumen =
  | "serviciosTarjeta"
  | "serviciosEfectivo"
  | "transferencias"
  | "vipPass"
  | "giftCard"
  | "otros"
  | "propinas"
  | "descuentos"
  | "totalEfectivo"
  | "totalTarjeta"
  | "totalTransferencia"

const ETIQUETA_FILTRO_RESUMEN: Record<FiltroResumen, string> = {
  serviciosTarjeta: "Servicios — Tarjeta",
  serviciosEfectivo: "Servicios — Efectivo",
  transferencias: "Transferencias",
  vipPass: "VIP Pass",
  giftCard: "Gift Card (informativo)",
  otros: "Otros medios / mixto",
  propinas: "Propinas",
  descuentos: "Descuentos",
  totalEfectivo: "Total Efectivo",
  totalTarjeta: "Total Tarjeta",
  totalTransferencia: "Total Transferencia",
}

function pagoCoincideFiltroResumen(p: Pago, filtro: FiltroResumen): boolean {
  if (!pagoIngresaEnTotalResumenDia(p)) return false
  const d = distribuirMontoPago(p)
  switch (filtro) {
    case "serviciosTarjeta":
    case "totalTarjeta":
      return d.tarjeta > 0.009
    case "serviciosEfectivo":
    case "totalEfectivo":
      return d.efectivo > 0.009
    case "transferencias":
    case "totalTransferencia":
      return d.transferencia > 0.009
    case "vipPass":
      return d.otro > 0.009 && p.descuentoTipo === "vip_pass"
    case "giftCard":
      return d.otro > 0.009 && p.descuentoTipo !== "vip_pass" && p.descuentoTipo !== "cortesia" && !!p.giftCardCodigo
    case "otros":
      return d.otro > 0.009 && p.descuentoTipo !== "vip_pass" && p.descuentoTipo !== "cortesia" && !p.giftCardCodigo
    case "propinas":
      return (p.propina ?? 0) > 0
    case "descuentos":
      return (p.descuentoMonto ?? 0) > 0
  }
}

function aporteFiltroResumen(p: Pago, filtro: FiltroResumen): number {
  const d = distribuirMontoPago(p)
  switch (filtro) {
    case "serviciosTarjeta":
    case "totalTarjeta":
      return d.tarjeta
    case "serviciosEfectivo":
    case "totalEfectivo":
      return d.efectivo
    case "transferencias":
    case "totalTransferencia":
      return d.transferencia
    case "vipPass":
    case "giftCard":
    case "otros":
      return d.otro
    case "propinas":
      return p.propina ?? 0
    case "descuentos":
      return p.descuentoMonto ?? 0
  }
}

function montoFilaClicable(n: number): boolean {
  return Math.abs(n) > 0.009
}

// ═══════════════════════════════════════════════════════════════════════════════

export default function PagosPage() {
  const currentUser = getCurrentUser()
  const isAdmin = isGlobalAdministrator(currentUser)
  const isSuperAdmin = currentUser?.role === "superadmin"

  const userSucursalIds = collectEffectiveSucursalIds(currentUser)
  const hasMultipleSucursales = isAdmin || userSucursalIds.length > 1

  const primarySucursal = effectivePrimarySucursalId(currentUser)

  const [fecha, setFecha]                       = useState(readStoredFecha)
  const [sucursales, setSucursales]             = useState<Sucursal[]>([])
  const [sucursalId, setSucursalId]             = useState<string>(() => {
    const u = getCurrentUser()
    const isAdminU = isGlobalAdministrator(u)
    const ids = collectEffectiveSucursalIds(u)
    const principal = effectivePrimarySucursalId(u)
    const defaultId = (() => {
      if (isAdminU) return "todas"
      if (ids.length === 0) return principal ?? ""
      return principal && ids.includes(principal) ? principal : ids[0]
    })()
    return readStoredSucursalId(defaultId, ids, isAdminU)
  })
  const [citas, setCitas]                       = useState<Cita[]>([])
  const [pagos, setPagos]                       = useState<Pago[]>([])
  const [resumen, setResumen]                   = useState<ResumenCajaDiario | null>(null)
  const [gastos, setGastos]                     = useState<Gasto[]>([])
  const [isLoading, setIsLoading]               = useState(true)
  const [cajaOpen, setCajaOpen]                 = useState(false)
  const [citasSeleccionadas, setCitasSeleccionadas] = useState<Set<string>>(new Set())
  const [gastoDialogOpen, setGastoDialogOpen]   = useState(false)
  const [nuevoGasto, setNuevoGasto]             = useState({
    descripcion: "",
    monto: "",
    categoria: "operativo",
    empleadaId: "",
    empleadaNombreLibre: "",
    diasCapacitacion: null as number | null,
  })
  const [gastoEditando, setGastoEditando]       = useState<Gasto | null>(null)
  const [editGastoDescripcion, setEditGastoDescripcion] = useState("")
  const [editGastoMonto, setEditGastoMonto]     = useState("")
  const [editGastoCategoria, setEditGastoCategoria] = useState("operativo")
  const [editGastoEmpleadaId, setEditGastoEmpleadaId] = useState("")
  const [editGastoEmpleadaNombreLibre, setEditGastoEmpleadaNombreLibre] = useState("")
  const [editGastoDiasCapacitacion, setEditGastoDiasCapacitacion] = useState<number | null>(null)
  const [empleadasSucursal, setEmpleadasSucursal] = useState<{ id: string; nombre: string }[]>([])
  const [nombresLibresGastos, setNombresLibresGastos] = useState<string[]>([])
  const [sugerenciasNombreLibreOpen, setSugerenciasNombreLibreOpen] = useState(false)
  const [isSavingGasto, setIsSavingGasto]       = useState(false)
  const [gastoAEliminar, setGastoAEliminar]     = useState<Gasto | null>(null)
  const [isDeleteGastoConfirmOpen, setIsDeleteGastoConfirmOpen] = useState(false)
  const [isDeletingGasto, setIsDeletingGasto]   = useState(false)
  const [busqueda, setBusqueda]                 = useState("")
  const [tipoFiltroCobros, setTipoFiltroCobros] = useState<"todos" | "cortesia" | "garantia">("todos")
  const [filtroResumen, setFiltroResumen]       = useState<FiltroResumen | null>(null)
  const [tabPrincipal, setTabPrincipal]         = useState("pendientes")
  const [busquedaCitas, setBusquedaCitas]       = useState("")
  const [citaDetalle, setCitaDetalle]           = useState<Cita | null>(null)
  const [editandoCita, setEditandoCita]         = useState(false)
  const [editCitaPrecio, setEditCitaPrecio]     = useState("")
  const [editCitaNotas, setEditCitaNotas]       = useState("")
  const [editCitaEstado, setEditCitaEstado]     = useState("")
  const [isSavingCita, setIsSavingCita]         = useState(false)
  const [pagoDetalle, setPagoDetalle]           = useState<Pago | null>(null)
  const [editando, setEditando]                 = useState(false)
  const [editPropina, setEditPropina]                   = useState("")
  const [editNotas, setEditNotas]                       = useState("")
  const [editReferencia, setEditReferencia]             = useState("")
  const [editMetodoPago, setEditMetodoPago]             = useState("")
  const [editMontoEfectivo, setEditMontoEfectivo]       = useState("")
  const [editMontoTarjeta, setEditMontoTarjeta]         = useState("")
  const [editGiftCardCodigo, setEditGiftCardCodigo]     = useState("")
  const [editMotivo, setEditMotivo]                     = useState("")
  const [editMonto, setEditMonto]                       = useState("")
  const [editFecha, setEditFecha]                       = useState("")
  const [editServicio, setEditServicio]                 = useState("")
  const [editClienteId, setEditClienteId]               = useState("")
  const [editClienteNombre, setEditClienteNombre]       = useState("")
  const [editClienteBusqueda, setEditClienteBusqueda]   = useState("")
  const [editClienteResultados, setEditClienteResultados] = useState<Cliente[]>([])
  const [editClienteBuscando, setEditClienteBuscando]   = useState(false)
  const [isDeletePagoOpen, setIsDeletePagoOpen]         = useState(false)
  const [isDeletePagoConfirmOpen, setIsDeletePagoConfirmOpen] = useState(false)
  const [isCancelCitaOpen, setIsCancelCitaOpen]         = useState(false)
  const [isCancelCitaConfirmOpen, setIsCancelCitaConfirmOpen] = useState(false)
  const [isSavingPago, setIsSavingPago]                 = useState(false)
  const [isUpdatingExcluir, setIsUpdatingExcluir]       = useState(false)
  const [syncingGcPagos, setSyncingGcPagos]             = useState(false)

  // ── carga de datos ──────────────────────────────────────────────────────────
  const cargarDatos = useCallback(async () => {
    setIsLoading(true)
    try {
      const resolvedFilter =
        sucursalId !== "todas"
          ? sucursalId
          : isAdmin
            ? undefined
            : userSucursalIds.length > 1
              ? undefined
              : primarySucursal

      const sidFiltro = resolvedFilter
      const citasSucursalSingle = resolvedFilter ?? null

      const [sucData, pagosData, citasData] = await Promise.all([
        isAdmin
          ? getSucursalesActivasFromDB()
          : userSucursalIds.length > 0
            ? getSucursalesByIdsFromDB(userSucursalIds)
            : Promise.resolve([] as Sucursal[]),
        getPagosFromDB(sidFiltro, fecha),
        citasSucursalSingle
          ? getCitasByDateAndSucursalFromDB(fecha, citasSucursalSingle)
          : !isAdmin && userSucursalIds.length > 1
            ? getCitasByDateAndSucursalesFromDB(fecha, userSucursalIds)
            : Promise.resolve([] as Cita[]),
      ])

      if (isAdmin || userSucursalIds.length > 0) setSucursales(sucData)

      // GC tienda en línea (Lovable): visibles en Cobros, excluidas del total del día.
      const pagosConReglasGc = await aplicarReglasVentasSaldoGcEnLineaEnPagos(pagosData)
      setPagos(pagosConReglasGc)
      setResumen(calcularResumenDesdePagos(pagosConReglasGc, fecha))

      // Gastos del día (mismo filtro de sucursal que pagos; RLS acota el alcance)
      const gastosData = await getGastosFromDB(fecha, sidFiltro)
      setGastos(gastosData)

      // Citas
      if (citasSucursalSingle) {
        setCitas(citasData)
      } else if (isAdmin && sucData.length > 0) {
        // Admin con "todas" → cargar primera sucursal de la lista
        const primerasCitas = await getCitasByDateAndSucursalFromDB(fecha, sucData[0].id)
        setCitas(primerasCitas)
      } else if (!isAdmin && userSucursalIds.length > 1 && sucursalId === "todas") {
        setCitas(citasData)
      } else {
        setCitas([])
      }
    } catch (e) {
      console.error(e)
    } finally {
      setIsLoading(false)
    }
  }, [fecha, sucursalId, isAdmin, userSucursalIds.join(","), primarySucursal])

  useEffect(() => { cargarDatos() }, [cargarDatos])

  // Leer ?fecha= y ?sucursal= de la URL al montar
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const f = params.get("fecha")
    const s = params.get("sucursal")
    if (f) setFecha(f)
    if (s) setSucursalId(s)
  }, [])

  useEffect(() => {
    sessionStorage.setItem(PAGOS_FECHA_KEY, fecha)
  }, [fecha])

  useEffect(() => {
    if (sucursalId) sessionStorage.setItem(PAGOS_SUCURSAL_KEY, sucursalId)
  }, [sucursalId])

  useEffect(() => {
    setFiltroResumen(null)
  }, [fecha, sucursalId])

  useEffect(() => {
    if (!sucursalId || sucursalId === "todas") {
      setEmpleadasSucursal([])
      return
    }
    getEmpleadosFromDB(sucursalId).then(lista =>
      setEmpleadasSucursal(lista.map(e => ({ id: e.id, nombre: `${e.nombre} ${e.apellido ?? ""}`.trim() })))
    )
  }, [sucursalId])

  // ── estado derivado ─────────────────────────────────────────────────────────
  const citasPendientes = citas.filter(c =>
    !c.pagado &&
    c.estado !== "cancelada" &&
    c.estado !== "no-asistio",
  )

  const citasPendientesFiltradas = busquedaCitas
    ? citasPendientes.filter(c =>
        c.clienteNombre.toLowerCase().includes(busquedaCitas.toLowerCase()) ||
        c.empleadoNombre.toLowerCase().includes(busquedaCitas.toLowerCase()) ||
        c.servicioNombre.toLowerCase().includes(busquedaCitas.toLowerCase()),
      )
    : citasPendientes

  const qBusquedaPagos = busqueda.trim().toLowerCase()
  const pagosFiltrados = pagos
    .filter(p => {
      if (tipoFiltroCobros === "cortesia") return esPagoCortesia(p)
      if (tipoFiltroCobros === "garantia") return esPagoGarantia(p)
      return true
    })
    .filter(p => {
      if (!filtroResumen) return true
      return pagoCoincideFiltroResumen(p, filtroResumen)
    })
    .filter(p => {
      if (!qBusquedaPagos) return true
      const enCliente = p.clienteNombre.toLowerCase().includes(qBusquedaPagos)
      const enEmp = (p.empleadoNombre ?? "").toLowerCase().includes(qBusquedaPagos)
      const enServ = (p.servicios ?? []).some(s => s.toLowerCase().includes(qBusquedaPagos))
      const enRef = (p.referencia ?? "").toLowerCase().includes(qBusquedaPagos)
      return enCliente || enEmp || enServ || enRef
    })

  const sumaFiltroResumen = filtroResumen
    ? pagosFiltrados.reduce((s, p) => s + aporteFiltroResumen(p, filtroResumen), 0)
    : 0

  const activarOQuitarFiltroResumen = (filtro: FiltroResumen) => {
    const activando = filtroResumen !== filtro
    setFiltroResumen(activando ? filtro : null)
    if (activando) {
      setTabPrincipal("cobros")
      setTipoFiltroCobros("todos")
    }
  }

  const quitarFiltroResumen = () => setFiltroResumen(null)

  const clicTotalResumen = () => {
    setFiltroResumen(null)
    setTabPrincipal("cobros")
    setTipoFiltroCobros("todos")
  }

  let totalEfectivo = 0
  let totalTarjeta = 0
  let totalTransf = 0
  let totalVipPass = 0
  let totalGiftCard = 0
  let totalOtro = 0
  for (const p of pagos) {
    if (!pagoIngresaEnTotalResumenDia(p)) continue
    const d = distribuirMontoPago(p)
    totalEfectivo += d.efectivo
    totalTarjeta += d.tarjeta
    totalTransf += d.transferencia
    if (d.otro > 0.009) {
      if (p.descuentoTipo === "vip_pass") {
        totalVipPass += d.otro
      } else if (p.descuentoTipo === "cortesia") {
        // no sumar — ya va a Descuentos
      } else if (p.giftCardCodigo) {
        totalGiftCard += d.otro  // informativo — no entra al total
      } else {
        totalOtro += d.otro
      }
    }
  }

  const cobrosCompletadosCount = pagos.filter(p => p.estado === "completado").length
  const giftCardsCobradasCount = pagos.filter(esPagoGiftCardCobrada).length

  const totalGastos     = gastos.reduce((s, g) => s + g.monto, 0)
  const totalPropinas   = pagos
    .filter(pagoIngresaEnTotalResumenDia)
    .reduce((s, p) => s + (p.propina ?? 0), 0)
  const totalDescuentos = pagos
    .filter(pagoIngresaEnTotalResumenDia)
    .reduce((s, p) => s + (p.descuentoMonto ?? 0), 0)

  // totalEfectivo/Tarjeta/Transf ya incluyen propina en el monto,
  // hay que restarla para obtener solo servicios
  const totalGeneral    = totalEfectivo + totalTarjeta + totalTransf + totalOtro - totalPropinas
  const totalNeto       = totalGeneral - totalGastos
  /** Efectivo en caja: cobros en efectivo menos propinas y gastos pagados del día. */
  const totalEfectivoNeto = totalEfectivo - totalPropinas - totalGastos

  // ── helpers de selección ────────────────────────────────────────────────────
  const toggleCita = (id: string) => {
    setCitasSeleccionadas(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const toggleTodas = () => {
    const ids = citasPendientesFiltradas.map(c => c.id)
    const todasSeleccionadas = ids.every(id => citasSeleccionadas.has(id))
    if (todasSeleccionadas) {
      setCitasSeleccionadas(new Set())
    } else {
      setCitasSeleccionadas(new Set(ids))
    }
  }

  const citasACobrar = citasPendientes.filter(c => citasSeleccionadas.has(c.id))
  const totalSeleccionado = citasACobrar.reduce((s, c) => s + c.precio, 0)

  const abrirCajaConSeleccion = () => {
    if (citasSeleccionadas.size === 0) return
    setCajaOpen(true)
  }

  const ESTADOS_CITA = [
    { value: "pendiente",   label: "Pendiente",    color: "bg-yellow-100 text-yellow-800 border-yellow-300" },
    { value: "confirmada",  label: "Confirmada",   color: "bg-blue-100 text-blue-800 border-blue-300" },
    { value: "en-progreso", label: "En atención",  color: "bg-purple-100 text-purple-800 border-purple-300" },
    { value: "completada",  label: "Completada",   color: "bg-green-100 text-green-800 border-green-300" },
    { value: "pagado",      label: "✓ Pagado",     color: "bg-emerald-100 text-emerald-800 border-emerald-300" },
    { value: "cancelada",   label: "Cancelada",    color: "bg-red-100 text-red-700 border-red-300" },
  ]

  const handleCambiarEstadoRapido = async (cita: Cita, nuevoEstado: string) => {
    const esPagado = nuevoEstado === "pagado"
    const estadoDB = esPagado ? "completada" : nuevoEstado as any
    const res = await updateCitaEstado(cita.id, estadoDB, esPagado ? true : undefined)
    if (!res.success) return
    // Si quedó pagado o cancelada, sacar de la lista; si no, actualizar estado
    if (esPagado || nuevoEstado === "cancelada") {
      setCitas(prev => prev.filter(c => c.id !== cita.id))
      setCitasSeleccionadas(prev => { const s = new Set(prev); s.delete(cita.id); return s })
    } else {
      setCitas(prev => prev.map(c => c.id === cita.id ? { ...c, estado: estadoDB } : c))
    }
  }

  const abrirDetalleCita = (cita: Cita) => {
    setCitaDetalle(cita)
    setEditandoCita(false)
    setEditCitaPrecio(String(cita.precio))
    setEditCitaNotas(cita.notas ?? "")
    setEditCitaEstado(cita.estado)
  }

  const handleGuardarCita = async () => {
    if (!citaDetalle) return
    setIsSavingCita(true)
    const res = await updateCita(citaDetalle.id, {
      precio: Number(editCitaPrecio) || citaDetalle.precio,
      notas: editCitaNotas.trim() || undefined,
      estado: editCitaEstado as any,
    })
    setIsSavingCita(false)
    if (!res.success) { alert(`Error: ${res.error}`); return }
    const updated = { ...citaDetalle, precio: Number(editCitaPrecio) || citaDetalle.precio, notas: editCitaNotas.trim() || undefined, estado: editCitaEstado }
    setCitas(prev => prev.map(c => c.id === citaDetalle.id ? updated as Cita : c))
    setCitaDetalle(updated as Cita)
    setEditandoCita(false)
  }

  const handleCancelarCita = async () => {
    if (!citaDetalle) return
    setIsSavingCita(true)

    // Auditoría: registrar el snapshot ANTES de cancelar. Si falla, no continuar.
    const log = await registrarEliminacionEnLog({
      tabla: "citas",
      registroId: citaDetalle.id,
      datosEliminados: citaDetalle,
      sucursalId: citaDetalle.sucursalId,
    })
    if (!log.success) {
      setIsSavingCita(false)
      toast.error(`No se pudo registrar la auditoría, cancelación abortada: ${log.error}`)
      return
    }

    const res = await updateCitaEstado(citaDetalle.id, "cancelada")
    setIsSavingCita(false)
    if (!res.success) { alert(`Error: ${res.error}`); return }
    setCitas(prev => prev.map(c => c.id === citaDetalle.id ? { ...c, estado: "cancelada" } as Cita : c))
    setIsCancelCitaConfirmOpen(false)
    setCitaDetalle(null)
  }

  const abrirDetallePago = (pago: Pago) => {
    setPagoDetalle(pago)
    setEditando(false)
    setEditPropina(String(pago.propina ?? 0))
    setEditNotas(pago.notas ?? "")
    setEditReferencia(pago.referencia ?? "")
    setEditMetodoPago(metodoPagoAParaEdicionUI(pago))
    setEditMontoEfectivo(String(pago.montoEfectivo ?? 0))
    setEditMontoTarjeta(String(pago.montoTarjeta ?? 0))
    setEditGiftCardCodigo(pago.giftCardCodigo ?? "")
    setEditMotivo("")
    setEditMonto(String(pago.monto))
    setEditFecha(pago.fecha)
    setEditServicio(pago.servicios.join(", "))
    setEditClienteId(pago.clienteId ?? "")
    setEditClienteNombre(pago.clienteNombre)
    setEditClienteBusqueda("")
    setEditClienteResultados([])
  }

  const handleToggleExcluirDeTotales = async (checked: boolean) => {
    if (!pagoDetalle || !isAdmin) return
    setIsUpdatingExcluir(true)
    const res = await updatePago(pagoDetalle.id, { excluir_de_totales: checked })
    setIsUpdatingExcluir(false)
    if (!res.success) {
      toast.error(`Error: ${res.error}`)
      return
    }
    const patch = { excluirDeTotales: checked }
    setPagos(prev => {
      const next = prev.map(p => p.id === pagoDetalle.id ? { ...p, ...patch } : p)
      setResumen(calcularResumenDesdePagos(next, fecha))
      return next
    })
    setPagoDetalle(prev => (prev ? { ...prev, ...patch } : null))
    toast.success(checked ? "Cobro excluido de totales" : "Cobro incluido en totales")
  }

  // Mantiene monto_efectivo / monto_tarjeta alineados al total cuando el método no es mixto ni "otro" (GC).
  useEffect(() => {
    if (!editando || !pagoDetalle) return
    if (editMetodoPago === "mixto" || editMetodoPago === "otro" || editMetodoPago === "gift_card" || editMetodoPago === "vip_pass") return
    const m = Number(editMonto) || 0
    const { monto_efectivo, monto_tarjeta } = sincronizarMontosDesgloseParaMetodoUI(
      m,
      editMetodoPago as MetodoPagoEdicionUI,
    )
    setEditMontoEfectivo(String(monto_efectivo))
    setEditMontoTarjeta(String(monto_tarjeta))
  }, [editMonto, editMetodoPago, editando, pagoDetalle?.id])

  const handleCambioMetodoEdicionPago = (valor: string) => {
    const metodo = valor as MetodoPagoEdicionUI
    if (metodo === "cortesia") {
      setEditMetodoPago("cortesia")
      setEditMontoEfectivo("0")
      setEditMontoTarjeta("0")
      return
    }
    if (metodo === "gift_card" || metodo === "vip_pass") {
      setEditMetodoPago(metodo)
      setEditMontoEfectivo("0")
      setEditMontoTarjeta("0")
      return
    }
    setEditMetodoPago(metodo)
    const m = Number(editMonto) || 0
    const { monto_efectivo, monto_tarjeta } = sincronizarMontosDesgloseParaMetodoUI(m, metodo)
    setEditMontoEfectivo(String(monto_efectivo))
    setEditMontoTarjeta(String(monto_tarjeta))
  }

  const handleGuardarEdicion = async () => {
    if (!pagoDetalle) return
    setIsSavingPago(true)

    // Añadir traza de auditoría al campo notas
    const timestamp = new Date().toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" })
    const auditSuffix = `[Corrección ${timestamp} — ${currentUser?.name}${editMotivo.trim() ? `: ${editMotivo.trim()}` : ""}]`
    const notaFinal = [editNotas.trim(), auditSuffix].filter(Boolean).join(" | ")

    const montoNum = Number(editMonto) || pagoDetalle.monto
    const norm = normalizarMetodoYMontosPago({
      montoTotal: montoNum,
      metodoUI: editMetodoPago as MetodoPagoEdicionUI,
      montoEfectivoInput: Number(editMontoEfectivo) || 0,
      montoTarjetaInput: Number(editMontoTarjeta) || 0,
    })
    if (!norm.ok) {
      toast.error(norm.error)
      setIsSavingPago(false)
      return
    }

    const res = await updatePago(pagoDetalle.id, {
      monto:             montoNum,
      subtotal:          montoNum,
      propina:           Number(editPropina) || 0,
      notas:             notaFinal || undefined,
      referencia:        editReferencia.trim() || undefined,
      metodo_pago:       editMetodoPago === "cortesia" ? "otro" : norm.metodo_pago,
      monto_efectivo:    editMetodoPago === "cortesia" ? 0 : norm.monto_efectivo,
      monto_tarjeta:     editMetodoPago === "cortesia" ? 0 : norm.monto_tarjeta,
      descuento_tipo:    editMetodoPago === "cortesia"
                           ? "cortesia"
                           : editMetodoPago === "vip_pass"
                             ? "vip_pass"
                             : (pagoDetalle.descuentoTipo ?? null),
      descuento_monto:   editMetodoPago === "cortesia"
                           ? (Number(editMonto) || pagoDetalle.monto)
                           : (pagoDetalle.descuentoMonto ?? 0),
      gift_card_codigo:  editMetodoPago === "gift_card"
                           ? (editGiftCardCodigo.trim() || null)
                           : editMetodoPago === "vip_pass"
                             ? null
                             : editMetodoPago === "otro"
                               ? (pagoDetalle.giftCardCodigo ?? null)
                               : (pagoDetalle.giftCardCodigo ?? null),
      fecha:             editFecha || pagoDetalle.fecha,
      servicios:         editServicio.split(",").map(s => s.trim()).filter(Boolean),
      cliente_id:        editClienteId || (pagoDetalle.clienteId ?? null),
    })
    setIsSavingPago(false)
    if (!res.success) { alert(`Error: ${res.error}`); return }

    const metodoUiTrasGuardar = metodoPagoAParaEdicionUI({
      metodoPago: norm.metodo_pago,
      montoEfectivo: norm.monto_efectivo,
      montoTarjeta: norm.monto_tarjeta,
    })

    const updated = {
      monto:          montoNum,
      propina:        Number(editPropina) || 0,
      notas:          notaFinal || undefined,
      referencia:     editReferencia.trim() || undefined,
      metodoPago:     norm.metodo_pago,
      montoEfectivo:  norm.monto_efectivo,
      montoTarjeta:   norm.monto_tarjeta,
      fecha:          editFecha || pagoDetalle.fecha,
      servicios:      editServicio.split(",").map(s => s.trim()).filter(Boolean),
      clienteId:      editClienteId || (pagoDetalle.clienteId ?? null),
      clienteNombre:  editClienteNombre || pagoDetalle.clienteNombre,
      giftCardCodigo: editMetodoPago === "gift_card"
                        ? (editGiftCardCodigo.trim() || undefined)
                        : editMetodoPago === "vip_pass"
                          ? undefined
                          : editMetodoPago === "otro"
                            ? (pagoDetalle.giftCardCodigo ?? undefined)
                            : (pagoDetalle.giftCardCodigo ?? undefined),
      descuentoTipo:  editMetodoPago === "cortesia"
                        ? "cortesia"
                        : editMetodoPago === "vip_pass"
                          ? "vip_pass"
                          : pagoDetalle.descuentoTipo,
    }
    setPagos(prev => prev.map(p => p.id === pagoDetalle.id ? { ...p, ...updated } : p))
    setPagoDetalle(prev => (prev ? { ...prev, ...updated } : null))
    setEditMetodoPago(metodoUiTrasGuardar)
    setEditMontoEfectivo(String(norm.monto_efectivo))
    setEditMontoTarjeta(String(norm.monto_tarjeta))
    setEditando(false)
  }

  const handleBuscarClienteEdicion = useCallback(async (query: string) => {
    setEditClienteBusqueda(query)
    if (!query.trim()) { setEditClienteResultados([]); return }
    setEditClienteBuscando(true)
    try {
      const res = await searchClientes(query, 8)
      setEditClienteResultados(res)
    } finally {
      setEditClienteBuscando(false)
    }
  }, [])

  const handleEliminarPago = async () => {
    if (!pagoDetalle) return
    setIsSavingPago(true)

    // Auditoría: registrar el snapshot completo ANTES de eliminar. Si falla,
    // abortar la eliminación — es mejor cancelar que eliminar sin dejar rastro.
    const log = await registrarEliminacionEnLog({
      tabla: "pagos",
      registroId: pagoDetalle.id,
      datosEliminados: pagoDetalle,
      sucursalId: pagoDetalle.sucursalId,
    })
    if (!log.success) {
      setIsSavingPago(false)
      toast.error(`No se pudo registrar la auditoría, eliminación abortada: ${log.error}`)
      return
    }

    // Pasa el citaId para que la cita vuelva a pendiente-por-cobrar
    const res = await deletePago(pagoDetalle.id, pagoDetalle.citaId || null)
    setIsSavingPago(false)
    if (!res.success) { alert(`Error: ${res.error}`); return }

    const pagosSinEliminado = pagos.filter(p => p.id !== pagoDetalle.id)
    setPagos(pagosSinEliminado)
    setResumen(calcularResumenDesdePagos(pagosSinEliminado, fecha))
    setIsDeletePagoOpen(false)
    setIsDeletePagoConfirmOpen(false)
    setPagoDetalle(null)

    // Recargar citas para que aparezca nuevamente en la lista de cobro
    if (pagoDetalle.citaId && sucursalId !== "todas") {
      const citasActualizadas = await getCitasByDateAndSucursalFromDB(fecha, sucursalId)
      setCitas(citasActualizadas)
    } else if (pagoDetalle.citaId) {
      // Admin con "todas" — recargar datos completos
      cargarDatos()
    }
  }

  // ── acciones ────────────────────────────────────────────────────────────────

  const cargarNombresLibresGastos = useCallback(async () => {
    setSugerenciasNombreLibreOpen(false)
    const nombres = await getNombresLibresGastos()
    setNombresLibresGastos(nombres)
  }, [])

  const resolverNombreLibreParaGuardar = (escrito: string): string | null => {
    const colapsado = escrito.trim().replace(/\s+/g, " ")
    if (!colapsado) return null
    const key = normalizarNombre(colapsado)
    const existente = nombresLibresGastos.find(n => normalizarNombre(n) === key)
    return existente ?? colapsado
  }

  const sugerenciasNombreLibre = (escrito: string): string[] => {
    const q = normalizarNombre(escrito)
    if (!q) return []
    return nombresLibresGastos
      .filter(n => normalizarNombre(n).includes(q))
      .slice(0, 6)
  }

  const agregarGasto = async () => {
    if (!nuevoGasto.descripcion || !nuevoGasto.monto) return

    if (!sucursalId || sucursalId === "todas") {
      toast.error("Selecciona una sucursal concreta antes de agregar un gasto")
      return
    }

    if (nuevoGasto.categoria === "capacitacion" && !nuevoGasto.diasCapacitacion) {
      toast.error("Selecciona los días de capacitación")
      return
    }

    const hora = new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })
    const nombreLibre = nuevoGasto.empleadaId
      ? null
      : resolverNombreLibreParaGuardar(nuevoGasto.empleadaNombreLibre)

    const { data, error } = await createGastoInDB({
      sucursalId,
      fecha,
      descripcion: nuevoGasto.descripcion,
      monto: parseFloat(nuevoGasto.monto),
      categoria: nuevoGasto.categoria,
      hora,
      empleadaId: nuevoGasto.empleadaId || null,
      empleadaNombreLibre: nombreLibre,
      diasCapacitacion: nuevoGasto.categoria === "capacitacion" ? nuevoGasto.diasCapacitacion : null,
    })

    if (error || !data) {
      toast.error(error ?? "Error guardando el gasto")
      return
    }

    const empleadaNombre = data.empleadaId
      ? (empleadasSucursal.find(e => e.id === data.empleadaId)?.nombre ?? data.empleadaNombre ?? null)
      : (data.empleadaNombreLibre || data.empleadaNombre || null)
    setGastos(prev => [...prev, { ...data, empleadaNombre }])
    setNuevoGasto({
      descripcion: "",
      monto: "",
      categoria: "operativo",
      empleadaId: "",
      empleadaNombreLibre: "",
      diasCapacitacion: null,
    })
    setSugerenciasNombreLibreOpen(false)
    setGastoDialogOpen(false)
    toast.success("Gasto registrado")
  }

  const abrirEdicionGasto = (gasto: Gasto) => {
    setGastoEditando(gasto)
    setEditGastoDescripcion(gasto.descripcion)
    setEditGastoMonto(String(gasto.monto))
    setEditGastoCategoria(gasto.categoria)
    setEditGastoEmpleadaId(gasto.empleadaId ?? "")
    setEditGastoEmpleadaNombreLibre(gasto.empleadaId ? "" : (gasto.empleadaNombreLibre || gasto.empleadaNombre || ""))
    setEditGastoDiasCapacitacion(gasto.diasCapacitacion ?? null)
    void cargarNombresLibresGastos()
  }

  const handleGuardarGasto = async () => {
    if (!gastoEditando) return
    if (!editGastoDescripcion.trim() || !editGastoMonto) return
    if (editGastoCategoria === "capacitacion" && !editGastoDiasCapacitacion) {
      toast.error("Selecciona los días de capacitación")
      return
    }
    setIsSavingGasto(true)

    const nombreLibre = editGastoEmpleadaId
      ? null
      : resolverNombreLibreParaGuardar(editGastoEmpleadaNombreLibre)

    const { data, error } = await updateGastoInDB(gastoEditando.id, {
      descripcion: editGastoDescripcion.trim(),
      monto: parseFloat(editGastoMonto) || gastoEditando.monto,
      categoria: editGastoCategoria,
      empleadaId: editGastoEmpleadaId || null,
      empleadaNombreLibre: nombreLibre,
      diasCapacitacion: editGastoCategoria === "capacitacion" ? editGastoDiasCapacitacion : null,
    })

    setIsSavingGasto(false)
    if (error || !data) {
      toast.error(error ?? "Error actualizando el gasto")
      return
    }

    const empleadaNombre = data.empleadaId
      ? (empleadasSucursal.find(e => e.id === data.empleadaId)?.nombre ?? data.empleadaNombre ?? null)
      : (data.empleadaNombreLibre || data.empleadaNombre || null)
    setGastos(prev => prev.map(g => g.id === data.id ? { ...data, empleadaNombre } : g))
    setSugerenciasNombreLibreOpen(false)
    setGastoEditando(null)
    toast.success("Gasto actualizado")
  }

  const handleEliminarGasto = async () => {
    if (!gastoAEliminar) return
    setIsDeletingGasto(true)

    // Auditoría: registrar el snapshot ANTES de eliminar. Si falla, abortar.
    const log = await registrarEliminacionEnLog({
      tabla: "gastos",
      registroId: gastoAEliminar.id,
      datosEliminados: gastoAEliminar,
      sucursalId: gastoAEliminar.sucursalId,
    })
    if (!log.success) {
      setIsDeletingGasto(false)
      toast.error(`No se pudo registrar la auditoría, eliminación abortada: ${log.error}`)
      return
    }

    const { error } = await deleteGastoFromDB(gastoAEliminar.id)
    setIsDeletingGasto(false)
    if (error) {
      toast.error(error)
      return
    }

    setGastos(prev => prev.filter(g => g.id !== gastoAEliminar.id))
    setIsDeleteGastoConfirmOpen(false)
    setGastoAEliminar(null)
    toast.success("Gasto eliminado")
  }

  const handleSincronizarCobrosGiftCards = async () => {
    setSyncingGcPagos(true)
    try {
      const sid = sucursalId !== "todas" ? sucursalId : undefined
      const res = await sincronizarPagosEmisionGiftCardsFaltantes({ sucursalId: sid })
      const detalle = `Gift cards revisadas: ${res.tarjetasRevisadas}. Cobros nuevos: ${res.insertados}. Omitidas (ya en pagos o cortesía): ${res.omitidos}.`

      if (res.errores.length > 0) {
        toast.error(
          `${res.errores.slice(0, 5).join(" · ")}${res.errores.length > 5 ? "…" : ""}`,
          { duration: 14_000 },
        )
      }

      if (res.tarjetasRevisadas === 0 && res.errores.length === 0) {
        toast.warning(
          `${detalle} No se obtuvo ninguna fila de gift_cards (revisa políticas RLS en Supabase o que hayas iniciado sesión).`,
          { duration: 14_000 },
        )
      } else if (res.insertados > 0) {
        toast.success(
          `${detalle} Usa la fecha de emisión en el calendario y la pestaña Cobros para ver cada movimiento.`,
          { duration: 10_000 },
        )
      } else if (res.errores.length === 0) {
        toast.message(detalle, { duration: 9000 })
      }

      await cargarDatos()
    } finally {
      setSyncingGcPagos(false)
    }
  }

  const estadoColor = (estado: string) => {
    const m: Record<string, string> = {
      "pendiente":   "bg-yellow-100 text-yellow-800 border-yellow-200",
      "confirmada":  "bg-blue-100 text-blue-800 border-blue-200",
      "en-progreso": "bg-purple-100 text-purple-800 border-purple-200",
      "completada":  "bg-green-100 text-green-800 border-green-200",
    }
    return m[estado] ?? "bg-gray-100 text-gray-700 border-gray-200"
  }

  // ── render ──────────────────────────────────────────────────────────────────
  return (
    <div className="flex gap-0 -m-6 h-[calc(100vh-4rem)]">

      {/* ════════════════════════ PANEL IZQUIERDO ══════════════════════════════ */}
      <aside className="w-56 flex-shrink-0 bg-gray-50 border-r flex flex-col overflow-y-auto">
        {/* Header */}
        <div className="p-4 border-b bg-white">
          <h2 className="font-bold text-base text-foreground mb-3">Cobros Luna27</h2>

          {/* Sucursal — selector para admins y managers con múltiples sucursales */}
          {hasMultipleSucursales ? (
            <Select value={sucursalId} onValueChange={setSucursalId}>
              <SelectTrigger className="h-8 text-xs mb-2">
                <SelectValue placeholder="Sucursal…" />
              </SelectTrigger>
              <SelectContent>
                {isAdmin && (
                  <SelectItem value="todas">Todas las sucursales</SelectItem>
                )}
                {sucursales.map(s => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.nombre.replace("Luna 27 ", "").replace("Luna27 ", "")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="h-8 text-xs mb-2 flex items-center px-2 rounded-md border bg-muted/40 text-muted-foreground font-medium truncate">
              {getSucursalById(sucursalId)?.nombre.replace("Luna 27 ", "").replace("Luna27 ", "") ?? "Mi sucursal"}
            </div>
          )}

          {/* Fecha */}
          <input
            type="date"
            value={fecha}
            onChange={e => setFecha(e.target.value)}
            className="w-full h-8 text-xs rounded-md border bg-background px-2 text-foreground"
          />
        </div>

        {/* Botones de acción */}
        <div className="p-3 space-y-2 border-b">
          <button
            onClick={() => setGastoDialogOpen(true)}
            className="w-full flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg px-3 py-2.5 transition-colors"
          >
            <Plus className="h-3.5 w-3.5 flex-shrink-0" />
            Nuevo gasto
          </button>
          <button
            onClick={() => { setCitasSeleccionadas(new Set()); setCajaOpen(true) }}
            className="w-full flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg px-3 py-2.5 transition-colors"
          >
            <ShoppingBag className="h-3.5 w-3.5 flex-shrink-0" />
            Cobro espontáneo
          </button>
          {/* <button className="w-full flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-lg px-3 py-2.5 transition-colors">
            <Gift className="h-3.5 w-3.5 flex-shrink-0" />
            Transferir saldo GC
          </button> */}
          <button
            onClick={cargarDatos}
            className="w-full flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground border rounded-lg px-3 py-2 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5 flex-shrink-0" />
            Actualizar
          </button>
          <button
            type="button"
            disabled={syncingGcPagos}
            onClick={handleSincronizarCobrosGiftCards}
            className="w-full flex items-center justify-center gap-2 text-xs font-medium text-violet-700 hover:text-violet-900 border border-violet-200 bg-violet-50 hover:bg-violet-100 rounded-lg px-3 py-2 transition-colors disabled:opacity-50"
          >
            {syncingGcPagos ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            ) : (
              <Gift className="h-3.5 w-3.5 shrink-0" />
            )}
            Registrar cobros GC faltantes
          </button>
        </div>

        {/* Resumen financiero del día */}
        <div className="p-3 flex-1 space-y-1">
          <p className="text-[10px] font-semibold uppercase text-muted-foreground tracking-wide mb-2">
            Resumen del día
          </p>

          <StatRow
            label="Servicios — Tarjeta"
            value={fmtMXN(totalTarjeta)}
            onClick={montoFilaClicable(totalTarjeta) ? () => activarOQuitarFiltroResumen("serviciosTarjeta") : undefined}
            active={filtroResumen === "serviciosTarjeta"}
          />
          <StatRow
            label="Servicios — Efectivo"
            value={fmtMXN(totalEfectivo)}
            onClick={montoFilaClicable(totalEfectivo) ? () => activarOQuitarFiltroResumen("serviciosEfectivo") : undefined}
            active={filtroResumen === "serviciosEfectivo"}
          />
          <StatRow
            label="Transferencias"
            value={fmtMXN(totalTransf)}
            onClick={montoFilaClicable(totalTransf) ? () => activarOQuitarFiltroResumen("transferencias") : undefined}
            active={filtroResumen === "transferencias"}
          />
          {totalVipPass > 0 && (
            <StatRow
              label="VIP Pass"
              value={fmtMXN(totalVipPass)}
              onClick={montoFilaClicable(totalVipPass) ? () => activarOQuitarFiltroResumen("vipPass") : undefined}
              active={filtroResumen === "vipPass"}
            />
          )}
          {totalGiftCard > 0 && (
            <StatRow
              label="Gift Card (informativo)"
              value={fmtMXN(totalGiftCard)}
              onClick={montoFilaClicable(totalGiftCard) ? () => activarOQuitarFiltroResumen("giftCard") : undefined}
              active={filtroResumen === "giftCard"}
            />
          )}
          {totalOtro > 0 && (
            <StatRow
              label="Otros medios / mixto"
              value={fmtMXN(totalOtro)}
              onClick={montoFilaClicable(totalOtro) ? () => activarOQuitarFiltroResumen("otros") : undefined}
              active={filtroResumen === "otros"}
            />
          )}
          <StatRow
            label="Propinas"
            value={fmtMXN(totalPropinas)}
            onClick={montoFilaClicable(totalPropinas) ? () => activarOQuitarFiltroResumen("propinas") : undefined}
            active={filtroResumen === "propinas"}
          />
          <StatRow
            label="Descuentos"
            value={fmtMXN(totalDescuentos)}
            onClick={montoFilaClicable(totalDescuentos) ? () => activarOQuitarFiltroResumen("descuentos") : undefined}
            active={filtroResumen === "descuentos"}
          />

          <Separator className="my-2" />

          <StatRow
            label="Gastos del día"
            value={fmtMXN(totalGastos)}
            onClick={montoFilaClicable(totalGastos) ? () => setTabPrincipal("gastos") : undefined}
          />

          <Separator className="my-2" />

          <StatRow
            label="Total Efectivo"
            value={fmtMXN(totalEfectivoNeto)}
            highlight
            onClick={montoFilaClicable(totalEfectivoNeto) ? () => activarOQuitarFiltroResumen("totalEfectivo") : undefined}
            active={filtroResumen === "totalEfectivo"}
          />
          <StatRow
            label="Total Tarjeta"
            value={fmtMXN(totalTarjeta)}
            highlight
            onClick={montoFilaClicable(totalTarjeta) ? () => activarOQuitarFiltroResumen("totalTarjeta") : undefined}
            active={filtroResumen === "totalTarjeta"}
          />
          <StatRow
            label="Total Transferencia"
            value={fmtMXN(totalTransf)}
            highlight
            onClick={montoFilaClicable(totalTransf) ? () => activarOQuitarFiltroResumen("totalTransferencia") : undefined}
            active={filtroResumen === "totalTransferencia"}
          />
          <StatRow
            label="Total"
            value={fmtMXN(totalNeto)}
            highlight
            onClick={montoFilaClicable(totalNeto) ? clicTotalResumen : undefined}
          />
        </div>

        {/* Contador de pendientes */}
        <div className="p-3 border-t bg-white">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Por cobrar hoy</span>
            <Badge variant="secondary" className="text-orange-700 bg-orange-50 border-orange-200">
              {citasPendientes.length} citas
            </Badge>
          </div>
          <p className="text-sm font-bold text-orange-600 mt-0.5">
            {fmtMXN(citasPendientes.reduce((s, c) => s + c.precio, 0))}
          </p>
        </div>
      </aside>

      {/* ════════════════════════ ÁREA PRINCIPAL ═══════════════════════════════ */}
      <main className="flex-1 flex flex-col overflow-hidden bg-background">
        <Tabs value={tabPrincipal} onValueChange={setTabPrincipal} className="flex flex-col h-full">
          {/* Barra de tabs */}
          <div className="px-4 pt-4 border-b bg-background flex-shrink-0">
            <TabsList className="h-9">
              <TabsTrigger value="pendientes" className="text-xs">
                Servicios por cobrar
                {citasPendientes.length > 0 && (
                  <span className="ml-1.5 bg-orange-500 text-white text-[10px] rounded-full px-1.5 py-0.5 leading-none">
                    {citasPendientes.length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="cobros" className="text-xs">
                Cobros
                {cobrosCompletadosCount > 0 && (
                  <span className="ml-1.5 bg-emerald-600 text-white text-[10px] rounded-full px-1.5 py-0.5 leading-none">
                    {cobrosCompletadosCount}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="giftcards" className="text-xs">
                Giftcards cobradas
                {giftCardsCobradasCount > 0 && (
                  <span className="ml-1.5 bg-violet-600 text-white text-[10px] rounded-full px-1.5 py-0.5 leading-none">
                    {giftCardsCobradasCount}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="gastos" className="text-xs">
                Gastos del día
                {gastos.length > 0 && (
                  <span className="ml-1.5 bg-red-500 text-white text-[10px] rounded-full px-1.5 py-0.5 leading-none">
                    {gastos.length}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>
          </div>

          {/* ─── TAB: Servicios por cobrar ─────────────────────────────────── */}
          <TabsContent value="pendientes" className="flex-1 overflow-hidden m-0 flex flex-col">

            {/* Barra de búsqueda + selección masiva */}
            <div className="px-4 pt-4 pb-3 border-b bg-background flex-shrink-0 space-y-2">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Buscar cliente, empleada o servicio…"
                    value={busquedaCitas}
                    onChange={e => { setBusquedaCitas(e.target.value); setCitasSeleccionadas(new Set()) }}
                    className="pl-9 h-8 text-xs"
                  />
                </div>
                {citasPendientesFiltradas.length > 0 && (
                  <button
                    onClick={toggleTodas}
                    className="text-xs text-primary underline underline-offset-2 whitespace-nowrap"
                  >
                    {citasPendientesFiltradas.every(c => citasSeleccionadas.has(c.id))
                      ? "Deseleccionar todas"
                      : "Seleccionar todas"}
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {new Date(fecha + "T12:00:00").toLocaleDateString("es-MX", {
                    weekday: "long", day: "numeric", month: "long",
                  })}
                  {" · "}
                  <span className="font-medium text-foreground">
                    {citasPendientesFiltradas.length} por cobrar
                  </span>
                </span>
              </div>
            </div>

            {/* Lista de citas */}
            <div className="flex-1 overflow-y-auto">
              {isLoading ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : !sucursalId || (sucursalId === "todas" && !isAdmin) ? (
                <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                  <Receipt className="h-10 w-10 mb-3 opacity-20" />
                  <p className="text-sm font-medium">Selecciona una sucursal</p>
                  <p className="text-xs mt-1">Elige la sucursal en el panel izquierdo para ver las citas del día</p>
                </div>
              ) : citasPendientesFiltradas.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                  <Receipt className="h-10 w-10 mb-3 opacity-20" />
                  <p className="text-sm">Sin servicios pendientes por cobrar</p>
                  <p className="text-xs mt-1">Cambia la fecha o el filtro de búsqueda</p>
                </div>
              ) : (
                <div className="divide-y">
                  {citasPendientesFiltradas.map((cita) => {
                    const seleccionada = citasSeleccionadas.has(cita.id)
                    return (
                      <div
                        key={cita.id}
                        onClick={() => toggleCita(cita.id)}
                        className={cn(
                          "flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors select-none",
                          seleccionada
                            ? "bg-emerald-50 hover:bg-emerald-100 border-l-4 border-l-emerald-500"
                            : "hover:bg-muted/40 border-l-4 border-l-transparent",
                        )}
                      >
                        {/* Checkbox */}
                        <div className={cn(
                          "h-5 w-5 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors",
                          seleccionada
                            ? "bg-emerald-600 border-emerald-600"
                            : "border-gray-300 bg-white",
                        )}>
                          {seleccionada && (
                            <svg className="h-3 w-3 text-white" viewBox="0 0 12 12" fill="none">
                              <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                        </div>

                        {/* Info principal */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <p className="text-sm font-semibold truncate">{cita.clienteNombre}</p>
                            {/* Badge de estado clickeable */}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  onClick={e => e.stopPropagation()}
                                  className={cn(
                                    "flex items-center gap-0.5 text-[10px] border rounded-full px-2 py-0.5 font-medium flex-shrink-0 hover:opacity-80 transition-opacity",
                                    estadoColor(cita.estado),
                                  )}
                                >
                                  {cita.estado.replace("-", " ")}
                                  <ChevronDown className="h-2.5 w-2.5 ml-0.5" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start" className="w-40" onClick={e => e.stopPropagation()}>
                                {ESTADOS_CITA.map(est => (
                                  <DropdownMenuItem
                                    key={est.value}
                                    className="text-xs cursor-pointer"
                                    onClick={() => handleCambiarEstadoRapido(cita, est.value)}
                                  >
                                    <span className={cn("h-2 w-2 rounded-full mr-2 flex-shrink-0 border", est.color)} />
                                    {est.label}
                                  </DropdownMenuItem>
                                ))}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                          <p className="text-xs text-muted-foreground truncate">{cita.servicioNombre}</p>
                        </div>

                        {/* Empleada */}
                        <div className="hidden sm:block text-center flex-shrink-0 w-28">
                          <p className="text-xs text-muted-foreground truncate">{cita.empleadoNombre}</p>
                          <p className="text-xs tabular-nums text-muted-foreground/70">
                            {cita.horaInicio} – {cita.horaFin}
                          </p>
                        </div>

                        {/* Precio */}
                        <div className="flex-shrink-0 text-right">
                          <p className="text-sm font-bold tabular-nums">{fmtMXN(cita.precio)}</p>
                        </div>

                        {/* Botones de acción */}
                        <div className="flex-shrink-0 flex gap-0.5">
                          <button
                            onClick={e => { e.stopPropagation(); abrirDetalleCita(cita) }}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-violet-600 hover:bg-violet-50 transition-colors"
                            title="Ver detalle"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            onClick={e => { e.stopPropagation(); abrirDetalleCita(cita); setEditandoCita(true) }}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            title="Editar"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Barra flotante de cobro cuando hay selección */}
            {citasSeleccionadas.size > 0 && (
              <div className="flex-shrink-0 border-t bg-emerald-700 text-white px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">
                    {citasSeleccionadas.size} servicio{citasSeleccionadas.size > 1 ? "s" : ""} seleccionado{citasSeleccionadas.size > 1 ? "s" : ""}
                  </p>
                  <p className="text-xs text-emerald-200">Total: {fmtMXN(totalSeleccionado)}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setCitasSeleccionadas(new Set())}
                    className="text-xs text-emerald-200 hover:text-white underline"
                  >
                    Limpiar
                  </button>
                  <Button
                    size="sm"
                    className="h-8 bg-white text-emerald-700 hover:bg-emerald-50 font-semibold text-xs"
                    onClick={abrirCajaConSeleccion}
                  >
                    <Wallet className="h-3.5 w-3.5 mr-1.5" />
                    Cobrar {citasSeleccionadas.size > 1 ? `(${citasSeleccionadas.size})` : ""}
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          {/* ─── TAB: Cobros ───────────────────────────────────────────────── */}
          <TabsContent value="cobros" className="flex-1 overflow-auto m-0 p-4">
            {/* Buscador + filtro por tipo */}
            <div className="flex gap-2 mb-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar por cliente o empleada…"
                  value={busqueda}
                  onChange={e => setBusqueda(e.target.value)}
                  className="pl-9 h-9 text-sm"
                />
              </div>
              <Select value={tipoFiltroCobros} onValueChange={v => setTipoFiltroCobros(v as typeof tipoFiltroCobros)}>
                <SelectTrigger className="h-9 text-sm w-[160px] shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos los cobros</SelectItem>
                  <SelectItem value="cortesia">Cortesía</SelectItem>
                  <SelectItem value="garantia">Garantía</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {filtroResumen && (
              <div className="mb-3 flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-1.5 text-xs">
                <span>
                  Filtrando por: {ETIQUETA_FILTRO_RESUMEN[filtroResumen]} · {pagosFiltrados.length} cobros · Suma: {fmtMXN(sumaFiltroResumen)}
                </span>
                <button
                  type="button"
                  onClick={quitarFiltroResumen}
                  className="shrink-0 text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
                >
                  Quitar filtro ×
                </button>
              </div>
            )}
            <div className="rounded-lg border overflow-hidden">
              <div className="px-4 py-3 bg-muted/40 border-b flex items-center justify-between">
                <p className="text-sm font-semibold">Cobros del día</p>
                <span className="text-xs text-muted-foreground">{pagosFiltrados.length} registros</span>
              </div>
              {isLoading ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : pagosFiltrados.length === 0 ? (
                filtroResumen ? (
                  <div className="flex flex-col items-center justify-center py-20 text-muted-foreground px-4">
                    <CreditCard className="h-10 w-10 mb-3 opacity-30" />
                    <p className="text-sm font-medium text-center">Ningún cobro coincide con este filtro</p>
                    <button
                      type="button"
                      onClick={quitarFiltroResumen}
                      className="mt-3 text-xs text-foreground underline-offset-2 hover:underline"
                    >
                      Quitar filtro ×
                    </button>
                  </div>
                ) : (
                <div className="flex flex-col items-center justify-center py-20 text-muted-foreground px-4">
                  <CreditCard className="h-10 w-10 mb-3 opacity-30" />
                  <p className="text-sm font-medium text-center">Sin cobros registrados para esta fecha y sucursal</p>
                  <p className="text-xs mt-2 text-center max-w-md">
                    Las <strong>ventas y recargas de gift card</strong> aparecen aquí (pestaña <strong>Cobros</strong>), no en «Servicios por cobrar».
                    Si la tarjeta se vendió <strong>antes</strong> de activar el registro automático, usa en el panel izquierdo{" "}
                    <strong>Registrar cobros GC faltantes</strong> y luego elige la <strong>fecha de emisión</strong> de la tarjeta en el calendario.
                  </p>
                </div>
                )
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/20">
                      <TableHead className="text-xs">Hora</TableHead>
                      <TableHead className="text-xs">Cliente</TableHead>
                      <TableHead className="text-xs">Empleada</TableHead>
                      <TableHead className="text-xs">Servicios</TableHead>
                      <TableHead className="text-xs">Método</TableHead>
                      <TableHead className="text-xs">Propina</TableHead>
                      <TableHead className="text-xs text-right">Total</TableHead>
                      <TableHead className="text-xs w-[60px]"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagosFiltrados.map(pago => (
                      <TableRow
                        key={pago.id}
                        className={cn("hover:bg-muted/30", pago.excluirDeTotales && "opacity-70")}
                      >
                        <TableCell className="text-xs text-muted-foreground tabular-nums">{pago.hora?.slice(0, 5)}</TableCell>
                        <TableCell className="text-sm font-medium">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{pago.clienteNombre}</span>
                            {pago.ventaSaldoGcEnLinea && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-sky-300 text-sky-800 bg-sky-50">
                                Tienda en línea
                              </Badge>
                            )}
                            {pago.excluirDeTotales && !pago.ventaSaldoGcEnLinea && (
                              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-gray-100 text-gray-600 border-gray-200">
                                Excluido del total
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{pago.empleadoNombre}</TableCell>
                        <TableCell className="text-xs max-w-[220px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate">{pago.servicios.join(", ")}</span>
                            {esVentaSaldoGiftCard(pago) && !pago.ventaSaldoGcEnLinea && (
                              <Badge variant="outline" className="text-[10px] shrink-0 px-1 py-0 border-violet-300 text-violet-800 bg-violet-50">
                                Venta saldo
                              </Badge>
                            )}
                            {esRecargaSaldoGiftCard(pago) && (
                              <Badge variant="outline" className="text-[10px] shrink-0 px-1 py-0 border-emerald-300 text-emerald-800 bg-emerald-50">
                                Recarga saldo
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {(() => {
                            const d = distribuirMontoPago(pago)
                            const isVip = pago.descuentoTipo === "vip_pass"
                            const isGC = !isVip && (!!pago.giftCardCodigo || pago.descuentoTipo === "gift_card")
                            const isCortesia = esPagoCortesia(pago)
                            const isGarantia = !isCortesia && esPagoGarantia(pago)
                            const lbl = isGarantia ? "Garantía" : etiquetaMetodosPago(pago)
                            const soloOtro = d.otro > 0.009 && !(d.efectivo > 0.009 || d.tarjeta > 0.009 || d.transferencia > 0.009)
                            return (
                              <span className={cn(
                                "inline-flex items-center gap-1 flex-wrap text-xs border rounded px-1.5 py-0.5 max-w-[200px]",
                                isVip && "border-amber-300 bg-amber-50 text-amber-700",
                                isGC && "border-violet-300 bg-violet-50 text-violet-700",
                                isCortesia && "border-gray-200 bg-gray-50 text-gray-500",
                                isGarantia && "border-teal-300 bg-teal-50 text-teal-700",
                              )}>
                                {d.efectivo > 0.009 && <Banknote className="h-3 w-3 text-emerald-500 shrink-0" aria-hidden />}
                                {d.tarjeta > 0.009 && <CreditCard className="h-3 w-3 text-blue-500 shrink-0" aria-hidden />}
                                {d.transferencia > 0.009 && <ArrowLeftRight className="h-3 w-3 text-indigo-500 shrink-0" aria-hidden />}
                                {isGarantia && <ShieldCheck className="h-3 w-3 text-teal-600 shrink-0" aria-hidden />}
                                {soloOtro && (
                                  isVip
                                    ? <Star className="h-3 w-3 text-amber-500 shrink-0" aria-hidden />
                                    : isGC
                                      ? <Gift className="h-3 w-3 text-violet-500 shrink-0" aria-hidden />
                                      : isCortesia
                                        ? null
                                        : isGarantia
                                          ? null
                                          : <Wallet className="h-3 w-3 text-muted-foreground shrink-0" aria-hidden />
                                )}
                                {isCortesia && !soloOtro && (
                                  <span className="text-gray-400 text-[10px] leading-none">✕</span>
                                )}
                                <span className="leading-tight">{lbl}</span>
                              </span>
                            )
                          })()}
                        </TableCell>
                        <TableCell className="text-xs font-medium">
                          {(pago.propina ?? 0) > 0
                            ? <span className="text-amber-600">+{fmtMXN(pago.propina!)}</span>
                            : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-sm">{fmtMXN(pago.monto)}</TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-violet-600"
                                aria-label="Acciones del cobro"
                              >
                                <MoreVertical className="h-3.5 w-3.5" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              <DropdownMenuItem
                                className="text-xs cursor-pointer"
                                onClick={() => abrirDetallePago(pago)}
                              >
                                <Eye className="h-3.5 w-3.5 mr-2" />
                                Ver detalle
                              </DropdownMenuItem>
                              {isAdmin && (
                                <DropdownMenuItem
                                  className="text-xs cursor-pointer"
                                  onClick={() => {
                                    abrirDetallePago(pago)
                                    setEditando(true)
                                  }}
                                >
                                  <Pencil className="h-3.5 w-3.5 mr-2" />
                                  Editar
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </TabsContent>

          {/* ─── TAB: Giftcards ────────────────────────────────────────────── */}
          <TabsContent value="giftcards" className="flex-1 overflow-auto m-0 p-4">
            <div className="rounded-lg border overflow-hidden">
              <div className="px-4 py-3 bg-muted/40 border-b">
                <p className="text-sm font-semibold">Giftcards cobradas hoy</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Cobros donde el cliente pagó con gift card (no incluye venta de tarjetas nuevas).
                </p>
              </div>
              {(() => {
                const gcPagos = pagos.filter(esPagoGiftCardCobrada)
                return gcPagos.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                    <Gift className="h-10 w-10 mb-3 opacity-30" />
                    <p className="text-sm">Sin pagos con gift card hoy</p>
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/20">
                        <TableHead className="text-xs">Hora</TableHead>
                        <TableHead className="text-xs">Cliente</TableHead>
                        <TableHead className="text-xs">Servicios</TableHead>
                        <TableHead className="text-xs">Folio GC</TableHead>
                        <TableHead className="text-xs text-right">Monto</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {gcPagos.map(p => (
                        <TableRow
                          key={p.id}
                          className="hover:bg-muted/30 cursor-pointer"
                          onClick={() => abrirDetallePago(p)}
                        >
                          <TableCell className="text-xs tabular-nums">{p.hora}</TableCell>
                          <TableCell className="text-sm font-medium">{p.clienteNombre}</TableCell>
                          <TableCell className="text-xs max-w-[180px] truncate">{p.servicios.join(", ")}</TableCell>
                          <TableCell className="text-xs">
                            {folioGiftCardCobrada(p) ? (
                              <span className="inline-flex items-center gap-1 text-xs border border-violet-200 rounded px-1.5 py-0.5 bg-violet-50 text-violet-700 font-mono">
                                {folioGiftCardCobrada(p)}
                              </span>
                            ) : "—"}
                          </TableCell>
                          <TableCell className="text-right font-semibold text-sm">{fmtMXN(montoGiftCardCobrada(p))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )
              })()}
            </div>
          </TabsContent>

          {/* ─── TAB: Gastos ───────────────────────────────────────────────── */}
          <TabsContent value="gastos" className="flex-1 overflow-auto m-0 p-4">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-sm font-semibold">Gastos del día</p>
                <p className="text-xs text-muted-foreground">Total: {fmtMXN(totalGastos)}</p>
              </div>
              <Button size="sm" onClick={() => setGastoDialogOpen(true)} className="h-8 text-xs">
                <Plus className="h-3.5 w-3.5 mr-1" />
                Nuevo gasto
              </Button>
            </div>
            <div className="rounded-lg border overflow-hidden">
              {gastos.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                  <Banknote className="h-10 w-10 mb-3 opacity-30" />
                  <p className="text-sm">Sin gastos registrados hoy</p>
                  <p className="text-xs mt-1">Usa "Nuevo gasto" para registrar un egreso</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/20">
                      <TableHead className="text-xs">Hora</TableHead>
                      <TableHead className="text-xs">Descripción</TableHead>
                      <TableHead className="text-xs">Categoría</TableHead>
                      <TableHead className="text-xs text-right">Monto</TableHead>
                      {(isAdmin || isSuperAdmin) && <TableHead className="text-xs w-[80px]"></TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {gastos.map(g => (
                      <TableRow key={g.id} className="hover:bg-muted/30">
                        <TableCell className="text-xs tabular-nums text-muted-foreground">{g.hora}</TableCell>
                        <TableCell className="text-sm">{g.descripcion}</TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-0.5">
                            <span className="text-xs border rounded px-1.5 py-0.5 capitalize text-muted-foreground w-fit">
                              {g.categoria}
                            </span>
                            {g.empleadaNombre && (
                              <span className="text-[11px] text-muted-foreground">{g.empleadaNombre}</span>
                            )}
                            {g.articulo && (
                              <span className="text-[11px] text-muted-foreground italic">{g.articulo}</span>
                            )}
                            {(() => {
                              const etiqueta = etiquetaCapacitacionGasto(g)
                              return etiqueta ? (
                                <span className="text-[11px] text-muted-foreground">{etiqueta}</span>
                              ) : null
                            })()}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-semibold text-red-600">{fmtMXN(g.monto)}</TableCell>
                        {(isAdmin || isSuperAdmin) && (
                          <TableCell>
                            <div className="flex justify-end gap-0.5">
                              <button
                                onClick={() => abrirEdicionGasto(g)}
                                className="p-1.5 rounded-md text-muted-foreground hover:text-blue-600 hover:bg-blue-50 transition-colors"
                                title="Editar gasto"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => setGastoAEliminar(g)}
                                className="p-1.5 rounded-md text-muted-foreground hover:text-red-600 hover:bg-red-50 transition-colors"
                                title="Eliminar gasto"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </main>

      {/* ════ DIALOG: Nuevo gasto ═════════════════════════════════════════════ */}
      <Dialog
        open={gastoDialogOpen}
        onOpenChange={open => {
          setGastoDialogOpen(open)
          if (open) {
            void cargarNombresLibresGastos()
          } else {
            setSugerenciasNombreLibreOpen(false)
            setNuevoGasto({
              descripcion: "",
              monto: "",
              categoria: "operativo",
              empleadaId: "",
              empleadaNombreLibre: "",
              diasCapacitacion: null,
            })
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Registrar gasto</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div>
              <Label className="text-xs">Descripción</Label>
              <Input
                placeholder="Ej: Materiales, limpieza…"
                value={nuevoGasto.descripcion}
                onChange={e => setNuevoGasto(p => ({ ...p, descripcion: e.target.value }))}
                className="h-9 text-sm mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Monto (MXN)</Label>
              <Input
                type="number"
                min="0"
                step="any"
                placeholder="0.00"
                value={nuevoGasto.monto}
                onChange={e => setNuevoGasto(p => ({ ...p, monto: e.target.value }))}
                className="h-9 text-sm mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Categoría</Label>
              <Select
                value={nuevoGasto.categoria}
                onValueChange={v => setNuevoGasto(p => ({
                  ...p,
                  categoria: v,
                  diasCapacitacion: v === "capacitacion" ? p.diasCapacitacion : null,
                }))}
              >
                <SelectTrigger className="h-9 text-sm mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIAS_GASTO.map(c => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs">Empleada</Label>
              <Select
                value={nuevoGasto.empleadaId || "__none__"}
                onValueChange={v => {
                  setNuevoGasto(p => ({
                    ...p,
                    empleadaId: v === "__none__" ? "" : v,
                    empleadaNombreLibre: v === "__none__" ? p.empleadaNombreLibre : "",
                  }))
                  if (v !== "__none__") setSugerenciasNombreLibreOpen(false)
                }}
              >
                <SelectTrigger className="h-9 text-sm mt-1">
                  <SelectValue placeholder="Seleccionar empleada…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Sin asignar</SelectItem>
                  {empleadasSucursal.map(e => (
                    <SelectItem key={e.id} value={e.id}>{e.nombre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="mt-2">
                <Label className="text-xs text-muted-foreground">Otra persona (no en el sistema)</Label>
                <div className="relative mt-1">
                  <Input
                    placeholder="Escribe el nombre…"
                    value={nuevoGasto.empleadaNombreLibre}
                    onChange={e => {
                      setNuevoGasto(p => ({
                        ...p,
                        empleadaNombreLibre: e.target.value,
                        empleadaId: e.target.value.trim() ? "" : p.empleadaId,
                      }))
                      setSugerenciasNombreLibreOpen(true)
                    }}
                    onFocus={() => setSugerenciasNombreLibreOpen(true)}
                    className="h-9 text-sm"
                  />
                  {sugerenciasNombreLibreOpen && sugerenciasNombreLibre(nuevoGasto.empleadaNombreLibre).length > 0 && (
                    <div className="absolute z-50 w-full bg-white border rounded-md shadow-md mt-1 max-h-40 overflow-y-auto">
                      {sugerenciasNombreLibre(nuevoGasto.empleadaNombreLibre).map(nombre => (
                        <button
                          key={nombre}
                          type="button"
                          className="w-full text-left px-3 py-1.5 text-sm hover:bg-muted/50"
                          onMouseDown={e => e.preventDefault()}
                          onClick={() => {
                            setNuevoGasto(p => ({
                              ...p,
                              empleadaNombreLibre: nombre,
                              empleadaId: "",
                            }))
                            setSugerenciasNombreLibreOpen(false)
                          }}
                        >
                          {nombre}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Campos extra según categoría */}
            {nuevoGasto.categoria === "capacitacion" && (
              <div>
                <Label className="text-xs">Días de capacitación</Label>
                <Select
                  value={nuevoGasto.diasCapacitacion != null ? String(nuevoGasto.diasCapacitacion) : undefined}
                  onValueChange={v => setNuevoGasto(p => ({ ...p, diasCapacitacion: Number(v) }))}
                >
                  <SelectTrigger className="h-9 text-sm mt-1">
                    <SelectValue placeholder="Seleccionar días…" />
                  </SelectTrigger>
                  <SelectContent>
                    {DIAS_CAPACITACION_OPCIONES.map(d => (
                      <SelectItem key={d} value={String(d)}>
                        {fmtDiasCapacitacion(d)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <Button variant="outline" className="flex-1 h-9 text-sm" onClick={() => setGastoDialogOpen(false)}>
                Cancelar
              </Button>
              <Button className="flex-1 h-9 text-sm bg-blue-600 hover:bg-blue-700" onClick={agregarGasto}>
                Guardar gasto
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ════ DIALOG: Editar gasto ════════════════════════════════════════════ */}
      <Dialog open={!!gastoEditando} onOpenChange={v => {
        if (!v) {
          setGastoEditando(null)
          setSugerenciasNombreLibreOpen(false)
        }
      }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Editar gasto</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div>
              <Label className="text-xs">Descripción</Label>
              <Input
                placeholder="Ej: Materiales, limpieza…"
                value={editGastoDescripcion}
                onChange={e => setEditGastoDescripcion(e.target.value)}
                className="h-9 text-sm mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Monto (MXN)</Label>
              <Input
                type="number"
                min="0"
                step="any"
                placeholder="0.00"
                value={editGastoMonto}
                onChange={e => setEditGastoMonto(e.target.value)}
                className="h-9 text-sm mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Categoría</Label>
              <Select
                value={editGastoCategoria}
                onValueChange={v => {
                  setEditGastoCategoria(v)
                  if (v !== "capacitacion") setEditGastoDiasCapacitacion(null)
                }}
              >
                <SelectTrigger className="h-9 text-sm mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIAS_GASTO.map(c => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs">Empleada</Label>
              <Select
                value={editGastoEmpleadaId || "__none__"}
                onValueChange={v => {
                  const id = v === "__none__" ? "" : v
                  setEditGastoEmpleadaId(id)
                  if (id) {
                    setEditGastoEmpleadaNombreLibre("")
                    setSugerenciasNombreLibreOpen(false)
                  }
                }}
              >
                <SelectTrigger className="h-9 text-sm mt-1">
                  <SelectValue placeholder="Seleccionar empleada…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Sin asignar</SelectItem>
                  {empleadasSucursal.map(e => (
                    <SelectItem key={e.id} value={e.id}>{e.nombre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="mt-2">
                <Label className="text-xs text-muted-foreground">Otra persona (no en el sistema)</Label>
                <div className="relative mt-1">
                  <Input
                    placeholder="Escribe el nombre…"
                    value={editGastoEmpleadaNombreLibre}
                    onChange={e => {
                      setEditGastoEmpleadaNombreLibre(e.target.value)
                      if (e.target.value.trim()) setEditGastoEmpleadaId("")
                      setSugerenciasNombreLibreOpen(true)
                    }}
                    onFocus={() => setSugerenciasNombreLibreOpen(true)}
                    className="h-9 text-sm"
                  />
                  {sugerenciasNombreLibreOpen && sugerenciasNombreLibre(editGastoEmpleadaNombreLibre).length > 0 && (
                    <div className="absolute z-50 w-full bg-white border rounded-md shadow-md mt-1 max-h-40 overflow-y-auto">
                      {sugerenciasNombreLibre(editGastoEmpleadaNombreLibre).map(nombre => (
                        <button
                          key={nombre}
                          type="button"
                          className="w-full text-left px-3 py-1.5 text-sm hover:bg-muted/50"
                          onMouseDown={e => e.preventDefault()}
                          onClick={() => {
                            setEditGastoEmpleadaNombreLibre(nombre)
                            setEditGastoEmpleadaId("")
                            setSugerenciasNombreLibreOpen(false)
                          }}
                        >
                          {nombre}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Campos extra según categoría */}
            {editGastoCategoria === "capacitacion" && (
              <div>
                <Label className="text-xs">Días de capacitación</Label>
                <Select
                  value={editGastoDiasCapacitacion != null ? String(editGastoDiasCapacitacion) : undefined}
                  onValueChange={v => setEditGastoDiasCapacitacion(Number(v))}
                >
                  <SelectTrigger className="h-9 text-sm mt-1">
                    <SelectValue placeholder="Seleccionar días…" />
                  </SelectTrigger>
                  <SelectContent>
                    {DIAS_CAPACITACION_OPCIONES.map(d => (
                      <SelectItem key={d} value={String(d)}>
                        {fmtDiasCapacitacion(d)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <Button variant="outline" className="flex-1 h-9 text-sm" onClick={() => setGastoEditando(null)} disabled={isSavingGasto}>
                Cancelar
              </Button>
              <Button className="flex-1 h-9 text-sm bg-blue-600 hover:bg-blue-700" onClick={handleGuardarGasto} disabled={isSavingGasto}>
                {isSavingGasto ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
                Guardar cambios
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ════ DIALOG CONFIRMAR ELIMINACIÓN DE GASTO — PASO 1 ══════════════════ */}
      <Dialog open={!!gastoAEliminar && !isDeleteGastoConfirmOpen} onOpenChange={v => { if (!v) setGastoAEliminar(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5" /> ¿Estás seguro de que quieres eliminar este gasto?
            </DialogTitle>
          </DialogHeader>
          {gastoAEliminar && (
            <div className="space-y-4 pt-1 text-sm">
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-1">
                <p><span className="text-muted-foreground">Descripción:</span> <strong>{gastoAEliminar.descripcion}</strong></p>
                <p><span className="text-muted-foreground">Categoría:</span> <span className="capitalize">{gastoAEliminar.categoria}</span></p>
                <p><span className="text-muted-foreground">Monto:</span> <strong className="text-red-700">{fmtMXN(gastoAEliminar.monto)}</strong></p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setGastoAEliminar(null)}
                >
                  Cancelar
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  onClick={() => setIsDeleteGastoConfirmOpen(true)}
                >
                  Sí, eliminar
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ════ DIALOG CONFIRMAR ELIMINACIÓN DE GASTO — PASO 2 (FINAL) ══════════ */}
      <Dialog open={isDeleteGastoConfirmOpen} onOpenChange={v => { setIsDeleteGastoConfirmOpen(v); if (!v) setGastoAEliminar(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5" /> Esta acción no se puede deshacer
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-1 text-sm">
            <p className="text-muted-foreground">
              ¿Confirmas la eliminación de este gasto? Se eliminará de forma permanente y no se puede deshacer.
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => setIsDeleteGastoConfirmOpen(false)}
                disabled={isDeletingGasto}
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                className="flex-1"
                onClick={handleEliminarGasto}
                disabled={isDeletingGasto}
              >
                {isDeletingGasto
                  ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  : <Trash2 className="h-4 w-4 mr-1.5" />}
                Confirmar eliminación
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ════ CAJA DIALOG ════════════════════════════════════════════════════ */}
      <CajaDialog
        open={cajaOpen}
        onOpenChange={(v) => {
          setCajaOpen(v)
          if (!v) setCitasSeleccionadas(new Set())
        }}
        sucursalIdInicial={sucursalId !== "todas" ? sucursalId : ""}
        clienteNombre={citasACobrar[0]?.clienteNombre ?? ""}
        clienteId={citasACobrar[0]?.clienteId ?? ""}
        citasIniciales={citasACobrar.map(c => ({
          id: c.id,
          clienteId: c.clienteId,
          clienteNombre: c.clienteNombre,
          servicioNombre: c.servicioNombre,
          precio: c.precio,
          empleadoId: c.empleadoId,
        }))}
        onPagoCompletado={() => {
          cargarDatos()
          setCajaOpen(false)
          setCitasSeleccionadas(new Set())
        }}
      />

      {/* ════ DIALOG DETALLE / EDICIÓN DE CITA ══════════════════════════════════ */}
      <Dialog open={!!citaDetalle} onOpenChange={v => { if (!v) { setCitaDetalle(null); setEditandoCita(false); setIsCancelCitaOpen(false); setIsCancelCitaConfirmOpen(false) } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-emerald-600" />
              {editandoCita ? "Editar servicio" : "Detalle del servicio"}
            </DialogTitle>
          </DialogHeader>
          {citaDetalle && (
            <div className="space-y-4 text-sm">
              {/* Info fija */}
              <div className="grid grid-cols-2 gap-3 bg-muted/40 rounded-lg p-3">
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground font-semibold">Cliente</p>
                  <p className="font-medium">{citaDetalle.clienteNombre}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground font-semibold">Empleada</p>
                  <p className="font-medium">{citaDetalle.empleadoNombre}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground font-semibold">Servicio</p>
                  <p className="font-medium">{citaDetalle.servicioNombre}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground font-semibold">Horario</p>
                  <p className="font-medium tabular-nums">{citaDetalle.horaInicio} – {citaDetalle.horaFin}</p>
                </div>
              </div>

              {/* Estado — editable */}
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground font-semibold">Estado</Label>
                {editandoCita ? (
                  <select
                    value={editCitaEstado}
                    onChange={e => setEditCitaEstado(e.target.value)}
                    className="mt-1 w-full h-8 rounded-md border border-input bg-background px-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                  >
                    <option value="pendiente">Pendiente</option>
                    <option value="confirmada">Confirmada</option>
                    <option value="en-progreso">En progreso</option>
                    <option value="completada">Completada</option>
                  </select>
                ) : (
                  <span className={cn("mt-1 text-[10px] border rounded-full px-2 py-0.5 font-medium inline-block", estadoColor(citaDetalle.estado))}>
                    {citaDetalle.estado.replace("-", " ")}
                  </span>
                )}
              </div>

              <Separator />

              {/* Precio — editable */}
              <div className="flex justify-between items-center font-bold text-base">
                <span>Total a cobrar</span>
                {editandoCita ? (
                  <div className="relative w-32">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                    <Input type="number" min="0" step="any" value={editCitaPrecio} onChange={e => setEditCitaPrecio(e.target.value)} className="h-8 text-sm pl-6 text-right font-bold" />
                  </div>
                ) : (
                  <span className="text-emerald-700">{fmtMXN(citaDetalle.precio)}</span>
                )}
              </div>

              {/* Notas — editable */}
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground font-semibold">Notas</Label>
                {editandoCita ? (
                  <Textarea value={editCitaNotas} onChange={e => setEditCitaNotas(e.target.value)} className="mt-1 text-sm resize-none" rows={2} placeholder="Instrucciones, recordatorios…" />
                ) : (
                  <p className="mt-0.5 text-sm text-muted-foreground">{citaDetalle.notas || "—"}</p>
                )}
              </div>

              {/* Botones */}
              {editandoCita ? (
                <div className="flex gap-2 pt-1">
                  <Button variant="outline" className="flex-1" onClick={() => setEditandoCita(false)} disabled={isSavingCita}>
                    <X className="h-4 w-4 mr-1.5" /> Cancelar
                  </Button>
                  <Button className="flex-1 bg-blue-600 hover:bg-blue-700 text-white" onClick={handleGuardarCita} disabled={isSavingCita}>
                    {isSavingCita ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Check className="h-4 w-4 mr-1.5" />}
                    Guardar
                  </Button>
                </div>
              ) : (
                <div className="flex gap-2 pt-1">
                  <Button variant="outline" size="sm" className="text-red-600 hover:bg-red-50 border-red-200" onClick={() => setIsCancelCitaOpen(true)} disabled={isSavingCita}>
                    <X className="h-3.5 w-3.5 mr-1" /> Cancelar cita
                  </Button>
                  <Button variant="outline" size="sm" className="text-blue-600 hover:bg-blue-50 border-blue-200" onClick={() => setEditandoCita(true)}>
                    <Pencil className="h-3.5 w-3.5 mr-1" /> Editar
                  </Button>
                  <Button
                    size="sm"
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => {
                      setCitaDetalle(null)
                      setCitasSeleccionadas(new Set([citaDetalle.id]))
                      setCajaOpen(true)
                    }}
                  >
                    <Wallet className="h-3.5 w-3.5 mr-1" /> Cobrar
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ════ DIALOG DETALLE / EDICIÓN DE PAGO ════════════════════════════════ */}
      <Dialog open={!!pagoDetalle} onOpenChange={v => { if (!v) { setPagoDetalle(null); setEditando(false); setIsDeletePagoOpen(false); setIsDeletePagoConfirmOpen(false) } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 flex-wrap">
              <Receipt className="h-5 w-5 text-violet-600" />
              {editando ? "Editar cobro" : "Detalle del cobro"}
              {pagoDetalle?.ventaSaldoGcEnLinea && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-sky-300 text-sky-800 bg-sky-50 font-normal">
                  Tienda en línea
                </Badge>
              )}
              {pagoDetalle?.excluirDeTotales && !pagoDetalle?.ventaSaldoGcEnLinea && (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-gray-100 text-gray-600 border-gray-200 font-normal">
                  Excluido del total
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>

          {pagoDetalle && (
            <div className="space-y-4 text-sm">
              {/* Info principal */}
              <div className="grid grid-cols-2 gap-3 bg-muted/40 rounded-lg p-3">
                {/* Cliente — editable */}
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-[10px] uppercase text-muted-foreground font-semibold">Cliente</p>
                  {editando ? (
                    <div className="mt-0.5 relative">
                      <Input
                        value={editClienteBusqueda || editClienteNombre}
                        onChange={e => {
                          setEditClienteNombre(e.target.value)
                          handleBuscarClienteEdicion(e.target.value)
                        }}
                        className="h-8 text-sm pr-7"
                        placeholder="Buscar cliente…"
                      />
                      {editClienteBuscando && <Loader2 className="absolute right-2 top-2 h-4 w-4 animate-spin text-muted-foreground" />}
                      {editClienteResultados.length > 0 && (
                        <div className="absolute z-50 w-full bg-white border rounded-md shadow-md mt-1 max-h-40 overflow-y-auto">
                          {editClienteResultados.map(c => (
                            <button
                              key={c.id}
                              type="button"
                              className="w-full text-left px-3 py-1.5 text-sm hover:bg-muted/50"
                              onClick={() => {
                                setEditClienteId(c.id)
                                setEditClienteNombre(`${c.nombre} ${c.apellido}`)
                                setEditClienteBusqueda("")
                                setEditClienteResultados([])
                              }}
                            >
                              {c.nombre} {c.apellido}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="font-medium">{pagoDetalle.clienteNombre}</p>
                  )}
                </div>

                <div>
                  <p className="text-[10px] uppercase text-muted-foreground font-semibold">Empleada</p>
                  <p className="font-medium">{pagoDetalle.empleadoNombre}</p>
                </div>

                {/* Fecha — editable */}
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground font-semibold">Fecha</p>
                  {editando ? (
                    <input
                      type="date"
                      value={editFecha}
                      onChange={e => setEditFecha(e.target.value)}
                      className="mt-0.5 w-full h-8 rounded-md border border-input bg-background px-2 text-sm"
                    />
                  ) : (
                    <p className="font-medium tabular-nums">{pagoDetalle.fecha} · {pagoDetalle.hora?.slice(0, 5)}</p>
                  )}
                </div>

                {/* Método de pago — editable */}
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground font-semibold">Método de pago</p>
                  {editando ? (
                    <>
                      <select
                        value={editMetodoPago}
                        onChange={e => handleCambioMetodoEdicionPago(e.target.value)}
                        className="mt-0.5 w-full h-8 rounded-md border border-input bg-background px-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                      >
                        <option value="efectivo">Efectivo</option>
                        <option value="tarjeta">Tarjeta</option>
                        <option value="transferencia">Transferencia</option>
                        <option value="mixto">Mixto (efectivo + tarjeta)</option>
                        <option value="gift_card">Gift Card</option>
                        <option value="vip_pass">VIP Pass</option>
                        <option value="otro">Otro</option>
                        <option value="cortesia">Cortesía</option>
                      </select>
                      {editMetodoPago === "gift_card" && (
                        <Input
                          className="mt-1.5 h-8 text-sm font-mono uppercase"
                          placeholder="Folio de la gift card (ej. C1104)"
                          value={editGiftCardCodigo}
                          onChange={e => setEditGiftCardCodigo(e.target.value.toUpperCase())}
                        />
                      )}
                    </>
                  ) : (
                    (() => {
                      const d = distribuirMontoPago(pagoDetalle)
                      const isVip = pagoDetalle.descuentoTipo === "vip_pass"
                      const isGC = !isVip && (!!pagoDetalle.giftCardCodigo || pagoDetalle.descuentoTipo === "gift_card")
                      const isCortesia = esPagoCortesia(pagoDetalle)
                      const isGarantia = !isCortesia && esPagoGarantia(pagoDetalle)
                      const lbl = isGarantia ? "Garantía" : etiquetaMetodosPago(pagoDetalle)
                      const soloOtro = d.otro > 0.009 && !(d.efectivo > 0.009 || d.tarjeta > 0.009 || d.transferencia > 0.009)
                      return (
                        <span className={cn(
                          "inline-flex items-center gap-1 flex-wrap text-xs border rounded px-1.5 py-0.5 bg-background mt-0.5 max-w-full",
                          isVip && "border-amber-300 bg-amber-50 text-amber-700",
                          isGC && "border-violet-300 bg-violet-50 text-violet-700",
                          isCortesia && "border-gray-200 bg-gray-50 text-gray-500",
                          isGarantia && "border-teal-300 bg-teal-50 text-teal-700",
                        )}>
                          {d.efectivo > 0.009 && <Banknote className="h-3 w-3 text-emerald-500 shrink-0" aria-hidden />}
                          {d.tarjeta > 0.009 && <CreditCard className="h-3 w-3 text-blue-500 shrink-0" aria-hidden />}
                          {d.transferencia > 0.009 && <ArrowLeftRight className="h-3 w-3 text-indigo-500 shrink-0" aria-hidden />}
                          {isGarantia && <ShieldCheck className="h-3 w-3 text-teal-600 shrink-0" aria-hidden />}
                          {soloOtro && (
                            isVip
                              ? <Star className="h-3 w-3 text-amber-500 shrink-0" aria-hidden />
                              : isGC
                                ? <Gift className="h-3 w-3 text-violet-500 shrink-0" aria-hidden />
                                : !isCortesia && !isGarantia
                                  ? <Wallet className="h-3 w-3 text-muted-foreground shrink-0" aria-hidden />
                                  : null
                          )}
                          <span className="leading-tight">{lbl}</span>
                        </span>
                      )
                    })()
                  )}
              </div>

              {/* Folio Gift Card / VIP Pass usado como pago o descuento */}
              {(pagoDetalle.giftCardCodigo || (pagoDetalle.descuentoTipo === 'gift_card' && pagoDetalle.descuentoCodigo)) && (
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground font-semibold">Gift Card / VIP usada</p>
                  <span className="inline-flex items-center gap-1 text-xs border border-purple-200 rounded px-1.5 py-0.5 bg-purple-50 text-purple-700 font-mono mt-0.5">
                    {pagoDetalle.giftCardCodigo || pagoDetalle.descuentoCodigo}
                  </span>
                </div>
              )}
            </div>

              {/* Concepto / Servicios — editable */}
              <div>
                <p className="text-[10px] uppercase text-muted-foreground font-semibold mb-1">Concepto / Servicios</p>
                {editando ? (
                  <Input
                    value={editServicio}
                    onChange={e => setEditServicio(e.target.value)}
                    className="h-8 text-sm"
                    placeholder="Ej: Corte, Tinte, Masaje…"
                  />
                ) : (
                  <p className="text-sm">{pagoDetalle.servicios.join(", ")}</p>
                )}
              </div>

              <Separator />

              {/* Montos */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span>{fmtMXN(pagoDetalle.subtotal ?? pagoDetalle.monto)}</span>
                </div>
                {(pagoDetalle.descuentoMonto ?? 0) > 0 && (
                  <div className="flex justify-between text-violet-600">
                    <span>Descuento {pagoDetalle.descuentoCodigo ? `(${pagoDetalle.descuentoCodigo})` : ""}</span>
                    <span>−{fmtMXN(pagoDetalle.descuentoMonto!)}</span>
                  </div>
                )}

                {/* Propina — editable */}
                <div className="flex justify-between items-center text-amber-600">
                  <span className="flex items-center gap-1"><Star className="h-3.5 w-3.5" /> Propina</span>
                  {editando ? (
                    <div className="relative w-28">
                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">$</span>
                      <Input type="number" min="0" step="any" value={editPropina} onChange={e => setEditPropina(e.target.value)} className="h-7 text-xs pl-5 text-right" />
                    </div>
                  ) : (
                    <span className="font-medium">{(pagoDetalle.propina ?? 0) > 0 ? `+${fmtMXN(pagoDetalle.propina!)}` : "—"}</span>
                  )}
                </div>

                <Separator />
                <div className="flex justify-between font-bold text-base items-center">
                  <span>Total</span>
                  {editando ? (
                    <div className="relative w-36">
                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                      <Input
                        type="number" min="0" step="any"
                        value={editMonto}
                        onChange={e => setEditMonto(e.target.value)}
                        className="h-8 text-sm pl-6 text-right font-bold"
                      />
                    </div>
                  ) : (
                    <span className="text-emerald-700">{fmtMXN(pagoDetalle.monto)}</span>
                  )}
                </div>
              </div>

              {/* Desglose de métodos — solo en edición y método mixto */}
              {editando && editMetodoPago === "mixto" && (
                <div className="space-y-2 border border-amber-200 bg-amber-50/60 rounded-lg p-3">
                  <p className="text-[10px] uppercase text-amber-700 font-semibold tracking-wide">Desglose de cobro</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-[10px] text-muted-foreground">Efectivo $</Label>
                      <div className="relative mt-0.5">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">$</span>
                        <Input type="number" min="0" step="any" value={editMontoEfectivo} onChange={e => setEditMontoEfectivo(e.target.value)} className="h-8 text-xs pl-5" />
                      </div>
                    </div>
                    <div>
                      <Label className="text-[10px] text-muted-foreground">Tarjeta $</Label>
                      <div className="relative mt-0.5">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">$</span>
                        <Input type="number" min="0" step="any" value={editMontoTarjeta} onChange={e => setEditMontoTarjeta(e.target.value)} className="h-8 text-xs pl-5" />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Desglose lectura — visible cuando no edita y hay desglose */}
              {!editando && ((pagoDetalle.montoEfectivo ?? 0) > 0 || (pagoDetalle.montoTarjeta ?? 0) > 0) && (
                <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground bg-muted/30 rounded-lg p-2.5">
                  {(pagoDetalle.montoEfectivo ?? 0) > 0 && (
                    <div className="flex items-center gap-1">
                      <Banknote className="h-3 w-3 text-emerald-500" />
                      <span>Efectivo: <strong className="text-foreground">{fmtMXN(pagoDetalle.montoEfectivo!)}</strong></span>
                    </div>
                  )}
                  {(pagoDetalle.montoTarjeta ?? 0) > 0 && (
                    <div className="flex items-center gap-1">
                      <CreditCard className="h-3 w-3 text-blue-500" />
                      <span>Tarjeta: <strong className="text-foreground">{fmtMXN(pagoDetalle.montoTarjeta!)}</strong></span>
                    </div>
                  )}
                </div>
              )}

              {/* Referencia — transferencia */}
              {(editMetodoPago === "transferencia" || (!editando && pagoDetalle.metodoPago === "transferencia")) && (
                <div>
                  <Label className="text-[10px] uppercase text-muted-foreground font-semibold">Referencia</Label>
                  {editando ? (
                    <Input value={editReferencia} onChange={e => setEditReferencia(e.target.value)} className="mt-1 h-8 text-sm" placeholder="Número de referencia…" />
                  ) : (
                    <p className="mt-0.5 text-sm">{pagoDetalle.referencia || "—"}</p>
                  )}
                </div>
              )}

              {/* Notas — editable */}
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground font-semibold">Notas</Label>
                {editando ? (
                  <Textarea value={editNotas} onChange={e => setEditNotas(e.target.value)} className="mt-1 text-sm resize-none" rows={2} placeholder="Notas adicionales…" />
                ) : (
                  <p className="mt-0.5 text-sm text-muted-foreground">{pagoDetalle.notas || "—"}</p>
                )}
              </div>

              {/* Excluir de totales — solo admin/superadmin */}
              {isAdmin && !editando && (
                <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
                  <div className="space-y-0.5">
                    <Label htmlFor="excluir-de-totales" className="text-sm font-medium cursor-pointer">
                      No sumar al total
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      El cobro sigue visible en la lista pero no cuenta en los totales del día ni en reportes.
                    </p>
                  </div>
                  <Switch
                    id="excluir-de-totales"
                    checked={!!pagoDetalle.excluirDeTotales}
                    onCheckedChange={handleToggleExcluirDeTotales}
                    disabled={isUpdatingExcluir}
                  />
                </div>
              )}

              {/* Motivo de corrección — solo en edición */}
              {editando && (
                <div>
                  <Label className="text-[10px] uppercase text-muted-foreground font-semibold">
                    Motivo de corrección <span className="text-muted-foreground/60 normal-case">(opcional)</span>
                  </Label>
                  <Input
                    value={editMotivo}
                    onChange={e => setEditMotivo(e.target.value)}
                    className="mt-1 h-8 text-sm"
                    placeholder="Ej: cliente pagó en efectivo, no con tarjeta…"
                  />
                </div>
              )}

              {/* Botones */}
              <div className="flex gap-2 pt-1 flex-wrap">
                {editando ? (
                  <>
                    <Button variant="outline" className="flex-1" onClick={() => setEditando(false)} disabled={isSavingPago}>
                      <X className="h-4 w-4 mr-1.5" /> Cancelar
                    </Button>
                    <Button className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white" onClick={handleGuardarEdicion} disabled={isSavingPago}>
                      {isSavingPago ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Check className="h-4 w-4 mr-1.5" />}
                      Guardar cambios
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="outline" className="flex-1" onClick={() => setPagoDetalle(null)}>
                      Cerrar
                    </Button>
                    {isAdmin && (
                      <>
                        <Button
                          variant="outline"
                          className="text-red-600 hover:bg-red-50 border-red-200"
                          onClick={() => setIsDeletePagoOpen(true)}
                          title="Eliminar cobro"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                        <Button className="flex-1 bg-violet-600 hover:bg-violet-700 text-white" onClick={() => setEditando(true)}>
                          <Pencil className="h-4 w-4 mr-1.5" /> Editar cobro
                        </Button>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ════ DIALOG CONFIRMAR ELIMINACIÓN DE COBRO — PASO 1 ══════════════════ */}
      <Dialog open={isDeletePagoOpen} onOpenChange={setIsDeletePagoOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5" /> ¿Estás seguro de que quieres eliminar este cobro?
            </DialogTitle>
          </DialogHeader>
          {pagoDetalle && (
            <div className="space-y-4 pt-1 text-sm">
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-1">
                <p><span className="text-muted-foreground">Cliente:</span> <strong>{pagoDetalle.clienteNombre}</strong></p>
                <p><span className="text-muted-foreground">Concepto:</span> {pagoDetalle.servicios.join(", ")}</p>
                <p><span className="text-muted-foreground">Fecha:</span> {pagoDetalle.fecha} · {pagoDetalle.hora?.slice(0, 5)}</p>
                <p><span className="text-muted-foreground">Total:</span> <strong className="text-red-700">{fmtMXN(pagoDetalle.monto)}</strong></p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setIsDeletePagoOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  onClick={() => { setIsDeletePagoOpen(false); setIsDeletePagoConfirmOpen(true) }}
                >
                  Sí, eliminar
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ════ DIALOG CONFIRMAR ELIMINACIÓN DE COBRO — PASO 2 (FINAL) ══════════ */}
      <Dialog open={isDeletePagoConfirmOpen} onOpenChange={setIsDeletePagoConfirmOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5" /> Esta acción no se puede deshacer
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-1 text-sm">
            <p className="text-muted-foreground">
              ¿Confirmas la eliminación de este cobro? Se eliminará de forma permanente y no se puede deshacer.
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => setIsDeletePagoConfirmOpen(false)}
                disabled={isSavingPago}
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                className="flex-1"
                onClick={handleEliminarPago}
                disabled={isSavingPago}
              >
                {isSavingPago
                  ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  : <Trash2 className="h-4 w-4 mr-1.5" />}
                Confirmar eliminación
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ════ DIALOG CONFIRMAR CANCELACIÓN DE CITA — PASO 1 ═══════════════════ */}
      <Dialog open={isCancelCitaOpen} onOpenChange={setIsCancelCitaOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5" /> ¿Estás seguro de que quieres cancelar esta cita?
            </DialogTitle>
          </DialogHeader>
          {citaDetalle && (
            <div className="space-y-4 pt-1 text-sm">
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-1">
                <p><span className="text-muted-foreground">Cliente:</span> <strong>{citaDetalle.clienteNombre}</strong></p>
                <p><span className="text-muted-foreground">Servicio:</span> {citaDetalle.servicioNombre}</p>
                <p><span className="text-muted-foreground">Horario:</span> {citaDetalle.horaInicio} – {citaDetalle.horaFin}</p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setIsCancelCitaOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  onClick={() => { setIsCancelCitaOpen(false); setIsCancelCitaConfirmOpen(true) }}
                >
                  Sí, cancelar
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ════ DIALOG CONFIRMAR CANCELACIÓN DE CITA — PASO 2 (FINAL) ═══════════ */}
      <Dialog open={isCancelCitaConfirmOpen} onOpenChange={setIsCancelCitaConfirmOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5" /> Esta acción no se puede deshacer
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-1 text-sm">
            <p className="text-muted-foreground">
              ¿Confirmas la cancelación de esta cita? Esta acción no se puede deshacer fácilmente.
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => setIsCancelCitaConfirmOpen(false)}
                disabled={isSavingCita}
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                className="flex-1"
                onClick={handleCancelarCita}
                disabled={isSavingCita}
              >
                {isSavingCita
                  ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  : <X className="h-4 w-4 mr-1.5" />}
                Confirmar cancelación
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

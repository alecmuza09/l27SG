"use client"

import { useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Plus,
  Search,
  MoreHorizontal,
  CreditCard,
  DollarSign,
  Gift,
  Ban,
  Eye,
  RefreshCw,
  CheckCircle,
  CheckCircle2,
  Loader2,
  ArrowDownCircle,
  ArrowUpCircle,
  XCircle,
  User as UserIcon,
  Trash2,
  RotateCcw,
  Calendar,
  BadgeCheck,
  AlertTriangle,
  Pencil,
  Crown,
} from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { searchClientes, createCliente, type Cliente } from "@/lib/data/clientes"
import {
  getGiftCardsFromDB,
  getGiftCardsKPIsFromDB,
  getGiftCardByIdFromDB,
  getGiftCardByCodigoFromDB,
  getGiftCardByCodigoFromDBConVariantes,
  getGiftCardTransaccionesFromDB,
  generarCodigoGiftCard,
  crearGiftCard,
  activarGiftCard,
  canjearGiftCard,
  recargarGiftCard,
  cancelarGiftCard,
  eliminarGiftCard,
  esRegistroVipPass,
  usosHechosVipPass,
  usosRestantesVipPass,
} from "@/lib/data/gift-cards"
import {
  analizarFolioTiendaEnLinea,
  detectarFolioTiendaCompleto,
  intentandoFormatoTiendaEnLinea,
} from "@/lib/data/gift-card-folios-tienda"
import type { GiftCard, GiftCardTransaccion } from "@/lib/types/gift-cards"
import { getSucursalesActivasFromDB, type Sucursal } from "@/lib/data/sucursales"
import {
  verificarFolioEnLovable,
  notificarCanjeEnLovable,
  variantesCodigoConsultaLovable,
  fechaVencimientoDesdeExpiresAt,
  formatearFechaVigenciaLovable,
  mensajeGiftCardExpiradaLovable,
  MSG_FOLIO_ANULADO_LOVABLE,
  type LovableGiftcardPayload,
} from "@/lib/data/gift-card-lovable-verify"
import { getCurrentUser, refreshSession, isGlobalAdministrator, collectEffectiveSucursalIds, canRegistrarVipPass, type User } from "@/lib/auth"
import { supabase } from "@/lib/supabase/client"
import { METODO_PAGO_REGISTRO_GC_TIENDA_EN_LINEA } from "@/lib/data/pagos"
import { RegistrarVipPassDialog } from "@/components/gift-cards/registrar-vip-pass-dialog"
import {
  esFolioVipPassDetectado,
  getVipPassCampanaActiva,
  MSG_FOLIO_ES_VIP_PASS,
} from "@/lib/data/vip-pass"
import type { VipPassCampana } from "@/lib/types/vip-pass"

// ─── Configuración de estados ─────────────────────────────────────────────

const estadoConfig: Record<GiftCard["estado"], { label: string; className: string }> = {
  pendiente: { label: "Pendiente",  className: "bg-yellow-100 text-yellow-800 border-yellow-200" },
  activa:    { label: "Activa",     className: "bg-green-100 text-green-800 border-green-200"   },
  agotada:   { label: "Agotada",    className: "bg-gray-100 text-gray-700 border-gray-200"      },
  cancelada: { label: "Cancelada",  className: "bg-red-100 text-red-800 border-red-200"         },
  expirada:  { label: "Expirada",   className: "bg-orange-100 text-orange-800 border-orange-200"},
}

const tipoTransaccionConfig: Record<string, { label: string; signo: string; color: string }> = {
  emision:     { label: "Emisión",     signo: "+", color: "text-blue-600" },
  activacion:  { label: "Activación",  signo: "—", color: "text-green-600" },
  canje:       { label: "Canje",       signo: "−", color: "text-red-600" },
  recarga:     { label: "Recarga",     signo: "+", color: "text-emerald-600" },
  cancelacion: { label: "Cancelación", signo: "—", color: "text-red-600" },
  compra:      { label: "Compra",      signo: "+", color: "text-blue-600" },
  uso:         { label: "Uso",         signo: "−", color: "text-red-600" },
  reembolso:   { label: "Reembolso",   signo: "+", color: "text-emerald-600" },
  vip_pass:    { label: "VIP Pass",    signo: "−", color: "text-red-600" },
}

// ─── Helpers ──────────────────────────────────────────────────────────────

const fmtMXN = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n)

const fmtDate = (d: string | null) => {
  if (!d) return "—"
  // Strings YYYY-MM-DD se interpretan como UTC midnight por el estándar ISO 8601.
  // Parseando por partes se fuerza la hora local y se evita el desfase de un día.
  if (d.length === 10) {
    const [y, m, day] = d.split("-").map(Number)
    return new Date(y, m - 1, day).toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric" })
  }
  return new Date(d).toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric" })
}

/** Una sola sucursal explícita para KPI/tablas; si hay varias o sólo RLS, undefined. */
function narrowGiftCardScopeSucursalId(user: User | null): string | undefined {
  if (!user || isGlobalAdministrator(user)) return undefined
  const ids = collectEffectiveSucursalIds(user)
  return ids.length === 1 ? ids[0] : undefined
}

// ═══════════════════════════════════════════════════════════════════════════
// Página
// ═══════════════════════════════════════════════════════════════════════════

// Opciones de vigencia predefinidas
const VIGENCIA_OPCIONES = [
  { value: "sin_vigencia",  label: "Sin vigencia" },
  { value: "3_meses",       label: "3 meses" },
  { value: "6_meses",       label: "6 meses" },
  { value: "1_anio",        label: "1 año" },
  { value: "2_anios",       label: "2 años" },
  { value: "personalizada", label: "Fecha personalizada" },
] as const

function calcularFechaExpiracion(opcion: string, fechaPersonalizada: string): string | null {
  if (opcion === "sin_vigencia") return null
  if (opcion === "personalizada") return fechaPersonalizada || null
  const hoy = new Date()
  if (opcion === "3_meses") hoy.setMonth(hoy.getMonth() + 3)
  else if (opcion === "6_meses") hoy.setMonth(hoy.getMonth() + 6)
  else if (opcion === "1_anio") hoy.setFullYear(hoy.getFullYear() + 1)
  else if (opcion === "2_anios") hoy.setFullYear(hoy.getFullYear() + 2)
  return hoy.toISOString().split("T")[0]
}

export default function GiftCardsPage() {
  // ── Datos ──────────────────────────────────────────────────────────────
  const [giftCards, setGiftCards]     = useState<GiftCard[]>([])
  const [sucursales, setSucursales]   = useState<Sucursal[]>([])
  const [transacciones, setTransacciones] = useState<GiftCardTransaccion[]>([])
  const [isLoading, setIsLoading]     = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isActivandoTarjeta, setIsActivandoTarjeta] = useState(false)
  const [currentUser, setCurrentUser] = useState<User | null>(null)
  /** Filtro explícito sólo cuando el usuario tiene una sucursal (p. ej. branch-admin). */
  const [giftCardsSucursalScope, setGiftCardsSucursalScope] = useState<string | undefined>(undefined)

  // ── KPIs ───────────────────────────────────────────────────────────────
  const [kpis, setKpis] = useState({
    totalEmitidas: 0, totalActivas: 0, totalPendientes: 0, saldoTotal: 0,
  })

  // ── Paginación ─────────────────────────────────────────────────────────
  const PAGE_SIZE      = 50
  const [currentPage, setCurrentPage]   = useState(0)
  const [totalCount,  setTotalCount]    = useState(0)

  // ── Búsqueda / filtros ─────────────────────────────────────────────────
  const [searchTerm, setSearchTerm]         = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [filterEstado, setFilterEstado]     = useState<string>("todos")
  const initialized = useRef(false)

  // ── Modales ────────────────────────────────────────────────────────────
  const [isCreateOpen,   setIsCreateOpen]   = useState(false)
  const [isViewOpen,     setIsViewOpen]     = useState(false)
  const [isRedeemOpen,   setIsRedeemOpen]   = useState(false)
  const [isRechargeOpen, setIsRechargeOpen] = useState(false)
  const [isCancelOpen,   setIsCancelOpen]   = useState(false)
  const [isDeleteOpen,   setIsDeleteOpen]   = useState(false)
  const [selectedCard,   setSelectedCard]   = useState<GiftCard | null>(null)

  // ── Modal Editar (solo admin) ──────────────────────────────────────────
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [editClienteMode, setEditClienteMode] = useState<"existing" | "new">("existing")
  const [editClienteSearchQuery, setEditClienteSearchQuery] = useState("")
  const [editClientesBusqueda, setEditClientesBusqueda] = useState<Cliente[]>([])
  const [editSelectedCliente, setEditSelectedCliente] = useState<Cliente | null>(null)
  const [editSucursalId, setEditSucursalId] = useState("")
  const [editFechaExpiracion, setEditFechaExpiracion] = useState("")
  const [editNotas, setEditNotas] = useState("")

  // ── Formulario Crear ───────────────────────────────────────────────────
  const [newMonto,           setNewMonto]          = useState("")
  const [newCodigo,          setNewCodigo]         = useState("")
  const [newVigencia,        setNewVigencia]        = useState("sin_vigencia")
  const [newExpiracion,      setNewExpiracion]      = useState("")
  const [newSucursalId,      setNewSucursalId]      = useState("")
  const [newMetodoPago,      setNewMetodoPago]      = useState("")
  const [newMetodoPagoOtro,  setNewMetodoPagoOtro]  = useState("")

  // ── Validación de folio (modal Crear) ─────────────────────────────────
  const [createFolioStatus, setCreateFolioStatus] = useState<
    null | "checking" | "en_agenda" | "lovable_valid" | "lovable_redeemed" | "lovable_expired" | "lovable_voided" | "lovable_error" | "not_found"
  >(null)
  const [createFolioData, setCreateFolioData] = useState<{
    clienteNombre?: string | null
    sucursalNombre?: string
    fechaActivacion?: string | null
    packageName?: string
    amount?: number
    redeemedAt?: string | null
    expiresAt?: string | null
    lovableType?: string | null
  } | null>(null)

  // ── Selector de cliente (modal Crear) ──────────────────────────────────
  const [clienteMode,        setClienteMode]        = useState<"existing" | "new">("existing")
  const [clienteSearchQuery, setClienteSearchQuery] = useState("")
  const [clientesBusqueda,   setClientesBusqueda]   = useState<Cliente[]>([])
  const [isLoadingClientes,  setIsLoadingClientes]  = useState(false)
  const [selectedCliente,    setSelectedCliente]    = useState<Cliente | null>(null)
  const [nuevoClienteData,   setNuevoClienteData]   = useState({
    nombre: "", apellido: "", telefono: "", email: "",
  })

  // ── Formulario Canjear ─────────────────────────────────────────────────
  const [redeemMonto, setRedeemMonto] = useState("")
  const [redeemNotas, setRedeemNotas] = useState("")

  // ── Formulario Recargar ────────────────────────────────────────────────
  const [rechargeMonto, setRechargeMonto] = useState("")
  const [rechargeNotas, setRechargeNotas] = useState("")
  const [rechargeSucursalId, setRechargeSucursalId] = useState("")
  const [rechargeMetodoPago, setRechargeMetodoPago] = useState("")
  const [rechargeMetodoPagoOtro, setRechargeMetodoPagoOtro] = useState("")

  // ── Consulta rápida por código ─────────────────────────────────────────
  const [consultaCodigo, setConsultaCodigo] = useState("")
  const [consultaCard,   setConsultaCard]   = useState<GiftCard | null>(null)
  const [consultaError,  setConsultaError]  = useState("")
  /** Folio válido tienda en línea aún no dado de alta */
  const [consultaTiendaPreview, setConsultaTiendaPreview] = useState<{
    codigoNormalizado: string
    servicio: string
    valor: number
  } | null>(null)
  const [isSearching,    setIsSearching]    = useState(false)
  const [lovableResult,  setLovableResult]  = useState<{
    valid: boolean
    giftcard?: LovableGiftcardPayload
    errorKind?: "not_found" | "server_error" | "connection_error" | "expired" | "voided"
  } | null>(null)

  const [isVipRegisterOpen, setIsVipRegisterOpen] = useState(false)
  const [puedeRegistrarVip, setPuedeRegistrarVip] = useState(false)
  const [vipCampanaActiva, setVipCampanaActiva] = useState<VipPassCampana | null>(null)
  const [vipDialogInitial, setVipDialogInitial] = useState<{
    folio: string
    lovable?: LovableGiftcardPayload | null
  } | null>(null)

  const aplicarVigenciaDesdeLovable = (expiresAt: string | null | undefined) => {
    const fecha = fechaVencimientoDesdeExpiresAt(expiresAt)
    if (fecha) {
      setNewVigencia("personalizada")
      setNewExpiracion(fecha)
    } else {
      setNewVigencia("sin_vigencia")
      setNewExpiracion("")
    }
  }

  // ── Cargar datos ───────────────────────────────────────────────────────
  const loadGiftCards = async (page: number, search: string, estado: string) => {
    const result = await getGiftCardsFromDB({
      page,
      pageSize: PAGE_SIZE,
      estado: estado !== 'todos' ? estado : undefined,
      search: search || undefined,
      sucursalId: giftCardsSucursalScope,
    })
    setGiftCards(result.data)
    setTotalCount(result.total)
  }

  const reload = async () => {
    const [result, kpiData] = await Promise.all([
      getGiftCardsFromDB({
        page: currentPage,
        pageSize: PAGE_SIZE,
        estado: filterEstado !== 'todos' ? filterEstado : undefined,
        search: debouncedSearch || undefined,
        sucursalId: giftCardsSucursalScope,
      }),
      getGiftCardsKPIsFromDB(giftCardsSucursalScope),
    ])
    setGiftCards(result.data)
    setTotalCount(result.total)
    setKpis(kpiData)
  }

  // Folio Lovable válido: el pago ya fue en luna27.mx (no elegir efectivo/tarjeta en mostrador).
  useEffect(() => {
    if (createFolioStatus === "lovable_valid") {
      setNewMetodoPago("otro")
      setNewMetodoPagoOtro(METODO_PAGO_REGISTRO_GC_TIENDA_EN_LINEA)
    }
  }, [createFolioStatus])

  // Carga inicial: sucursales + KPIs + primera página en paralelo
  useEffect(() => {
    async function init() {
      setIsLoading(true)
      try {
        const user = await refreshSession()
        const u = user ?? getCurrentUser()
        setCurrentUser(u)
        const sid = narrowGiftCardScopeSucursalId(u)
        setGiftCardsSucursalScope(sid)
        const campanaActiva = await getVipPassCampanaActiva()
        setVipCampanaActiva(campanaActiva)
        setPuedeRegistrarVip(canRegistrarVipPass(u, campanaActiva?.sucursalVentaId))
        const [result, kpiData, sucData] = await Promise.all([
          getGiftCardsFromDB({ page: 0, pageSize: PAGE_SIZE, sucursalId: sid }),
          getGiftCardsKPIsFromDB(sid),
          getSucursalesActivasFromDB(),
        ])
        setGiftCards(result.data)
        setTotalCount(result.total)
        setKpis(kpiData)
        setSucursales(sucData)
      } catch (err) {
        console.error("Error cargando datos:", err)
        toast.error("Error al cargar los datos")
      } finally {
        setIsLoading(false)
        initialized.current = true
      }
    }
    init()
  }, [])

  // Debounce de búsqueda + reset de página
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchTerm)
      setCurrentPage(0)
    }, 300)
    return () => clearTimeout(t)
  }, [searchTerm])

  // Recargar tabla cuando cambian filtros o página (no en mount)
  useEffect(() => {
    if (!initialized.current) return
    loadGiftCards(currentPage, debouncedSearch, filterEstado)
  }, [currentPage, debouncedSearch, filterEstado, giftCardsSucursalScope]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Búsqueda de clientes (modal Crear) ────────────────────────────────
  useEffect(() => {
    if (!isCreateOpen || clienteMode !== "existing") return
    const trimmed = clienteSearchQuery.trim()
    if (!trimmed) { setClientesBusqueda([]); return }
    const timer = setTimeout(async () => {
      setIsLoadingClientes(true)
      try {
        setClientesBusqueda(await searchClientes(trimmed, 100))
      } catch {
        toast.error("Error al buscar clientes")
      } finally {
        setIsLoadingClientes(false)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [isCreateOpen, clienteMode, clienteSearchQuery])

  // ── Búsqueda de clientes (modal Editar) ───────────────────────────────
  useEffect(() => {
    if (!isEditOpen || editClienteMode !== "existing") return
    const trimmed = editClienteSearchQuery.trim()
    if (!trimmed) { setEditClientesBusqueda([]); return }
    const timer = setTimeout(async () => {
      try {
        setEditClientesBusqueda(await searchClientes(trimmed, 100))
      } catch {
        toast.error("Error al buscar clientes")
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [isEditOpen, editClienteMode, editClienteSearchQuery])

  // Los filtros son server-side; la tabla muestra la página actual tal cual
  const filtered = giftCards

  const abrirRegistroTiendaPreview = () => {
    if (!consultaTiendaPreview) return
    setNewCodigo(consultaTiendaPreview.codigoNormalizado)
    setNewMonto(String(consultaTiendaPreview.valor))
    setConsultaTiendaPreview(null)
    setConsultaError("")
    setIsCreateOpen(true)
  }

  /** Abre el modal Nueva Gift Card prellenado con los datos del folio de Lovable. */
  const abrirActivarGiftCard = () => {
    if (!lovableResult?.giftcard) return
    const gc = lovableResult.giftcard
    setNewCodigo(gc.folio)
    setNewMonto(String(gc.amount))
    setCreateFolioStatus("lovable_valid")
    setCreateFolioData({
      packageName: gc.package_name,
      amount: gc.amount,
      expiresAt: gc.expires_at ?? null,
    })
    aplicarVigenciaDesdeLovable(gc.expires_at)
    setIsCreateOpen(true)
  }

  /** Abre el modal Nueva Gift Card prellenado con el código buscado como tarjeta física. */
  const abrirCrearTarjetaFisica = () => {
    setNewCodigo(consultaCodigo.trim())
    setNewMonto("")
    setCreateFolioStatus("not_found")
    setCreateFolioData(null)
    setIsCreateOpen(true)
  }

  // ── KPIs (desde query COUNT rápida) ───────────────────────────────────
  const { totalEmitidas, totalActivas, totalPendientes, saldoTotal } = kpis
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin'

  // ─────────────────────────────────────────────────────────────────────
  // Handlers
  // ─────────────────────────────────────────────────────────────────────

  const resetCreateForm = () => {
    setNewMonto(""); setNewCodigo(""); setNewVigencia("sin_vigencia")
    setNewExpiracion(""); setNewSucursalId("")
    setNewMetodoPago(""); setNewMetodoPagoOtro("")
    setClienteMode("existing"); setClienteSearchQuery(""); setClientesBusqueda([])
    setSelectedCliente(null); setNuevoClienteData({ nombre: "", apellido: "", telefono: "", email: "" })
    setCreateFolioStatus(null); setCreateFolioData(null)
  }

  /**
   * Valida el folio en tres pasos:
   * 1. BD local (si existe → bloquea creación)
   * 2. API Lovable (cualquier folio) → prellenar monto / tienda en línea
   * 3. No encontrado en Lovable → tarjeta física, monto editable
   */
  const validarFolioCreate = async () => {
    const folio = newCodigo.trim()
    if (!folio) {
      setCreateFolioStatus(null)
      setCreateFolioData(null)
      return
    }

    setCreateFolioStatus("checking")
    setCreateFolioData(null)
    setNewMonto("")

    // ── PASO 1: buscar en BD local ────────────────────────────────────────
    const dbCard = await getGiftCardByCodigoFromDBConVariantes(folio)
    if (dbCard) {
      if (dbCard.clienteId) {
        setCreateFolioStatus("en_agenda")
        setCreateFolioData({
          clienteNombre: dbCard.clienteNombre,
          sucursalNombre: dbCard.sucursalNombre,
          fechaActivacion: dbCard.fechaActivacion,
        })
        return
      } else {
        // Tarjeta existe sin cliente — verificar que tenga saldo disponible
        if (dbCard.estado === "agotada" || dbCard.estado === "cancelada" || dbCard.estado === "expirada") {
          setCreateFolioStatus("en_agenda")
          setCreateFolioData({
            clienteNombre: null,
            sucursalNombre: dbCard.sucursalNombre,
            fechaActivacion: dbCard.fechaActivacion,
          })
          return
        }
        setCreateFolioStatus("not_found")
        setCreateFolioData(null)
        setNewMonto(String(dbCard.saldoActual || dbCard.saldoInicial || ""))
        setNewSucursalId(dbCard.sucursalId || "")
        return
      }
    }

    // ── PASO 2: consultar API Lovable ─────────────────────────────────────
    const lovable = await verificarFolioEnLovable(folio)
    if (lovable.outcome === "voided") {
      setCreateFolioStatus("lovable_voided")
      setCreateFolioData(null)
      toast.error(MSG_FOLIO_ANULADO_LOVABLE)
      return
    }
    if (lovable.outcome === "expired") {
      const gc = lovable.giftcard
      setNewCodigo(gc.folio || folio)
      setCreateFolioStatus("lovable_expired")
      setCreateFolioData({
        packageName: gc.package_name,
        amount: gc.amount,
        expiresAt: gc.expires_at ?? null,
      })
      if (gc.amount) setNewMonto(String(gc.amount))
      aplicarVigenciaDesdeLovable(gc.expires_at)
      toast.error(mensajeGiftCardExpiradaLovable(gc.expires_at))
      return
    }
    if (lovable.outcome === "found") {
      const gc = lovable.giftcard
      setNewCodigo(gc.folio)
      setCreateFolioStatus(gc.redeemed ? "lovable_redeemed" : "lovable_valid")
      setCreateFolioData({
        packageName: gc.package_name,
        amount: gc.amount,
        redeemedAt: gc.redeemed_at ?? null,
        expiresAt: gc.expires_at ?? null,
        lovableType: gc.type ?? null,
      })
      setNewMonto(String(gc.amount))
      aplicarVigenciaDesdeLovable(gc.expires_at)
      return
    }
    if (lovable.outcome === "fetch_failed") {
      setCreateFolioStatus("lovable_error")
      return
    }

    // ── PASO 3: no encontrado en Lovable → tarjeta física ─────────────────
    setCreateFolioStatus("not_found")
  }

  const handleCreate = async () => {
    if (!newMonto || !newSucursalId) return

    if (createFolioStatus === "lovable_voided") {
      toast.error(MSG_FOLIO_ANULADO_LOVABLE)
      return
    }

    if (createFolioStatus === "lovable_expired") {
      toast.error(mensajeGiftCardExpiradaLovable(createFolioData?.expiresAt))
      return
    }

    const codigoTrim = newCodigo.trim()
    if (
      esFolioVipPassDetectado({
        codigo: codigoTrim,
        lovableType: createFolioData?.lovableType,
        campana: vipCampanaActiva,
      })
    ) {
      toast.error(MSG_FOLIO_ES_VIP_PASS)
      return
    }

    if (intentandoFormatoTiendaEnLinea(codigoTrim)) {
      const a = analizarFolioTiendaEnLinea(codigoTrim)
      if (a.tipo === "error") {
        toast.error(a.mensaje)
        return
      }
      if (a.tipo !== "valido") {
        toast.error("Completa el folio de 10 caracteres (prefijo tienda en línea + 4 caracteres).")
        return
      }
    }

    const esLovableValido = createFolioStatus === "lovable_valid"
    if (!esLovableValido) {
      if (!newMetodoPago) {
        toast.error("Selecciona el método de pago")
        return
      }
      if (newMetodoPago === "otro" && !newMetodoPagoOtro.trim()) {
        toast.error("Especifica el método de pago")
        return
      }
    }
    setIsSubmitting(true)

    let clienteIdFinal: string | null = null
    if (clienteMode === "new") {
      if (!nuevoClienteData.nombre || !nuevoClienteData.apellido || !nuevoClienteData.telefono) {
        toast.error("Completa nombre, apellido y teléfono del cliente")
        setIsSubmitting(false)
        return
      }
      const creado = await createCliente({
        nombre: nuevoClienteData.nombre,
        apellido: nuevoClienteData.apellido,
        telefono: nuevoClienteData.telefono,
        email: nuevoClienteData.email || undefined,
      })
      if (!creado.success || !creado.cliente) {
        toast.error(`Error al crear cliente: ${creado.error}`)
        setIsSubmitting(false)
        return
      }
      clienteIdFinal = creado.cliente.id
    } else {
      clienteIdFinal = selectedCliente?.id ?? null
    }

    const metodoPagoFinal = esLovableValido
      ? METODO_PAGO_REGISTRO_GC_TIENDA_EN_LINEA
      : newMetodoPago === "otro"
        ? newMetodoPagoOtro.trim()
        : newMetodoPago

    const existente = await getGiftCardByCodigoFromDB(newCodigo.trim())
    if (existente && !existente.clienteId) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase as any)
        .from('gift_cards')
        .update({ cliente_id: clienteIdFinal })
        .eq('id', existente.id)
      if (error) { toast.error(`Error al asignar cliente: ${error.message}`); setIsSubmitting(false); return }
      toast.success(`Cliente asignado correctamente a la gift card ${existente.codigo}`)
      resetCreateForm()
      setIsCreateOpen(false)
      await reload()
      setIsSubmitting(false)
      return
    }

    const packageName =
      createFolioData && "packageName" in createFolioData ? createFolioData.packageName : null

    const res = await crearGiftCard({
      montoInicial: parseFloat(newMonto),
      sucursalId: newSucursalId,
      clienteId: clienteIdFinal,
      fechaVencimiento: calcularFechaExpiracion(newVigencia, newExpiracion),
      codigoPersonalizado: newCodigo || null,
      metodoPago: metodoPagoFinal,
      descripcionTiendaEnLinea: packageName ?? null,
      confirmadaEnLovable: createFolioStatus === "lovable_valid",
    })
    setIsSubmitting(false)
    if (!res.success) {
      toast.error(`Error al crear: ${res.error}`)
      return
    }
    toast.success(
      createFolioStatus === "lovable_valid"
        ? `Gift card ${res.gc?.codigo} activada (tienda en línea). Quedó registrada en Pagos → Cobros sin sumar al total del día.`
        : `Gift card ${res.gc?.codigo}: la venta del saldo quedó registrada en Pagos → Cobros.`,
    )
    if (res.advertenciaPago) {
      toast.warning(`Gift card guardada, pero hubo un problema al registrar el cobro en caja: ${res.advertenciaPago}`)
    }

    // Si el folio era de Lovable y NO estaba canjeado, notificar el canje (fire-and-forget)
    const wasLovableValid  = createFolioStatus === "lovable_valid"
    const folioLovable     = newCodigo.trim()
    const sucursalLovable  = sucursales.find((s) => s.id === newSucursalId)?.nombre ?? "Luna27"

    resetCreateForm()
    setIsCreateOpen(false)

    if (wasLovableValid) {
      notificarCanjeEnLovable(folioLovable, sucursalLovable)
    }

    await reload()
  }

  // Helper: recarga el historial y abre el dialog de detalles para la card dada
  const abrirHistorial = async (cardId: string) => {
    const [updated, txns] = await Promise.all([
      getGiftCardByIdFromDB(cardId),
      getGiftCardTransaccionesFromDB(cardId),
    ])
    if (updated) {
      setSelectedCard(updated)
      if (consultaCard?.id === cardId) setConsultaCard(updated)
    }
    setTransacciones(txns)
    setIsViewOpen(true)
  }

  const handleActivarTarjeta = async () => {
    if (!selectedCard || selectedCard.estado !== "pendiente") return
    setIsActivandoTarjeta(true)
    const cardId = selectedCard.id
    const res = await activarGiftCard(cardId)
    setIsActivandoTarjeta(false)
    if (!res.success) {
      toast.error(res.error ?? "No se pudo activar la tarjeta")
      return
    }
    toast.success("Tarjeta activada")
    await reload()
    await abrirHistorial(cardId)
  }

  const handleCanjear = async () => {
    if (!selectedCard || !redeemMonto) return
    const monto = parseFloat(redeemMonto)
    if (monto <= 0 || monto > selectedCard.saldoActual) return
    setIsSubmitting(true)
    const cardId = selectedCard.id
    const cardCodigo = selectedCard.codigo
    const sucursalIdCanje = currentUser?.sucursalId ?? selectedCard?.sucursalId ?? null
    const res = await canjearGiftCard(cardId, monto, redeemNotas || undefined, null, sucursalIdCanje)
    setIsSubmitting(false)
    if (!res.success) { toast.error(`Error: ${res.error}`); return }
    toast.success(`Canjeados ${fmtMXN(monto)}. Saldo restante: ${fmtMXN(res.saldoNuevo ?? 0)}`)
    if (lovableResult?.giftcard?.folio === cardCodigo) notificarCanjeALovable(cardCodigo)
    setRedeemMonto(""); setRedeemNotas(""); setIsRedeemOpen(false)
    await reload()
    await abrirHistorial(cardId)
  }

  const abrirDialogoRecarga = (card: GiftCard) => {
    setSelectedCard(card)
    setRechargeMonto("")
    setRechargeNotas("")
    setRechargeMetodoPago("")
    setRechargeMetodoPagoOtro("")
    setRechargeSucursalId(currentUser?.sucursalId ?? card.sucursalId ?? "")
    setIsRechargeOpen(true)
  }

  const resetFormularioRecarga = () => {
    setRechargeMonto("")
    setRechargeNotas("")
    setRechargeSucursalId("")
    setRechargeMetodoPago("")
    setRechargeMetodoPagoOtro("")
  }

  const handleRecargar = async () => {
    if (!selectedCard || !rechargeMonto) return
    const monto = parseFloat(rechargeMonto)
    if (monto <= 0) return
    if (!rechargeMetodoPago) {
      toast.error("Selecciona el método de pago")
      return
    }
    if (rechargeMetodoPago === "otro" && !rechargeMetodoPagoOtro.trim()) {
      toast.error("Especifica el método de pago")
      return
    }
    if (!rechargeSucursalId) {
      toast.error("Selecciona la sucursal")
      return
    }
    const metodoPagoFinal =
      rechargeMetodoPago === "otro" ? rechargeMetodoPagoOtro.trim() : rechargeMetodoPago
    setIsSubmitting(true)
    const cardId = selectedCard.id
    const cardCodigo = selectedCard.codigo
    const res = await recargarGiftCard(
      cardId,
      monto,
      rechargeNotas || undefined,
      null,
      rechargeSucursalId,
      metodoPagoFinal,
    )
    setIsSubmitting(false)
    if (!res.success) { toast.error(`Error: ${res.error}`); return }
    if (res.pagoOmitido || res.advertenciaPago) {
      toast.success(`Recargados ${fmtMXN(monto)}. Nuevo saldo: ${fmtMXN(res.saldoNuevo ?? 0)}`)
    } else {
      toast.success(
        `Recargados ${fmtMXN(monto)}. Nuevo saldo: ${fmtMXN(res.saldoNuevo ?? 0)}. El cobro quedó registrado en Pagos → Cobros.`,
      )
    }
    if (res.advertenciaPago) {
      toast.warning(`Saldo recargado, pero hubo un problema al registrar el cobro en caja: ${res.advertenciaPago}`)
    }
    if (lovableResult?.giftcard?.folio === cardCodigo) notificarCanjeALovable(cardCodigo)
    resetFormularioRecarga()
    setIsRechargeOpen(false)
    await reload()
    await abrirHistorial(cardId)
  }

  const handleCancelar = async () => {
    if (!selectedCard) return
    setIsSubmitting(true)
    const res = await cancelarGiftCard(selectedCard.id)
    setIsSubmitting(false)
    if (!res.success) { toast.error(`Error: ${res.error}`); return }
    toast.success(`Gift card ${selectedCard.codigo} cancelada`)
    setIsCancelOpen(false); setSelectedCard(null)
    await reload()
  }

  const handleEliminar = async () => {
    if (!selectedCard) return
    setIsSubmitting(true)
    const res = await eliminarGiftCard(selectedCard.id)
    setIsSubmitting(false)
    if (!res.success) { toast.error(`Error al eliminar: ${res.error}`); return }
    toast.success(`Gift card ${selectedCard.codigo} eliminada`)
    setIsDeleteOpen(false); setSelectedCard(null)
    await reload()
  }

  const handleEditarGiftCard = async () => {
    if (!selectedCard) return
    setIsSubmitting(true)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any)
      .from('gift_cards')
      .update({
        cliente_id: editSelectedCliente?.id ?? null,
        sucursal_id: editSucursalId || null,
        fecha_vencimiento: editFechaExpiracion || null,
        ...(editNotas.trim() ? { notas: editNotas.trim() } : {}),
      })
      .eq('id', selectedCard.id)
    setIsSubmitting(false)
    if (error) {
      toast.error(`Error al guardar: ${error.message}`)
      return
    }
    toast.success(`Gift card ${selectedCard.codigo} actualizada`)
    setIsEditOpen(false)
    await reload()
  }

  const handleConsultarCodigo = async () => {
    const raw = consultaCodigo.trim()
    if (!raw) return
    setIsSearching(true)
    setConsultaError("")
    setConsultaCard(null)
    setConsultaTiendaPreview(null)
    setLovableResult(null)

    // ── PASO 1: buscar en BD local (para todos los códigos) ───────────────
    const variantes = variantesCodigoConsultaLovable(raw)
    const local = giftCards.find((c) =>
      variantes.some((v) => c.codigo.toUpperCase() === v.toUpperCase()),
    )
    const dbCard = local ?? (await getGiftCardByCodigoFromDBConVariantes(raw))
    if (dbCard) {
      setConsultaCard(dbCard)
      setIsSearching(false)
      return
    }

    // ── PASO 2: consultar API de Lovable ──────────────────────────────────
    const lovable = await verificarFolioEnLovable(raw)
    if (lovable.outcome === "voided") {
      setLovableResult({
        valid: false,
        giftcard: lovable.giftcard,
        errorKind: "voided",
      })
      setIsSearching(false)
      return
    }
    if (lovable.outcome === "expired") {
      setLovableResult({
        valid: false,
        giftcard: lovable.giftcard,
        errorKind: "expired",
      })
      setIsSearching(false)
      return
    }
    if (lovable.outcome === "found") {
      setLovableResult({ valid: true, giftcard: lovable.giftcard })
      setIsSearching(false)
      return
    }
    if (lovable.outcome === "fetch_failed") {
      setLovableResult({
        valid: false,
        errorKind: lovable.kind === "network" ? "connection_error" : "server_error",
      })
      setIsSearching(false)
      return
    }

    // ── PASO 3: no encontrado en Lovable ───────────────────────────────────
    setLovableResult({ valid: false, errorKind: "not_found" })
    setIsSearching(false)
  }


  /** Notifica a la API de Lovable que un código fue canjeado (fire-and-forget). */
  const notificarCanjeALovable = (folio: string) => {
    const sucursal = sucursales.find((s) => s.id === giftCardsSucursalScope)
    const redeemedBy = sucursal?.nombre ?? "Luna27"
    notificarCanjeEnLovable(folio, redeemedBy)
  }

  const handleVerDetalles = async (card: GiftCard) => {
    setSelectedCard(card)
    const txns = await getGiftCardTransaccionesFromDB(card.id)
    setTransacciones(txns)
    setIsViewOpen(true)
  }

  // ─────────────────────────────────────────────────────────────────────
  // Loading skeleton
  // ─────────────────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-muted-foreground">Cargando gift cards...</p>
        </div>
      </div>
    )
  }

  // ─────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Gift Cards</h1>
          <p className="text-muted-foreground">Gestiona tarjetas de regalo para tus clientes</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {puedeRegistrarVip && (
            <Button
              variant="outline"
              onClick={() => {
                setVipDialogInitial(null)
                setIsVipRegisterOpen(true)
              }}
            >
              <Crown className="mr-2 h-4 w-4 text-amber-600" />
              Registrar VIP Pass
            </Button>
          )}
          <Button onClick={() => setIsCreateOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Nueva Gift Card
          </Button>
        </div>
      </div>

      {/* ── Panel consulta rápida por código ── */}
      <Card className="border-2 border-primary/20 bg-primary/5">
        <CardContent className="pt-5 pb-4">
          <div className="flex items-center gap-2 mb-3">
            <CreditCard className="h-4 w-4 text-primary" />
            <p className="text-sm font-semibold text-primary">Consultar / Usar Gift Card</p>
            <span className="text-xs text-muted-foreground">— ingresa el código para agregar o descontar saldo</span>
          </div>
          <div className="flex gap-2">
            <Input
              placeholder="Código (GC-… o folio tienda: LUNA1m••••, 10 caracteres)"
              value={consultaCodigo}
              onChange={(e) => {
                setConsultaCodigo(e.target.value)
                setConsultaCard(null)
                setConsultaError("")
                setConsultaTiendaPreview(null)
                setLovableResult(null)
              }}
              onKeyDown={(e) => e.key === "Enter" && handleConsultarCodigo()}
              className="font-mono bg-white"
            />
            <Button onClick={handleConsultarCodigo} disabled={isSearching || !consultaCodigo.trim()}>
              {isSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span className="ml-2">Buscar</span>
            </Button>
          </div>

          {/* Resultado de la consulta */}
          {consultaError && (
            <p className="mt-3 text-sm text-red-600 flex items-center gap-1.5">
              <XCircle className="h-4 w-4" /> {consultaError}
            </p>
          )}

          {/* Resultado de API Lovable (códigos tienda en línea / GIFT) */}
          {lovableResult && (() => {
            if (lovableResult.errorKind === "voided") {
              return (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-4">
                  <p className="text-sm font-semibold text-red-800 flex items-center gap-1.5">
                    <XCircle className="h-4 w-4" /> {MSG_FOLIO_ANULADO_LOVABLE}
                  </p>
                  <p className="text-xs text-red-700 mt-1">
                    No se puede registrar ni cobrar este folio.
                  </p>
                </div>
              )
            }
            if (lovableResult.errorKind === "not_found") {
              return (
                <div className="mt-3 rounded-lg border border-border bg-muted/30 p-4 flex flex-col gap-3">
                  <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                    <XCircle className="h-4 w-4 text-muted-foreground" /> Folio no encontrado
                  </p>
                  <p className="text-sm text-muted-foreground -mt-1">
                    No está en la agenda ni la API pública de luna27.mx devolvió este folio (verify-code).
                    Si lo ves en el admin de la tienda pero aquí no, puede ser venta de prueba o un formato aún no
                    publicado en verify-code (p. ej. algunos folios LUNAd).
                  </p>
                  <p className="text-xs text-muted-foreground">¿Es una tarjeta física? Puedes registrarla aquí.</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full sm:w-auto"
                    onClick={abrirCrearTarjetaFisica}
                  >
                    <Plus className="h-4 w-4 mr-2" /> Crear como tarjeta física
                  </Button>
                </div>
              )
            }
            if (lovableResult.errorKind === "expired") {
              const gc = lovableResult.giftcard
              const fechaTxt = formatearFechaVigenciaLovable(gc?.expires_at)
              return (
                <div className="mt-3 rounded-lg border border-orange-200 bg-orange-50 p-4 flex flex-col gap-2">
                  <p className="text-sm font-semibold text-orange-800 flex items-center gap-1.5">
                    <XCircle className="h-4 w-4" /> Certificado expirado
                  </p>
                  <p className="text-sm text-orange-700">
                    {mensajeGiftCardExpiradaLovable(gc?.expires_at)}
                  </p>
                  {gc && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm border-t border-orange-100 pt-3">
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase font-medium">Folio</p>
                        <p className="font-mono font-medium">{gc.folio}</p>
                      </div>
                      {gc.package_name ? (
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase font-medium">Promo</p>
                          <p className="font-medium">{gc.package_name}</p>
                        </div>
                      ) : null}
                      {fechaTxt ? (
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase font-medium">Venció</p>
                          <p className="font-medium">{fechaTxt}</p>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              )
            }
            if (lovableResult.errorKind === "connection_error" || lovableResult.errorKind === "server_error") {
              return (
                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
                  <p className="text-sm font-semibold text-amber-700 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" />
                    {lovableResult.errorKind === "connection_error"
                      ? "No se pudo conectar con el servidor"
                      : "Error al verificar el código"}
                  </p>
                  <p className="text-sm text-amber-600 mt-1">Intenta de nuevo o contacta a soporte.</p>
                </div>
              )
            }
            if (!lovableResult.giftcard) return null
            const gc = lovableResult.giftcard
            const nombreServicio = gc.type === "gift" ? "Dinero electrónico" : gc.package_name
            const vigenciaTxt = formatearFechaVigenciaLovable(gc.expires_at)
            const esVipPass = esFolioVipPassDetectado({
              codigo: gc.folio || consultaCodigo,
              lovableType: gc.type,
              campana: vipCampanaActiva,
            })

            if (esVipPass) {
              return (
                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-4 flex flex-col gap-3">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-800">
                    <Crown className="h-4 w-4" /> Folio VIP Pass — no uses el flujo de gift card
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm border-t border-amber-100 pt-3">
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">Servicio</p>
                      <p className="font-medium">{gc.package_name || "—"}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">Monto</p>
                      <p className="font-bold text-lg leading-tight text-amber-800">{fmtMXN(gc.amount)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">Compradora</p>
                      <p className="font-medium">{gc.customer_name || "—"}</p>
                    </div>
                    {gc.recipient_name ? (
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase font-medium">Destinataria sugerida</p>
                        <p className="font-medium">{gc.recipient_name}</p>
                      </div>
                    ) : null}
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">Vigencia</p>
                      <p className="font-medium">{vigenciaTxt ?? "Sin vencimiento"}</p>
                    </div>
                  </div>
                  {puedeRegistrarVip ? (
                    <Button
                      type="button"
                      className="w-full sm:w-auto"
                      onClick={() => {
                        setVipDialogInitial({ folio: gc.folio || consultaCodigo.trim(), lovable: gc })
                        setIsVipRegisterOpen(true)
                      }}
                    >
                      <Crown className="h-4 w-4 mr-2" /> Registrar VIP Pass
                    </Button>
                  ) : (
                    <p className="text-sm text-amber-900">
                      Este folio es una VIP Pass. Pide a un admin o a recepción de La Aurora que la registre.
                    </p>
                  )}
                </div>
              )
            }

            if (!gc.redeemed) {
              return (
                <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 flex flex-col gap-3">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                    <CheckCircle className="h-4 w-4" /> Folio de tienda en línea — pendiente de activar
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm border-t border-emerald-100 pt-3">
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">Servicio</p>
                      <p className="font-medium">{nombreServicio}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">Monto</p>
                      <p className="font-bold text-lg leading-tight text-emerald-600">{fmtMXN(gc.amount)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">Cliente que compró</p>
                      <p className="font-medium">{gc.customer_name}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">Vigencia</p>
                      <p className="font-medium">{vigenciaTxt ?? "Sin vencimiento"}</p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={abrirActivarGiftCard}
                  >
                    <Plus className="h-4 w-4 mr-2" /> Activar Gift Card
                  </Button>
                </div>
              )
            }

            return (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-4 flex flex-col gap-2">
                <p className="text-sm font-semibold text-red-700 flex items-center gap-1.5">
                  <XCircle className="h-4 w-4" /> Este folio ya fue canjeado
                </p>
                <p className="text-sm text-red-600">
                  Canjeado el: {fmtDate(gc.redeemed_at)}
                  {gc.redeemed_by ? ` — ${gc.redeemed_by}` : ""}
                </p>
              </div>
            )
          })()}

          {consultaTiendaPreview && !consultaCard && (
            <div className="mt-3 rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-3">
              <div className="flex items-start gap-2">
                <BadgeCheck className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-semibold text-foreground">Folio de tienda en línea reconocido</p>
                  <p className="text-sm text-muted-foreground">
                    Aún no está registrado en el sistema. Al registrarlo quedará <strong>activo</strong> con saldo{" "}
                    <strong>{fmtMXN(consultaTiendaPreview.valor)}</strong>.
                  </p>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 text-sm border-t border-primary/10 pt-3">
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase font-medium">Servicio</p>
                  <p className="font-medium">{consultaTiendaPreview.servicio}</p>
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase font-medium">Código normalizado</p>
                  <p className="font-mono font-semibold">{consultaTiendaPreview.codigoNormalizado}</p>
                </div>
              </div>
              <Button type="button" className="w-full sm:w-auto" onClick={abrirRegistroTiendaPreview}>
                <Plus className="h-4 w-4 mr-2" /> Registrar en sistema…
              </Button>
            </div>
          )}

          {consultaCard && (() => {
            const esValida = consultaCard.estado === 'activa' && consultaCard.saldoActual > 0
            const esVip = esRegistroVipPass({ tipo: consultaCard.tipo, codigo: consultaCard.codigo })
            const usosRest = usosRestantesVipPass(
              consultaCard.saldoInicial,
              consultaCard.saldoActual,
              consultaCard.vipUsosTotal,
            )
            const usosHechos = usosHechosVipPass(
              consultaCard.saldoInicial,
              consultaCard.saldoActual,
              consultaCard.vipUsosTotal,
            )
            return (
              <div className={cn(
                "mt-3 rounded-lg border p-4 flex flex-col gap-3",
                esValida ? "bg-emerald-50 border-emerald-200" : "bg-white"
              )}>
                {/* Badge de estado de validez */}
                <div className="flex items-center gap-2 flex-wrap">
                  {esValida ? (
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                      <CheckCircle className="h-4 w-4" /> {esVip ? "VIP Pass válido" : "Gift card válida"} — lista para usar
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700">
                      <XCircle className="h-4 w-4" /> {esVip ? "VIP Pass" : "Gift card"} {estadoConfig[consultaCard.estado]?.label ?? consultaCard.estado} — no disponible para cobro
                    </span>
                  )}
                  {esVip && (
                    <Badge className="bg-amber-100 text-amber-800 border-amber-200">VIP Pass</Badge>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  {/* Info */}
                  <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">Código</p>
                      <p className="font-mono font-bold text-sm">{consultaCard.codigo}</p>
                    </div>
                    {esVip && (
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase font-medium">Servicio</p>
                        <p className="font-semibold text-sm">{consultaCard.vipServicio || "—"}</p>
                      </div>
                    )}
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">
                        {esVip ? "Saldo / usos" : "Saldo disponible"}
                      </p>
                      <p className={cn(
                        "font-bold text-lg leading-tight",
                        consultaCard.saldoActual > 0 ? "text-emerald-600" : "text-red-500"
                      )}>
                        {fmtMXN(consultaCard.saldoActual)}
                      </p>
                      {esVip && usosRest != null && (
                        <p className="text-xs text-muted-foreground">
                          {usosHechos ?? "—"}/{consultaCard.vipUsosTotal} usos · {usosRest} restantes
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">Carga original</p>
                      <p className="font-semibold text-sm">{fmtMXN(consultaCard.saldoInicial)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">Vence</p>
                      <p className="text-sm font-medium">
                        {consultaCard.fechaExpiracion
                          ? new Date(consultaCard.fechaExpiracion + 'T00:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
                          : <span className="text-muted-foreground">Sin vencimiento</span>}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium">Cliente</p>
                      <p className="text-sm font-medium">
                        {consultaCard.clienteNombre ?? <span className="text-muted-foreground">Sin asignar</span>}
                      </p>
                    </div>
                  </div>

                  {/* Acciones */}
                  <div className="flex gap-2 sm:flex-col">
                    <Button
                      size="sm"
                      className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 flex-1 sm:flex-none"
                      disabled={consultaCard.estado === 'cancelada' || consultaCard.estado === 'expirada'}
                      onClick={() => abrirDialogoRecarga(consultaCard)}
                    >
                      <ArrowUpCircle className="h-4 w-4" /> Agregar saldo
                    </Button>
                    <Button
                      size="sm"
                      variant={esValida ? "default" : "outline"}
                      className={cn("gap-1.5 flex-1 sm:flex-none", esValida && "bg-primary")}
                      disabled={!esValida}
                      onClick={() => { setSelectedCard(consultaCard); setRedeemMonto(""); setRedeemNotas(""); setIsRedeemOpen(true) }}
                    >
                      <ArrowDownCircle className="h-4 w-4" /> Cobrar / Descontar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="gap-1.5 flex-1 sm:flex-none text-muted-foreground"
                      onClick={() => handleVerDetalles(consultaCard)}
                    >
                      <Eye className="h-4 w-4" /> Ver historial
                    </Button>
                  </div>
                </div>
              </div>
            )
          })()}
        </CardContent>
      </Card>

      {/* KPIs */}
      {currentUser?.role !== "manager" && (
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Emitidas</CardTitle>
              <Gift className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{totalEmitidas}</div>
              <p className="text-xs text-muted-foreground">tarjetas creadas</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Activas</CardTitle>
              <CheckCircle className="h-4 w-4 text-green-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{totalActivas}</div>
              <p className="text-xs text-muted-foreground">en circulación</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Pendientes</CardTitle>
              <CreditCard className="h-4 w-4 text-yellow-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{totalPendientes}</div>
              <p className="text-xs text-muted-foreground">tarjetas en estado Pendiente</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Saldo Total</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{fmtMXN(saldoTotal)}</div>
              <p className="text-xs text-muted-foreground">en tarjetas activas</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tabla */}
      <Card>
        <CardHeader>
          <CardTitle>Lista de Gift Cards</CardTitle>
          <CardDescription>Administra todas las tarjetas de regalo</CardDescription>
        </CardHeader>
        <CardContent>
          {/* Filtros */}
          <div className="flex gap-4 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Buscar por código o cliente..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={filterEstado} onValueChange={(v) => { setFilterEstado(v); setCurrentPage(0) }}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Filtrar por estado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los estados</SelectItem>
                <SelectItem value="pendiente">Pendiente</SelectItem>
                <SelectItem value="activa">Activa</SelectItem>
                <SelectItem value="agotada">Agotada</SelectItem>
                <SelectItem value="cancelada">Cancelada</SelectItem>
                <SelectItem value="expirada">Expirada</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Saldo</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Sucursal</TableHead>
                <TableHead>Emisión</TableHead>
                <TableHead>Expiración</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((card) => {
                const cfg = estadoConfig[card.estado]
                return (
                  <TableRow key={card.id}>
                    <TableCell className="font-mono font-semibold text-sm">{card.codigo}</TableCell>
                    <TableCell className="text-sm">{card.clienteNombre || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell>
                      <span className="font-semibold">{fmtMXN(card.saldoActual)}</span>
                      {card.saldoActual !== card.saldoInicial && (
                        <span className="text-xs text-muted-foreground ml-1">/ {fmtMXN(card.saldoInicial)}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge className={`${cfg.className} border text-xs`}>{cfg.label}</Badge>
                    </TableCell>
                    <TableCell className="text-sm">{card.sucursalNombre}</TableCell>
                    <TableCell className="text-sm">{fmtDate(card.fechaEmision)}</TableCell>
                    <TableCell className="text-sm">{fmtDate(card.fechaExpiracion)}</TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => handleVerDetalles(card)}>
                            <Eye className="mr-2 h-4 w-4" />
                            Ver Detalles
                          </DropdownMenuItem>

                          {card.estado === "activa" && isAdmin && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onClick={() => { setSelectedCard(card); setIsRedeemOpen(true) }}>
                                <ArrowDownCircle className="mr-2 h-4 w-4" />
                                Canjear saldo
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => abrirDialogoRecarga(card)}>
                                <ArrowUpCircle className="mr-2 h-4 w-4" />
                                Recargar saldo
                              </DropdownMenuItem>
                            </>
                          )}

                          {card.estado === "agotada" && isAdmin && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onClick={() => abrirDialogoRecarga(card)}>
                                <ArrowUpCircle className="mr-2 h-4 w-4" />
                                Recargar saldo
                              </DropdownMenuItem>
                            </>
                          )}

                          {(card.estado === "activa" || card.estado === "pendiente") && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => { setSelectedCard(card); setIsCancelOpen(true) }}
                                className="text-red-600 focus:text-red-600 focus:bg-red-50"
                              >
                                <XCircle className="mr-2 h-4 w-4" />
                                Cancelar tarjeta
                              </DropdownMenuItem>
                            </>
                          )}

                          {currentUser?.role === "admin" && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onClick={() => {
                                setSelectedCard(card)
                                setEditSucursalId(card.sucursalId || "")
                                setEditFechaExpiracion(card.fechaExpiracion || "")
                                setEditSelectedCliente(card.clienteNombre ? { id: card.clienteId ?? "", nombre: card.clienteNombre, apellido: "", telefono: "" } as Cliente : null)
                                setEditNotas("")
                                setEditClienteMode("existing")
                                setEditClienteSearchQuery("")
                                setEditClientesBusqueda([])
                                setIsEditOpen(true)
                              }}>
                                <Pencil className="mr-2 h-4 w-4" />
                                Editar datos
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => { setSelectedCard(card); setIsDeleteOpen(true) }}
                                className="text-red-700 focus:text-red-700 focus:bg-red-50 font-medium"
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Eliminar permanentemente
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              })}
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-10 text-muted-foreground">
                    {searchTerm || filterEstado !== "todos"
                      ? "No se encontraron resultados para los filtros aplicados"
                      : "Aún no hay gift cards. ¡Crea la primera!"}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          {/* ── Paginación ────────────────────────────────────── */}
          {totalCount > PAGE_SIZE && (
            <div className="flex items-center justify-between pt-3 border-t mt-2">
              <span className="text-xs text-muted-foreground">
                {totalCount} tarjetas · página {currentPage + 1} de {Math.ceil(totalCount / PAGE_SIZE)}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(p => p - 1)}
                  disabled={currentPage === 0}
                >
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(p => p + 1)}
                  disabled={currentPage >= Math.ceil(totalCount / PAGE_SIZE) - 1}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ══════════════════════════════════════════════════════
          DIALOGS
      ══════════════════════════════════════════════════════ */}

      {/* Crear */}
      <Dialog open={isCreateOpen} onOpenChange={(open) => { if (!open) resetCreateForm(); setIsCreateOpen(open) }}>
        <DialogContent
          showCloseButton
          className={cn(
            "max-w-md gap-0 p-0 sm:max-w-lg",
            "flex max-h-[min(90dvh,calc(100dvh-2rem))] flex-col overflow-hidden",
          )}
        >
          <DialogHeader className="shrink-0 space-y-2 border-border border-b px-6 pb-4 pt-6 pr-14 text-center sm:text-left">
            <DialogTitle>Nueva Gift Card</DialogTitle>
            <DialogDescription>Ingresa los datos de la nueva tarjeta de regalo</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-6 pb-2 pt-4">
          <div className="grid gap-4 pb-4">

            {/* Código */}
            <div className="grid gap-2">
              <Label>Código / Clave de la tarjeta *</Label>
              <div className="flex gap-2">
                <Input
                  placeholder="Ej. GC-… o folio tienda LUNA1m + 4 caracteres"
                  value={newCodigo}
                  onChange={(e) => {
                    setNewCodigo(e.target.value)
                    setCreateFolioStatus(null)
                    setCreateFolioData(null)
                  }}
                  onBlur={validarFolioCreate}
                  className="font-mono"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  title="Generar código automático"
                  onClick={() => setNewCodigo(generarCodigoGiftCard())}
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Folios LUNA1m, LUNA2m, LUNA3m o LUNA4m (10 caracteres en total): se reconoce el servicio y el monto; la tarjeta queda activa al crear.
              </p>
              {createFolioStatus === "checking" && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Verificando folio…
                </div>
              )}
              {createFolioStatus === "en_agenda" && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900 space-y-0.5">
                  <p className="font-semibold flex items-center gap-1">
                    <XCircle className="h-3.5 w-3.5" />
                    {createFolioData?.clienteNombre === null
                      ? "Esta gift card ya fue utilizada o está cancelada y no puede reasignarse."
                      : "Este folio ya está activo en la agenda"
                    }
                  </p>
                  {createFolioData?.clienteNombre && <p>Cliente: {createFolioData.clienteNombre}</p>}
                  {createFolioData?.sucursalNombre && <p>Sucursal: {createFolioData.sucursalNombre}</p>}
                  {createFolioData?.fechaActivacion && <p>Fecha de activación: {fmtDate(createFolioData.fechaActivacion)}</p>}
                </div>
              )}
              {createFolioStatus === "lovable_valid" && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs text-emerald-900 space-y-1">
                  <p className="font-semibold flex items-center gap-1">
                    <CheckCircle className="h-3.5 w-3.5" /> Tienda en línea: {createFolioData?.packageName} — {fmtMXN(createFolioData?.amount ?? 0)}
                  </p>
                  <p className="text-emerald-800/95 leading-snug">
                    El cliente ya pagó en luna27.mx. No uses método de pago en mostrador: solo elige sucursal y guarda
                    para activar el folio (el registro en Pagos no suma al total del día).
                  </p>
                  <p className="text-emerald-800/95">
                    Vigencia:{" "}
                    <strong>
                      {formatearFechaVigenciaLovable(createFolioData?.expiresAt) ?? "Sin vencimiento"}
                    </strong>
                  </p>
                </div>
              )}
              {createFolioStatus === "lovable_voided" && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900 space-y-0.5">
                  <p className="font-semibold flex items-center gap-1">
                    <XCircle className="h-3.5 w-3.5" /> {MSG_FOLIO_ANULADO_LOVABLE}
                  </p>
                  <p>No se puede registrar ni cobrar este folio.</p>
                </div>
              )}
              {createFolioStatus === "lovable_expired" && (
                <div className="rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-900 space-y-0.5">
                  <p className="font-semibold flex items-center gap-1">
                    <XCircle className="h-3.5 w-3.5" /> {mensajeGiftCardExpiradaLovable(createFolioData?.expiresAt)}
                  </p>
                  <p>No se puede activar este folio en la agenda.</p>
                </div>
              )}
              {createFolioStatus === "lovable_redeemed" && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 space-y-0.5">
                  <p className="font-semibold flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" /> Este folio ya fue procesado en tienda en línea pero no está registrado en la agenda.
                  </p>
                  <p>Puedes continuar para registrarlo.</p>
                </div>
              )}
              {createFolioStatus === "lovable_error" && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 space-y-0.5">
                  <p className="font-semibold flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" /> No se pudo verificar con tienda en línea.
                  </p>
                  <p>Puedes continuar como tarjeta física.</p>
                </div>
              )}
              {createFolioStatus === "not_found" && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
                  {newMonto
                    ? `✓ Gift card encontrada — saldo: ${fmtMXN(Number(newMonto))}. Puedes asignarle un cliente a continuación.`
                    : "Folio no encontrado en tienda en línea. Puedes registrarlo como tarjeta física."
                  }
                </div>
              )}
            </div>

            <div className="grid gap-2">
              <Label>Monto Inicial *</Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                <Input
                  type="number"
                  min="1"
                  step="any"
                  placeholder="500.00"
                  value={newMonto}
                  onChange={(e) => setNewMonto(e.target.value)}
                  readOnly={createFolioStatus === "lovable_valid" || createFolioStatus === "lovable_redeemed"}
                  className={cn("pl-7", (createFolioStatus === "lovable_valid" || createFolioStatus === "lovable_redeemed") && "bg-muted/60 cursor-not-allowed")}
                />
              </div>
              {(createFolioStatus === "lovable_valid" || createFolioStatus === "lovable_redeemed") && (
                <p className="text-xs text-muted-foreground">El monto lo fija el folio de la tienda en línea.</p>
              )}
            </div>
            {/* Método de pago — oculto en tienda en línea (Lovable); el sistema asigna el registro interno */}
            {createFolioStatus !== "lovable_valid" && (
              <div className="grid gap-2">
                <Label>Método de Pago *</Label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: "efectivo", label: "Efectivo" },
                    { value: "tarjeta", label: "Tarjeta" },
                    { value: "cortesia", label: "Cortesía" },
                    { value: "otro", label: "Otro" },
                  ].map((op) => (
                    <button
                      key={op.value}
                      type="button"
                      onClick={() => {
                        setNewMetodoPago(op.value)
                        if (op.value !== "otro") setNewMetodoPagoOtro("")
                      }}
                      className={cn(
                        "rounded-md border px-3 py-2 text-sm font-medium transition-colors",
                        newMetodoPago === op.value
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background hover:bg-accent",
                      )}
                    >
                      {op.label}
                    </button>
                  ))}
                </div>
                {newMetodoPago === "otro" && (
                  <Input
                    placeholder="Especifica el método de pago..."
                    value={newMetodoPagoOtro}
                    onChange={(e) => setNewMetodoPagoOtro(e.target.value)}
                    className="mt-1"
                    autoFocus
                  />
                )}
                {!newMetodoPago && (
                  <p className="text-xs text-muted-foreground">
                    Cómo te pagó el cliente en esta sucursal.
                  </p>
                )}
              </div>
            )}

            <div className="grid gap-2">
              <Label>Sucursal *</Label>
              <Select value={newSucursalId} onValueChange={setNewSucursalId}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar sucursal" />
                </SelectTrigger>
                <SelectContent>
                  {sucursales.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.nombre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* ── Cliente ── */}
            <div className="grid gap-2">
              <Label>Cliente (Opcional)</Label>
              <Tabs
                value={clienteMode}
                onValueChange={(v) => {
                  setClienteMode(v as "existing" | "new")
                  setClienteSearchQuery("")
                  setClientesBusqueda([])
                  setSelectedCliente(null)
                }}
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="existing">Cliente existente</TabsTrigger>
                  <TabsTrigger value="new">Nuevo cliente</TabsTrigger>
                </TabsList>

                <TabsContent value="existing" className="space-y-2 mt-2">
                  {selectedCliente ? (
                    <div className="flex items-center gap-3 px-3 py-2 rounded-md bg-primary/5 border border-primary/20">
                      <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{selectedCliente.nombre} {selectedCliente.apellido}</p>
                        <p className="text-xs text-muted-foreground">{selectedCliente.telefono}</p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => { setSelectedCliente(null); setClienteSearchQuery("") }}
                      >
                        Cambiar
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                        <Input
                          placeholder="Buscar por nombre, teléfono o email..."
                          value={clienteSearchQuery}
                          onChange={(e) => setClienteSearchQuery(e.target.value)}
                          className="pl-9"
                        />
                      </div>
                      <div className="border rounded-md">
                        <ScrollArea className="h-[140px]">
                          <div className="p-2 space-y-1">
                            {isLoadingClientes ? (
                              <div className="flex items-center justify-center py-6">
                                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                              </div>
                            ) : clienteSearchQuery.trim() === "" ? (
                              <p className="p-3 text-sm text-muted-foreground text-center">
                                Escribe para buscar clientes
                              </p>
                            ) : clientesBusqueda.length === 0 ? (
                              <p className="p-3 text-sm text-muted-foreground text-center">
                                Sin resultados. Prueba otro término.
                              </p>
                            ) : clientesBusqueda.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => setSelectedCliente(c)}
                                className="w-full text-left px-3 py-2 rounded-md hover:bg-accent transition-colors flex items-center gap-3"
                              >
                                <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                                  <UserIcon className="h-4 w-4 text-primary" />
                                </div>
                                <div>
                                  <p className="text-sm font-medium">{c.nombre} {c.apellido}</p>
                                  <p className="text-xs text-muted-foreground">{c.telefono}{c.email ? ` · ${c.email}` : ""}</p>
                                </div>
                              </button>
                            ))}
                          </div>
                        </ScrollArea>
                      </div>
                    </>
                  )}
                </TabsContent>

                <TabsContent value="new" className="space-y-3 mt-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Nombre *</Label>
                      <Input
                        value={nuevoClienteData.nombre}
                        onChange={(e) => setNuevoClienteData({ ...nuevoClienteData, nombre: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Apellido *</Label>
                      <Input
                        value={nuevoClienteData.apellido}
                        onChange={(e) => setNuevoClienteData({ ...nuevoClienteData, apellido: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Teléfono *</Label>
                      <Input
                        type="tel"
                        value={nuevoClienteData.telefono}
                        onChange={(e) => setNuevoClienteData({ ...nuevoClienteData, telefono: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Email</Label>
                      <Input
                        type="email"
                        value={nuevoClienteData.email}
                        onChange={(e) => setNuevoClienteData({ ...nuevoClienteData, email: e.target.value })}
                      />
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            </div>

            {/* Vigencia */}
            <div className="grid gap-2">
              <Label className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                Vigencia
              </Label>
              {createFolioStatus === "lovable_valid" || createFolioStatus === "lovable_expired" ? (
                <>
                  <Input
                    readOnly
                    value={
                      formatearFechaVigenciaLovable(createFolioData?.expiresAt)
                      ?? "Sin vencimiento (tienda en línea)"
                    }
                    className="bg-muted/60 cursor-not-allowed"
                  />
                  <p className="text-xs text-muted-foreground">
                    La vigencia la define la promo en luna27.mx.
                  </p>
                </>
              ) : (
                <>
                  <Select value={newVigencia} onValueChange={setNewVigencia}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {VIGENCIA_OPCIONES.map((op) => (
                        <SelectItem key={op.value} value={op.value}>{op.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {newVigencia === "personalizada" && (
                    <Input
                      type="date"
                      value={newExpiracion}
                      onChange={(e) => setNewExpiracion(e.target.value)}
                      min={new Date().toISOString().split("T")[0]}
                    />
                  )}
                  {newVigencia !== "sin_vigencia" && newVigencia !== "personalizada" && (
                    <p className="text-xs text-muted-foreground">
                      Expira el: <strong>{fmtDate(calcularFechaExpiracion(newVigencia, ""))}</strong>
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
          </div>
          <DialogFooter className="shrink-0 gap-3 border-border border-t bg-background px-6 py-4">
            <Button variant="outline" onClick={() => { resetCreateForm(); setIsCreateOpen(false) }} disabled={isSubmitting}>
              Cancelar
            </Button>
            <Button onClick={handleCreate} disabled={isSubmitting || !newMonto || !newSucursalId || !newCodigo.trim() || (createFolioStatus !== "lovable_valid" && (!newMetodoPago || (newMetodoPago === "otro" && !newMetodoPagoOtro.trim()))) || createFolioStatus === "checking" || createFolioStatus === "en_agenda" || createFolioStatus === "lovable_expired" || createFolioStatus === "lovable_voided"}>
              {isSubmitting ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Creando...</> : "Crear Gift Card"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Canjear */}
      <Dialog open={isRedeemOpen} onOpenChange={setIsRedeemOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Canjear Saldo</DialogTitle>
            <DialogDescription>
              {selectedCard?.codigo} · Saldo disponible: <strong>{selectedCard && fmtMXN(selectedCard.saldoActual)}</strong>
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label>Monto a Canjear *</Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                <Input
                  type="number"
                  min="0.01"
                  step="any"
                  max={selectedCard?.saldoActual}
                  placeholder="0.00"
                  value={redeemMonto}
                  onChange={(e) => setRedeemMonto(e.target.value)}
                  className="pl-7"
                />
              </div>
              {redeemMonto && parseFloat(redeemMonto) > (selectedCard?.saldoActual ?? 0) && (
                <p className="text-xs text-red-500">El monto supera el saldo disponible</p>
              )}
            </div>
            <div className="grid gap-2">
              <Label>Notas (Opcional)</Label>
              <Textarea
                placeholder="Descripción del canje..."
                value={redeemNotas}
                onChange={(e) => setRedeemNotas(e.target.value)}
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsRedeemOpen(false)} disabled={isSubmitting}>Cancelar</Button>
            <Button
              onClick={handleCanjear}
              disabled={
                isSubmitting ||
                !redeemMonto ||
                parseFloat(redeemMonto) <= 0 ||
                parseFloat(redeemMonto) > (selectedCard?.saldoActual ?? 0)
              }
            >
              {isSubmitting ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Canjeando...</> : <><ArrowDownCircle className="h-4 w-4 mr-2" />Canjear</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Recargar */}
      <Dialog
        open={isRechargeOpen}
        onOpenChange={(open) => {
          setIsRechargeOpen(open)
          if (!open) resetFormularioRecarga()
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recargar Saldo</DialogTitle>
            <DialogDescription>
              {selectedCard?.codigo} · Saldo actual: <strong>{selectedCard && fmtMXN(selectedCard.saldoActual)}</strong>
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label>Monto a Recargar *</Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                <Input
                  type="number"
                  min="0.01"
                  step="any"
                  placeholder="0.00"
                  value={rechargeMonto}
                  onChange={(e) => setRechargeMonto(e.target.value)}
                  className="pl-7"
                />
              </div>
            </div>
            <div className="grid gap-2">
              <Label>Método de Pago *</Label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: "efectivo", label: "Efectivo" },
                  { value: "tarjeta", label: "Tarjeta" },
                  { value: "cortesia", label: "Cortesía" },
                  { value: "otro", label: "Otro" },
                ].map((op) => (
                  <button
                    key={op.value}
                    type="button"
                    onClick={() => {
                      setRechargeMetodoPago(op.value)
                      if (op.value !== "otro") setRechargeMetodoPagoOtro("")
                    }}
                    className={cn(
                      "rounded-md border px-3 py-2 text-sm font-medium transition-colors",
                      rechargeMetodoPago === op.value
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background hover:bg-accent",
                    )}
                  >
                    {op.label}
                  </button>
                ))}
              </div>
              {rechargeMetodoPago === "otro" && (
                <Input
                  placeholder="Especifica el método de pago..."
                  value={rechargeMetodoPagoOtro}
                  onChange={(e) => setRechargeMetodoPagoOtro(e.target.value)}
                  className="mt-1"
                  autoFocus
                />
              )}
              {!rechargeMetodoPago && (
                <p className="text-xs text-muted-foreground">
                  Cómo te pagó el cliente en esta sucursal.
                </p>
              )}
            </div>
            <div className="grid gap-2">
              <Label>Sucursal *</Label>
              <Select value={rechargeSucursalId} onValueChange={setRechargeSucursalId}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar sucursal" />
                </SelectTrigger>
                <SelectContent>
                  {sucursales.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.nombre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Notas (Opcional)</Label>
              <Textarea
                placeholder="Motivo de la recarga..."
                value={rechargeNotas}
                onChange={(e) => setRechargeNotas(e.target.value)}
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsRechargeOpen(false)} disabled={isSubmitting}>Cancelar</Button>
            <Button
              onClick={handleRecargar}
              disabled={
                isSubmitting ||
                !rechargeMonto ||
                parseFloat(rechargeMonto) <= 0 ||
                !rechargeSucursalId ||
                !rechargeMetodoPago ||
                (rechargeMetodoPago === "otro" && !rechargeMetodoPagoOtro.trim())
              }
            >
              {isSubmitting ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Recargando...</> : <><ArrowUpCircle className="h-4 w-4 mr-2" />Recargar</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancelar (AlertDialog) */}
      <AlertDialog open={isCancelOpen} onOpenChange={setIsCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cancelar esta gift card?</AlertDialogTitle>
            <AlertDialogDescription>
              La tarjeta <strong>{selectedCard?.codigo}</strong> quedará cancelada de forma permanente y no podrá ser utilizada. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSubmitting}>No, conservar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleCancelar}
              disabled={isSubmitting}
              className="bg-red-600 hover:bg-red-700"
            >
              {isSubmitting ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Cancelando...</> : "Sí, cancelar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Eliminar (solo admin) */}
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-700">
              <Trash2 className="h-5 w-5" />
              Eliminar gift card permanentemente
            </AlertDialogTitle>
            <AlertDialogDescription>
              Estás a punto de eliminar la gift card <strong className="font-mono">{selectedCard?.codigo}</strong> de forma definitiva.
              Se borrarán también todas sus transacciones. <strong>Esta acción es irreversible.</strong>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSubmitting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleEliminar}
              disabled={isSubmitting}
              className="bg-red-700 hover:bg-red-800"
            >
              {isSubmitting ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Eliminando...</> : "Sí, eliminar definitivamente"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Editar datos (solo admin) */}
      <Dialog open={isEditOpen} onOpenChange={(open) => {
        if (!open) {
          setEditClienteSearchQuery("")
          setEditClientesBusqueda([])
        }
        setIsEditOpen(open)
      }}>
        <DialogContent
          showCloseButton
          className={cn(
            "max-w-md gap-0 p-0 sm:max-w-lg",
            "flex max-h-[min(90dvh,calc(100dvh-2rem))] flex-col overflow-hidden",
          )}
        >
          <DialogHeader className="shrink-0 space-y-2 border-border border-b px-6 pb-4 pt-6 pr-14 text-center sm:text-left">
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-4 w-4" />
              Editar Gift Card
            </DialogTitle>
            <DialogDescription>
              {selectedCard?.codigo} — modifica los datos editables de esta tarjeta
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-6 pb-2 pt-4">
            <div className="grid gap-4 pb-4">

              {/* Cliente */}
              <div className="grid gap-2">
                <Label>Cliente</Label>
                <Tabs
                  value={editClienteMode}
                  onValueChange={(v) => {
                    setEditClienteMode(v as "existing" | "new")
                    setEditClienteSearchQuery("")
                    setEditClientesBusqueda([])
                  }}
                >
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="existing">Cliente existente</TabsTrigger>
                    <TabsTrigger value="new">Sin cliente</TabsTrigger>
                  </TabsList>

                  <TabsContent value="existing" className="space-y-2 mt-2">
                    {editSelectedCliente ? (
                      <div className="flex items-center gap-3 px-3 py-2 rounded-md bg-primary/5 border border-primary/20">
                        <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium">{editSelectedCliente.nombre} {editSelectedCliente.apellido}</p>
                          <p className="text-xs text-muted-foreground">{editSelectedCliente.telefono}</p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => { setEditSelectedCliente(null); setEditClienteSearchQuery("") }}
                        >
                          Cambiar
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="relative">
                          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                          <Input
                            placeholder="Buscar por nombre, teléfono o email..."
                            value={editClienteSearchQuery}
                            onChange={(e) => setEditClienteSearchQuery(e.target.value)}
                            className="pl-9"
                          />
                        </div>
                        <div className="border rounded-md">
                          <ScrollArea className="h-[140px]">
                            <div className="p-2 space-y-1">
                              {editClienteSearchQuery.trim() === "" ? (
                                <p className="p-3 text-sm text-muted-foreground text-center">
                                  Escribe para buscar clientes
                                </p>
                              ) : editClientesBusqueda.length === 0 ? (
                                <p className="p-3 text-sm text-muted-foreground text-center">
                                  Sin resultados. Prueba otro término.
                                </p>
                              ) : editClientesBusqueda.map((c) => (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => setEditSelectedCliente(c)}
                                  className="w-full text-left px-3 py-2 rounded-md hover:bg-accent transition-colors flex items-center gap-3"
                                >
                                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                                    <UserIcon className="h-4 w-4 text-primary" />
                                  </div>
                                  <div>
                                    <p className="text-sm font-medium">{c.nombre} {c.apellido}</p>
                                    <p className="text-xs text-muted-foreground">{c.telefono}{c.email ? ` · ${c.email}` : ""}</p>
                                  </div>
                                </button>
                              ))}
                            </div>
                          </ScrollArea>
                        </div>
                      </>
                    )}
                  </TabsContent>

                  <TabsContent value="new" className="mt-2">
                    <div className="flex flex-col items-center gap-3 py-4 border rounded-md bg-muted/20">
                      <UserIcon className="h-8 w-8 text-muted-foreground" />
                      <p className="text-sm text-muted-foreground text-center">
                        La gift card quedará sin cliente asignado
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditSelectedCliente(null)}
                      >
                        Confirmar "Sin cliente"
                      </Button>
                    </div>
                  </TabsContent>
                </Tabs>
              </div>

              {/* Sucursal */}
              <div className="grid gap-2">
                <Label>Sucursal</Label>
                <Select value={editSucursalId} onValueChange={setEditSucursalId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar sucursal" />
                  </SelectTrigger>
                  <SelectContent>
                    {sucursales.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.nombre}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Fecha de expiración */}
              <div className="grid gap-2">
                <Label className="flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" />
                  Fecha de expiración
                </Label>
                <div className="flex gap-2">
                  <Input
                    type="date"
                    value={editFechaExpiracion}
                    onChange={(e) => setEditFechaExpiracion(e.target.value)}
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditFechaExpiracion("")}
                    className="shrink-0"
                  >
                    Sin vencimiento
                  </Button>
                </div>
                {!editFechaExpiracion && (
                  <p className="text-xs text-muted-foreground">La tarjeta no tendrá fecha de vencimiento</p>
                )}
              </div>

              {/* Notas */}
              <div className="grid gap-2">
                <Label>Notas (opcional)</Label>
                <Textarea
                  placeholder="Observaciones sobre esta gift card..."
                  value={editNotas}
                  onChange={(e) => setEditNotas(e.target.value)}
                  rows={2}
                />
              </div>

            </div>
          </div>

          <DialogFooter className="shrink-0 gap-3 border-border border-t bg-background px-6 py-4">
            <Button variant="outline" onClick={() => setIsEditOpen(false)} disabled={isSubmitting}>
              Cancelar
            </Button>
            <Button onClick={handleEditarGiftCard} disabled={isSubmitting || !editSucursalId}>
              {isSubmitting
                ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Guardando...</>
                : <><Pencil className="h-4 w-4 mr-2" />Guardar cambios</>
              }
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Ver Detalles + Historial */}
      <Dialog open={isViewOpen} onOpenChange={setIsViewOpen}>
        <DialogContent className="flex h-auto max-h-[min(90dvh,calc(100vh-2rem))] min-h-0 w-[calc(100%-2rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          <DialogHeader className="flex-shrink-0 border-b px-6 pt-5 pb-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-primary/10 rounded-lg">
                  <Gift className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <DialogTitle className="font-mono text-lg">{selectedCard?.codigo}</DialogTitle>
                  {selectedCard && (
                    <div className="flex items-center gap-2 mt-1">
                      <Badge className={`${estadoConfig[selectedCard.estado].className} border text-xs`}>
                        {estadoConfig[selectedCard.estado].label}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {(() => {
                          const fechasConCanje = new Set(transacciones.filter(t => t.tipo === 'canje').map(t => t.fecha?.substring(0, 10)))
                          const count = transacciones.filter(t => t.tipo !== 'vip_pass' || !fechasConCanje.has(t.fecha?.substring(0, 10))).length
                          return `${count} movimiento${count !== 1 ? "s" : ""}`
                        })()}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              {/* Acciones rápidas dentro del dialog */}
              {selectedCard && (
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                  {selectedCard.estado === "pendiente" && (
                    <Button
                      size="sm"
                      className="h-8 gap-1.5 bg-green-600 hover:bg-green-700"
                      disabled={isActivandoTarjeta}
                      onClick={handleActivarTarjeta}
                    >
                      {isActivandoTarjeta ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <BadgeCheck className="h-3.5 w-3.5" />
                      )}
                      Activar tarjeta
                    </Button>
                  )}
                  {selectedCard.estado === "activa" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                      onClick={() => {
                        setIsViewOpen(false)
                        abrirDialogoRecarga(selectedCard)
                      }}
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5" /> Agregar
                    </Button>
                  )}
                  {selectedCard.estado === 'activa' && selectedCard.saldoActual > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 h-8"
                      onClick={() => { setIsViewOpen(false); setRedeemMonto(""); setRedeemNotas(""); setIsRedeemOpen(true) }}
                    >
                      <ArrowDownCircle className="h-3.5 w-3.5" /> Descontar
                    </Button>
                  )}
                </div>
              )}
            </div>
          </DialogHeader>

          {selectedCard && (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">
              <div className="space-y-5">
                {/* Saldo + gastos destacados */}
                <div className="grid grid-cols-3 gap-3 p-4 bg-muted/40 rounded-xl">
                  <div className="text-center">
                    <p className="text-[10px] text-muted-foreground uppercase font-medium mb-1">Saldo actual</p>
                    <p className={cn("text-xl font-bold", selectedCard.saldoActual > 0 ? "text-emerald-600" : "text-red-500")}>
                      {fmtMXN(selectedCard.saldoActual)}
                    </p>
                  </div>
                  <div className="text-center border-x">
                    <p className="text-[10px] text-muted-foreground uppercase font-medium mb-1">Carga total</p>
                    <p className="text-xl font-bold">{fmtMXN(selectedCard.saldoInicial)}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-[10px] text-muted-foreground uppercase font-medium mb-1">Total usado</p>
                    <p className="text-xl font-bold text-orange-600">{fmtMXN(selectedCard.saldoInicial - selectedCard.saldoActual)}</p>
                  </div>
                </div>

                {/* Detalles */}
                {(() => {
                  // Extraer método de pago: primero del objeto, luego de la transacción de emisión
                  const metodoPagoDisplay = selectedCard.metodoPago
                    ?? transacciones.find(t => t.tipo === "emision")?.notas?.match(/Pago:\s*(.+)/)?.[1]
                    ?? null

                  const METODO_LABELS: Record<string, string> = {
                    efectivo: "Efectivo",
                    tarjeta: "Tarjeta",
                    cortesia: "Cortesía",
                  }

                  const metodoPagoLabel = metodoPagoDisplay
                    ? (METODO_LABELS[metodoPagoDisplay.toLowerCase()] ?? metodoPagoDisplay)
                    : "—"

                  const esVip = esRegistroVipPass({
                    tipo: selectedCard.tipo,
                    codigo: selectedCard.codigo,
                  })
                  const usosRest = usosRestantesVipPass(
                    selectedCard.saldoInicial,
                    selectedCard.saldoActual,
                    selectedCard.vipUsosTotal,
                  )
                  const usosHechos = usosHechosVipPass(
                    selectedCard.saldoInicial,
                    selectedCard.saldoActual,
                    selectedCard.vipUsosTotal,
                  )

                  const campos = [
                    ...(esVip
                      ? [{ label: "Servicio", value: selectedCard.vipServicio || "—" }]
                      : []),
                    { label: "Cliente",         value: selectedCard.clienteNombre || "Sin asignar" },
                    { label: "Sucursal",         value: selectedCard.sucursalNombre },
                    { label: "Método de Pago",   value: metodoPagoLabel },
                    { label: "Emisor",           value: selectedCard.empleadoEmisorNombre || "—" },
                    { label: "Fecha Emisión",    value: fmtDate(selectedCard.fechaEmision) },
                    { label: "Activación",       value: fmtDate(selectedCard.fechaActivacion) },
                    { label: "Expiración",       value: fmtDate(selectedCard.fechaExpiracion) },
                    ...(esVip && selectedCard.vipUsosTotal
                      ? [{
                          label: "Usos",
                          value: `${usosHechos ?? "—"} hechos · ${usosRest ?? "—"} restantes (de ${selectedCard.vipUsosTotal})`,
                        }]
                      : []),
                  ]

                  return (
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      {campos.map(({ label, value }) => (
                        <div key={label} className="space-y-0.5">
                          <p className="text-xs text-muted-foreground">{label}</p>
                          <p className="font-medium">{value}</p>
                        </div>
                      ))}
                    </div>
                  )
                })()}

                {/* Historial de transacciones */}
                <div>
                  <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                    <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
                    Historial de Movimientos
                  </h4>
                  {transacciones.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-6 border rounded-lg bg-muted/20">
                      Sin movimientos registrados
                    </p>
                  ) : (
                    <div className="border rounded-lg overflow-hidden">
                      <Table className="table-fixed w-full">
                        <colgroup>
                          <col className="w-[88px]" />
                          <col />
                          <col className="w-[80px]" />
                          <col className="w-[104px]" />
                        </colgroup>
                        <TableHeader>
                          <TableRow className="bg-muted/30">
                            <TableHead className="text-xs">Fecha</TableHead>
                            <TableHead className="text-xs">Tipo</TableHead>
                            <TableHead className="text-xs text-right">Monto</TableHead>
                            <TableHead className="text-xs text-right">Saldo resultante</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(() => {
                            // Fechas que tienen un canje — esos vip_pass son duplicados y se ocultan
                            const fechasConCanje = new Set(
                              transacciones
                                .filter(t => t.tipo === 'canje')
                                .map(t => t.fecha?.substring(0, 10))
                            )
                            return transacciones
                              .filter(t => t.tipo !== 'vip_pass' || !fechasConCanje.has(t.fecha?.substring(0, 10)))
                              .map((t) => {
                            const cfg = tipoTransaccionConfig[t.tipo] ?? { label: t.tipo, signo: "·", color: "" }
                            const esIngreso = cfg.signo === "+"
                            const esEgreso  = cfg.signo === "−" || cfg.signo === "-"
                            return (
                              <TableRow key={t.id} className="hover:bg-muted/20">
                                <TableCell className="text-sm py-2.5 align-top">{fmtDate(t.fecha)}</TableCell>
                                <TableCell className="py-2.5 overflow-hidden">
                                  <div className="flex items-start gap-2">
                                    <span className={cn(
                                      "inline-flex h-5 w-5 rounded-full items-center justify-center flex-shrink-0 mt-0.5",
                                      esIngreso ? "bg-emerald-100" : esEgreso ? "bg-red-100" : "bg-gray-100"
                                    )}>
                                      {esIngreso
                                        ? <ArrowUpCircle className="h-3 w-3 text-emerald-600" />
                                        : esEgreso
                                          ? <ArrowDownCircle className="h-3 w-3 text-red-500" />
                                          : <RefreshCw className="h-3 w-3 text-gray-500" />
                                      }
                                    </span>
                                    <div className="min-w-0 overflow-hidden">
                                      <span className="text-sm font-medium">{cfg.label}</span>
                                      {t.notas && <p className="text-xs text-muted-foreground leading-tight break-all">{t.notas}</p>}
                                      {t.empleadoNombre && <p className="text-xs text-muted-foreground leading-tight">Por: {t.empleadoNombre}</p>}
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell className={cn("text-sm font-semibold text-right py-2.5 align-top", cfg.color)}>
                                  {cfg.signo !== "—" ? `${cfg.signo}${fmtMXN(t.monto)}` : "—"}
                                </TableCell>
                                <TableCell className="text-sm font-medium text-right py-2.5 align-top">{fmtMXN(t.saldoNuevo)}</TableCell>
                              </TableRow>
                            )
                          })
                          })()}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="flex-shrink-0 border-t px-6 py-4">
            <Button variant="outline" onClick={() => setIsViewOpen(false)}>Cerrar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RegistrarVipPassDialog
        open={isVipRegisterOpen}
        onOpenChange={(o) => {
          setIsVipRegisterOpen(o)
          if (!o) setVipDialogInitial(null)
        }}
        currentUser={currentUser}
        onRegistered={reload}
        initialFolio={vipDialogInitial?.folio ?? null}
        initialLovable={vipDialogInitial?.lovable ?? null}
      />
    </div>
  )
}

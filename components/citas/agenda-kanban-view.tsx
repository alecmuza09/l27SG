"use client"

import React from "react"

import { useState, useMemo, useEffect, useCallback, useRef } from "react"

function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = React.useState(value)
  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debouncedValue
}
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Clock, UserRound as UserIcon, DollarSign, ChevronLeft, ChevronRight, ChevronDown, CalendarIcon, MapPin, Plus, Palmtree, Loader2, Edit, MoreVertical, UtensilsCrossed, BedDouble, X, ShoppingBag, Timer, UserX, CheckCircle, XCircle, FileText, Stethoscope, LogOut, AlertTriangle, History, Building2, ListPlus } from "lucide-react"
import {
  getCitasByDateAndSucursalFromDB,
  getCitasByEmpleadoAndDateFromDB,
  contarCitasActivasEmpleadoEnFecha,
  type Cita,
} from "@/lib/data/citas"
import { type Empleado } from "@/lib/data/empleados"
import {
  getEmpleadosParaAgendaPorSucursalYDia,
  guardarAsignacionSucursalDia,
  getAsignacionesPorFecha,
  isSlotDisponiblePorAsignacionSucursal,
  esAsignacionParcial,
  type AsignacionSucursalDiaInfo,
} from "@/lib/data/empleado-sucursal-dia"
import {
  citaFueraDeHorario,
  diaSemanaFromFecha,
  eliminarExcepcionHorario,
  getExcepcionesPorFecha,
  getHorariosSemanalesByEmpleadoIds,
  resolverHorarioEfectivo,
  slotEnHorarioEfectivo,
  subscribeExcepcionesHorarioRealtime,
  unsubscribeExcepcionesHorarioRealtime,
  upsertExcepcionHorario,
  type HorarioEfectivo,
  type HorarioExcepcionDia,
  type HorarioSemanalDia,
} from "@/lib/data/empleado-horario-semanal"
import {
  getSucursalesActivasFromDB,
  filterSucursalesActivas,
  type Sucursal,
} from "@/lib/data/sucursales"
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { updateCitaEstado, updateCita } from "@/lib/data/citas"
import { toast } from "sonner"
import { cn, formatHora12 } from "@/lib/utils"
import { NuevaCitaDialog } from "./nueva-cita-dialog"
import { EditarCitaDialog } from "./editar-cita-dialog"
import { AgregarServicioCitaDialog } from "./agregar-servicio-cita-dialog"
import { CajaDialog } from "./caja-dialog"
import { getVacacionesFromDB } from "@/lib/data/vacaciones"
import type { Vacacion } from "@/lib/types/vacaciones"
import {
  getCurrentUser,
  refreshSession,
  isGlobalAdministrator,
  collectEffectiveSucursalIds,
  userHasMultiBranchScope,
  type User,
} from "@/lib/auth"
import { getSucursalesByIdsFromDB } from "@/lib/data/sucursales"
import {
  getAusenciasFromDB,
  createAusencia,
  updateAusencia,
  deleteAusencia,
  aprobarAusencia,
  rechazarAusencia,
  cancelarAusencia,
  TIPO_AUSENCIA_LABELS,
  ESTATUS_AUSENCIA_COLORS,
  ESTATUS_AUSENCIA_LABELS,
  TIPO_AUSENCIA_COLORS,
  type Ausencia,
  type TipoAusencia,
  type EstatusAusencia,
} from "@/lib/data/ausencias"
import { Textarea } from "@/components/ui/textarea"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { getClienteById, type Cliente } from "@/lib/data/clientes"
import {
  getAgendaBloquesFromDB,
  saveAgendaBloquesToDB,
  subscribeAgendaBloquesRealtime,
  unsubscribeAgendaBloquesRealtime,
  normalizeBloqueNota,
  NOTA_BLOQUE_MAX,
  type AgendaBloque,
} from "@/lib/data/agenda-bloques"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  getPagosFromDB,
  distribuirMontoPago,
  cuentaEnTotales,
  excluirVentasSaldoGcOnlineDePagos,
  type Pago,
} from "@/lib/data/pagos"
import { getGastosFromDB, type Gasto } from "@/lib/data/gastos"

const fmtMXN = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n)

const esPagoCortesia = (p: Pick<Pago, "descuentoTipo" | "descuentoCodigo">) =>
  p.descuentoTipo === "cortesia" || p.descuentoCodigo === "CORTESIA"

const esPagoGarantia = (p: Pick<Pago, "descuentoCodigo">) => p.descuentoCodigo === "GARANTIA"

function montoValorPagoDetalle(p: Pago): number {
  return p.subtotal ?? (Number(p.monto) || 0) + (Number(p.descuentoMonto) || 0)
}

function serviciosPagoLineas(p: Pago): string[] {
  const lines: string[] = []
  for (const item of p.servicios ?? []) {
    const t = item?.trim()
    if (!t) continue
    for (const part of t.split(/,\s+/)) {
      const s = part.trim()
      if (s) lines.push(s)
    }
  }
  return lines.length > 0 ? lines : ["—"]
}

interface AgendaKanbanViewProps {
  selectedDate: string
  onDateChange: (date: string) => void
  /** Sucursal seleccionada (desde la página). Si se pasa, la agenda usa esta y notifica cambios para que el diálogo "Nueva Cita" use la misma. */
  selectedSucursal?: string
  onSucursalChange?: (sucursalId: string) => void
  /** Incrementar para forzar recarga de citas (ej. después de crear una) */
  refreshCitasKey?: number
}

// Estados permitidos en la base de datos
const ESTADOS_DB = {
  "pendiente": "pendiente",
  "confirmado": "confirmada",
  "en-espera": "en-progreso", // Mapeado a en-progreso
  "en-atencion": "en-progreso",
  "pendiente-por-pagar": "completada", // Mapeado a completada
  "pagado": "completada",
  "cancelado": "cancelada",
} as const

// Estados para mostrar en la UI
const ESTADOS = [
  { value: "pendiente", label: "Pendiente", color: "bg-yellow-500", dbValue: "pendiente" },
  { value: "confirmado", label: "Confirmado", color: "bg-blue-500", dbValue: "confirmada" },
  { value: "en-espera", label: "En Espera", color: "bg-orange-500", dbValue: "en-progreso" },
  { value: "en-atencion", label: "En Atención", color: "bg-purple-500", dbValue: "en-progreso" },
  { value: "pendiente-por-pagar", label: "Pendiente por Pagar", color: "bg-amber-500", dbValue: "completada" },
  { value: "pagado", label: "Pagado", color: "bg-green-500", dbValue: "completada" },
  { value: "cancelado", label: "Cancelado", color: "bg-red-500", dbValue: "cancelada" },
]

// Estilos de tarjeta por estado
const ESTADO_CARD: Record<string, { bg: string; border: string; bar: string; text: string }> = {
  pendiente:            { bg: "bg-yellow-50 dark:bg-yellow-950/30",  border: "border-yellow-300 dark:border-yellow-700",  bar: "bg-yellow-400",  text: "text-yellow-800 dark:text-yellow-300" },
  confirmado:           { bg: "bg-blue-50 dark:bg-blue-950/30",      border: "border-blue-300 dark:border-blue-700",      bar: "bg-blue-400",    text: "text-blue-800 dark:text-blue-300" },
  "en-espera":          { bg: "bg-orange-50 dark:bg-orange-950/30",  border: "border-orange-300 dark:border-orange-700",  bar: "bg-orange-400",  text: "text-orange-800 dark:text-orange-300" },
  "en-atencion":        { bg: "bg-purple-50 dark:bg-purple-950/30",  border: "border-purple-300 dark:border-purple-700",  bar: "bg-purple-400",  text: "text-purple-800 dark:text-purple-300" },
  "pendiente-por-pagar":{ bg: "bg-amber-50 dark:bg-amber-950/30",    border: "border-amber-300 dark:border-amber-700",    bar: "bg-amber-400",   text: "text-amber-800 dark:text-amber-300" },
  pagado:               { bg: "bg-green-50 dark:bg-green-950/30",    border: "border-green-300 dark:border-green-700",    bar: "bg-green-500",   text: "text-green-800 dark:text-green-300" },
  cancelado:            { bg: "bg-red-50 dark:bg-red-950/30",        border: "border-red-200 dark:border-red-800",        bar: "bg-red-400",     text: "text-red-700 dark:text-red-300" },
}

// Iniciales del nombre (máx. 2 letras)
function getInitials(name: string): string {
  return name.split(" ").slice(0, 2).map((n) => n[0] ?? "").join("").toUpperCase()
}

// Función para mapear estado de UI a estado de BD
function mapearEstadoAUI(estadoDB: string): string {
  const estado = ESTADOS.find(e => e.dbValue === estadoDB)
  return estado?.value || estadoDB
}

// Función para mapear estado de UI a estado de BD
function mapearEstadoABD(estadoUI: string): string {
  return ESTADOS_DB[estadoUI as keyof typeof ESTADOS_DB] || estadoUI
}

// Bloque manual de comida o descanso en la agenda (persistido por sucursal y día en BD)
interface BloqueAgenda {
  id: string
  empleadoId: string
  tipo: 'comida' | 'descanso'
  /** Inicio de franja (comida o descanso por horas). Ausente = descanso de día completo. */
  horaInicio?: string
  /** Fin de franja. */
  horaFin?: string
  /** Nota opcional; bloques antiguos pueden no traerla. */
  nota?: string | null
}

// Altura por slot en px (incluye margen)
const SLOT_H = 34
const AGENDA_INICIO_MIN = 9 * 60
const AGENDA_FIN_MIN = 20 * 60 + 30 // último slot 20:00 cubre hasta 20:30
const COLUMNA_HEADER_GAP_PX = 4 // space-y-1 entre encabezado y timeline

// Convierte hora "HH:MM[:ss]" a minutos desde medianoche
function horaToMins(hora: string): number {
  const [h, m] = hora.substring(0, 5).split(":").map(Number)
  return h * 60 + m
}

// Posición top en px para una hora (referencia: 9:00 = 0px)
function horaToPx(hora: string): number {
  return Math.max(0, (horaToMins(hora) - 9 * 60) / 30 * SLOT_H)
}

// Altura en px para una duración en minutos
function duracionToPx(minutos: number): number {
  return Math.max((minutos / 30) * SLOT_H - 2, 48)
}

/** Suma minutos a una hora HH:MM (clamp hasta 23:59). */
function addMinutesToHora(hora: string, mins: number): string {
  let total = horaToMins(hora.substring(0, 5)) + mins
  total = Math.min(Math.max(total, 0), 23 * 60 + 59)
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

/** Bloque con ventana en la rejilla (comida o descanso por horas). */
function bloqueTieneVentanaHoraria(b: Pick<BloqueAgenda, "horaInicio" | "horaFin">): boolean {
  if (!b.horaInicio || !b.horaFin) return false
  return b.horaFin.substring(0, 5) > b.horaInicio.substring(0, 5)
}

/** Descanso de día completo en agenda_bloques (manual). Prioridad absoluta sobre semanal/excepción. */
function esDescansoDiaCompleto(b: BloqueAgenda): boolean {
  return b.tipo === "descanso" && !bloqueTieneVentanaHoraria(b)
}

/** Citas canceladas no bloquean la rejilla ni el solapamiento en la agenda visual. */
function citaOcupaFranjaEnAgenda(c: Cita): boolean {
  return c.estado !== "cancelada"
}

// Detecta si dos citas se solapan en tiempo
function citasOverlap(a: Cita, b: Cita): boolean {
  const a1 = horaToMins(a.horaInicio)
  const a2 = horaToMins(a.horaFin)
  const b1 = horaToMins(b.horaInicio)
  const b2 = horaToMins(b.horaFin)
  return a1 < b2 && b1 < a2
}

// Asigna columna a cada cita para mostrarlas lado a lado cuando solapan
function getOverlapInfo(citas: Cita[]): Map<string, { col: number; totalCols: number }> {
  const result = new Map<string, { col: number; totalCols: number }>()
  if (citas.length === 0) return result

  const sorted = [...citas].sort((a, b) =>
    horaToMins(a.horaInicio) - horaToMins(b.horaInicio)
  )
  const colMap = new Map<string, number>()

  for (const cita of sorted) {
    const usedCols = new Set<number>()
    for (const [otherId, otherCol] of colMap.entries()) {
      const other = sorted.find((c) => c.id === otherId)
      if (other && citasOverlap(cita, other)) usedCols.add(otherCol)
    }
    let col = 0
    while (usedCols.has(col)) col++
    colMap.set(cita.id, col)
  }

  for (const cita of sorted) {
    const overlapping = sorted.filter((c) => c.id !== cita.id && citasOverlap(cita, c))
    const allCols = [colMap.get(cita.id)!, ...overlapping.map((c) => colMap.get(c.id)!)]
    const totalCols = Math.max(...allCols) + 1
    result.set(cita.id, { col: colMap.get(cita.id)!, totalCols })
  }

  return result
}

// Slots de 30 min: 9:00 → 20:00 (23 slots: 9:00, 9:30 … 20:00)
const TIME_SLOTS = Array.from({ length: 23 }, (_, i) => {
  const hour = Math.floor(i / 2) + 9
  const minutes = i % 2 === 0 ? "00" : "30"
  return `${hour.toString().padStart(2, "0")}:${minutes}`
})
/** Altura del timeline de agenda (todas las columnas comparten este alto al hacer scroll). */
const AGENDA_TIMELINE_H = TIME_SLOTS.length * SLOT_H

const DURACION_BLOQUE_MINUTOS = [15, 30, 45, 60, 90, 120] as const

function AgendaEditarBloqueDialog({
  bloque,
  open,
  onOpenChange,
  empleados,
  onSave,
  onDelete,
}: {
  bloque: BloqueAgenda | null
  open: boolean
  onOpenChange: (open: boolean) => void
  empleados: Empleado[]
  onSave: (b: BloqueAgenda) => void
  onDelete: (id: string) => void
}) {
  const [empleadoId, setEmpleadoId] = useState("")
  const [tipo, setTipo] = useState<"comida" | "descanso">("comida")
  const [descansoModo, setDescansoModo] = useState<"dia" | "franja">("dia")
  const [horaInicio, setHoraInicio] = useState("13:00")
  const [horaFin, setHoraFin] = useState("14:00")
  const [duracionMin, setDuracionMin] = useState(60)
  const [nota, setNota] = useState("")

  useEffect(() => {
    if (!bloque || !open) return
    const whole = esDescansoDiaCompleto(bloque)
    setEmpleadoId(bloque.empleadoId)
    setTipo(bloque.tipo)
    setDescansoModo(whole ? "dia" : bloque.tipo === "descanso" ? "franja" : "dia")
    const hi = bloque.horaInicio?.substring(0, 5) ?? "13:00"
    const hf = bloque.horaFin?.substring(0, 5) ?? "14:00"
    setHoraInicio(hi)
    setHoraFin(hf)
    setNota(bloque.nota?.trim() ?? "")
    if (bloque.horaInicio && bloque.horaFin && bloqueTieneVentanaHoraria(bloque)) {
      const d = horaToMins(bloque.horaFin) - horaToMins(bloque.horaInicio)
      if (d > 0) setDuracionMin(d)
    } else {
      setDuracionMin(60)
    }
  }, [bloque, open])

  const guardar = () => {
    if (!bloque) return
    if (!empleadoId) {
      toast.error("Selecciona una empleada")
      return
    }
    let hi: string | undefined
    let hf: string | undefined
    if (tipo === "comida") {
      if (!horaInicio || !horaFin || horaFin <= horaInicio) {
        toast.error("Horario de comida inválido")
        return
      }
      hi = horaInicio
      hf = horaFin
    } else if (descansoModo === "franja") {
      hi = horaInicio
      hf = addMinutesToHora(horaInicio, duracionMin)
      if (hf <= hi) {
        toast.error("Duración inválida")
        return
      }
    }
    onSave({
      ...bloque,
      empleadoId,
      tipo,
      horaInicio: hi,
      horaFin: hf,
      nota: normalizeBloqueNota(nota),
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Editar comida / descanso</DialogTitle>
          <DialogDescription>
            Cambia tipo, horario o empleada. Los cambios se guardan para todos los usuarios.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>Empleada</Label>
            <Select value={empleadoId} onValueChange={setEmpleadoId}>
              <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
              <SelectContent>
                {empleados.map((emp) => (
                  <SelectItem key={emp.id} value={emp.id}>
                    {emp.nombre} {emp.apellido}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Tipo</Label>
            <Select
              value={tipo === "comida" ? "comida" : descansoModo === "dia" ? "descanso_dia" : "descanso_franja"}
              onValueChange={(v) => {
                if (v === "comida") {
                  setTipo("comida")
                  setDescansoModo("dia")
                } else if (v === "descanso_dia") {
                  setTipo("descanso")
                  setDescansoModo("dia")
                } else {
                  setTipo("descanso")
                  setDescansoModo("franja")
                }
              }}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="comida">Comida (inicio–fin)</SelectItem>
                <SelectItem value="descanso_dia">Descanso — todo el día</SelectItem>
                <SelectItem value="descanso_franja">Descanso — franja horaria</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {tipo === "comida" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Inicio</Label>
                <Input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Fin</Label>
                <Input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} />
              </div>
            </div>
          )}
          {tipo === "descanso" && descansoModo === "franja" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Hora de inicio</Label>
                <Input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Duración</Label>
                <Select value={String(duracionMin)} onValueChange={(v) => setDuracionMin(Number(v))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DURACION_BLOQUE_MINUTOS.map((m) => (
                      <SelectItem key={m} value={String(m)}>{m} min</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="editar-bloque-nota">Nota <span className="text-muted-foreground font-normal">(opcional)</span></Label>
              <span className="text-[11px] tabular-nums text-muted-foreground">{nota.length}/{NOTA_BLOQUE_MAX}</span>
            </div>
            <Textarea
              id="editar-bloque-nota"
              rows={2}
              maxLength={NOTA_BLOQUE_MAX}
              value={nota}
              onChange={(e) => setNota(e.target.value.slice(0, NOTA_BLOQUE_MAX))}
              placeholder="Ej. cita médica, regresa a las 3:30"
              className="min-h-[52px] resize-none text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-2 justify-between pt-2 border-t">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => bloque && onDelete(bloque.id)}
            >
              Eliminar
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button type="button" onClick={guardar}>
                Guardar
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function AgendaEditarNotaBloqueDialog({
  bloque,
  open,
  onOpenChange,
  onSave,
}: {
  bloque: BloqueAgenda | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSave: (b: BloqueAgenda) => void
}) {
  const [nota, setNota] = useState("")

  useEffect(() => {
    if (!bloque || !open) return
    setNota(bloque.nota?.trim() ?? "")
  }, [bloque, open])

  const guardar = () => {
    if (!bloque) return
    onSave({
      ...bloque,
      nota: normalizeBloqueNota(nota),
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Editar nota</DialogTitle>
          <DialogDescription>
            Agrega o cambia la nota de este bloque. Vacía = sin nota.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="solo-editar-nota">Nota</Label>
            <span className="text-[11px] tabular-nums text-muted-foreground">{nota.length}/{NOTA_BLOQUE_MAX}</span>
          </div>
          <Textarea
            id="solo-editar-nota"
            rows={2}
            maxLength={NOTA_BLOQUE_MAX}
            value={nota}
            onChange={(e) => setNota(e.target.value.slice(0, NOTA_BLOQUE_MAX))}
            placeholder="Ej. cita médica, regresa a las 3:30"
            className="min-h-[52px] resize-none text-sm"
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={guardar}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function AgendaKanbanView({ selectedDate, onDateChange, selectedSucursal: selectedSucursalProp, onSucursalChange, refreshCitasKey }: AgendaKanbanViewProps) {
  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [sucursales, setSucursales] = useState<Sucursal[]>([])
  const [selectedSucursalState, setSelectedSucursalState] = useState<string>("")
  const isControlledSucursal = selectedSucursalProp !== undefined && onSucursalChange !== undefined
  const selectedSucursal = isControlledSucursal ? selectedSucursalProp : selectedSucursalState
  const setSelectedSucursal = isControlledSucursal ? onSucursalChange : setSelectedSucursalState
  const debouncedDate = useDebounce(selectedDate, 300)
  const debouncedSucursal = useDebounce(selectedSucursal ?? "", 300)
  const [draggedCita, setDraggedCita] = useState<Cita | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selectedSlot, setSelectedSlot] = useState<{ time: string; empleadoId: string } | null>(null)
  const [vacaciones, setVacaciones] = useState<Vacacion[]>([])
  const [empleadosSucursal, setEmpleadosSucursal] = useState<Empleado[]>([])
  const [citas, setCitas] = useState<Cita[]>([])
  const [pagosDelDia, setPagosDelDia] = useState<Pago[]>([])
  const [gastosDelDia, setGastosDelDia] = useState<Gasto[]>([])
  const [isLoadingCitas, setIsLoadingCitas] = useState(false)
  const [editingCita, setEditingCita] = useState<Cita | null>(null)
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false)
  const [isAgregarServicioOpen, setIsAgregarServicioOpen] = useState(false)
  const [citaParaAgregarServicio, setCitaParaAgregarServicio] = useState<Cita | null>(null)
  const [cajaCita, setCajaCita] = useState<Cita | null>(null)
  const [isCajaOpen, setIsCajaOpen] = useState(false)
  // Bloques manuales (comida / descanso) — por sucursal + fecha en Supabase (visible para admin)
  const [bloquesAgenda, setBloquesAgenda] = useState<BloqueAgenda[]>([])
  const [isBloquesOpen, setIsBloquesOpen] = useState(false)
  // Ausencias del día
  const [isAusenciasOpen, setIsAusenciasOpen] = useState(false)
  const [ausencias, setAusencias] = useState<Ausencia[]>([])
  const [isLoadingAusencias, setIsLoadingAusencias] = useState(false)
  const [ausenciaForm, setAusenciaForm] = useState({
    empleadoId: '', tipo: 'falta' as TipoAusencia, motivo: '', duracionHoras: '',
    diaCompleto: true, horaInicio: '10:00', horaFin: '12:00',
  })
  const [isSavingAusencia, setIsSavingAusencia] = useState(false)
  const [motivoRechazoAusencia, setMotivoRechazoAusencia] = useState('')
  const [rechazandoAusenciaId, setRechazandoAusenciaId] = useState<string | null>(null)
  const [ausenciaEditando, setAusenciaEditando] = useState<Ausencia | null>(null)
  const [formEditAusencia, setFormEditAusencia] = useState({
    empleadoId: "",
    tipo: "falta" as TipoAusencia,
    motivo: "",
    fechaInicio: "",
    fechaFin: "",
    diaCompleto: true,
    horaInicio: "10:00",
    horaFin: "12:00",
    estatus: "pendiente" as EstatusAusencia,
    motivoRechazo: "",
  })
  const [isSavingAusenciaEdit, setIsSavingAusenciaEdit] = useState(false)

  // Detalle de cita (click en tarjeta)
  const [detalleCita, setDetalleCita] = useState<Cita | null>(null)
  const [detalleCliente, setDetalleCliente] = useState<Cliente | null>(null)
  const [loadingDetalleCliente, setLoadingDetalleCliente] = useState(false)

  // Edición de duración inline
  const [editingDuracionCita, setEditingDuracionCita] = useState<Cita | null>(null)
  const [isDuracionDialogOpen, setIsDuracionDialogOpen] = useState(false)
  const [nuevaDuracion, setNuevaDuracion] = useState<number>(60)
  const [isSavingDuracion, setIsSavingDuracion] = useState(false)
  const [nuevoBloque, setNuevoBloque] = useState<{
    empleadoId: string
    tipo: 'comida' | 'descanso'
    descansoModo: 'dia' | 'franja'
    horaInicio: string
    horaFin: string
    duracionFranjaMin: number
    nota: string
  }>({
    empleadoId: '',
    tipo: 'comida',
    descansoModo: 'dia',
    horaInicio: '13:00',
    horaFin: '14:00',
    duracionFranjaMin: 60,
    nota: '',
  })
  /** Overrides empleado_id → { sucursal_id, horario } para selectedDate (solo lectura UI). */
  const [asignacionesPorEmpleado, setAsignacionesPorEmpleado] = useState<Record<string, AsignacionSucursalDiaInfo>>({})
  /** empleado_id → Map dia_semana → fila semanal */
  const [horariosSemanalesPorEmpleado, setHorariosSemanalesPorEmpleado] = useState<
    Map<string, Map<number, HorarioSemanalDia>>
  >(() => new Map())
  /** Excepciones por fecha (empleado_id → excepción). */
  const [excepcionesPorEmpleado, setExcepcionesPorEmpleado] = useState<
    Record<string, HorarioExcepcionDia>
  >({})
  /** Fecha/sucursal a la que pertenecen los datos ya pintados (solo se actualiza en el commit atómico). */
  const [agendaDatosKey, setAgendaDatosKey] = useState<{ fecha: string; sucursalId: string } | null>(null)
  const [siTrabajaHoyEmpleado, setSiTrabajaHoyEmpleado] = useState<Empleado | null>(null)
  /** true cuando el diálogo de horas se abrió desde "Cambiar horario de hoy…" (empleada que trabaja). */
  const [siTrabajaHoyEsCambioHorario, setSiTrabajaHoyEsCambioHorario] = useState(false)
  /** Bloque manual de descanso día completo a borrar al confirmar horas (caso semanal=descanso). */
  const [siTrabajaHoyBloqueAEliminarId, setSiTrabajaHoyBloqueAEliminarId] = useState<string | null>(null)
  /** Confirmación previa al quitar un bloque manual vía "Sí trabaja hoy". */
  const [siTrabajaHoyConfirm, setSiTrabajaHoyConfirm] = useState<{
    empleado: Empleado
    bloque: BloqueAgenda
  } | null>(null)
  const [siTrabajaHoraInicio, setSiTrabajaHoraInicio] = useState("09:00")
  const [siTrabajaHoraFin, setSiTrabajaHoraFin] = useState("18:00")
  const [guardandoSiTrabaja, setGuardandoSiTrabaja] = useState(false)
  const [notaExcepcionEmpleado, setNotaExcepcionEmpleado] = useState<Empleado | null>(null)
  const [notaExcepcionTexto, setNotaExcepcionTexto] = useState("")
  const [guardandoNotaExcepcion, setGuardandoNotaExcepcion] = useState(false)
  const [fueraHorarioPending, setFueraHorarioPending] = useState<{
    time: string
    empleadoId: string
    nombre: string
    horaInicio: string
    horaFin: string
    esDescanso: boolean
  } | null>(null)
  const [empleadosAgendaTick, setEmpleadosAgendaTick] = useState(0)
  /** "Cambiar día de descanso…" desde el menú del nombre. */
  const [cambiarDescansoEmpleado, setCambiarDescansoEmpleado] = useState<{
    empleado: Empleado
    /** Hoy es su descanso (semanal/excepción): se pedirá horario para hoy. */
    hoyEsDescanso: boolean
  } | null>(null)
  const [cambiarDescansoFecha, setCambiarDescansoFecha] = useState("")
  const [cambiarDescansoHoraInicio, setCambiarDescansoHoraInicio] = useState("09:00")
  const [cambiarDescansoHoraFin, setCambiarDescansoHoraFin] = useState("18:00")
  const [cambiarDescansoCitas, setCambiarDescansoCitas] = useState<{
    fecha: string
    count: number | null
    loading: boolean
  } | null>(null)
  const [guardandoCambioDescanso, setGuardandoCambioDescanso] = useState(false)
  const [cambiarSucursalEmpleado, setCambiarSucursalEmpleado] = useState<Empleado | null>(null)
  const [cambiarSucursalDestinoId, setCambiarSucursalDestinoId] = useState("")
  const [guardandoCambioSucursal, setGuardandoCambioSucursal] = useState(false)

  const [bloqueEditando, setBloqueEditando] = useState<BloqueAgenda | null>(null)
  const [bloqueNotaEditando, setBloqueNotaEditando] = useState<BloqueAgenda | null>(null)

  const isAdmin = isGlobalAdministrator(currentUser)
  const multiBranch = userHasMultiBranchScope(currentUser)
  const userSucursalIds = collectEffectiveSucursalIds(currentUser)
  const canPickSucursal = isAdmin || multiBranch

  useEffect(() => {
    void refreshSession().then((user) => setCurrentUser(user ?? getCurrentUser()))
  }, [])

  useEffect(() => {
    async function loadVacaciones() {
      try {
        const data = await getVacacionesFromDB()
        setVacaciones(data)
      } catch {
        // silencioso — vacaciones no críticas para cargar la vista
      }
    }
    loadVacaciones()
  }, [debouncedDate])

  useEffect(() => {
    async function loadSucursales() {
      const primaryId = currentUser?.sucursalId

      if (isAdmin) {
        const sucursalesData = filterSucursalesActivas(await getSucursalesActivasFromDB())
        setSucursales(sucursalesData)
        if (sucursalesData.length > 0) {
          const currentStillActive = selectedSucursal && sucursalesData.some((s) => s.id === selectedSucursal)
          const defaultId =
            (currentStillActive ? selectedSucursal : undefined) ??
            sucursalesData.find((s) => s.id === primaryId)?.id ??
            sucursalesData[0].id
          if (isControlledSucursal && onSucursalChange && defaultId !== selectedSucursal) {
            onSucursalChange(defaultId)
          } else if (!isControlledSucursal && defaultId !== selectedSucursalState) {
            setSelectedSucursalState(defaultId)
          }
        }
      } else if ((multiBranch || userSucursalIds.length > 0) && userSucursalIds.length > 0) {
        const sucursalesData = filterSucursalesActivas(await getSucursalesByIdsFromDB(userSucursalIds))
        if (sucursalesData.length > 0) {
          setSucursales(sucursalesData)
          const currentStillActive = selectedSucursal && sucursalesData.some((s) => s.id === selectedSucursal)
          const defaultId =
            (currentStillActive ? selectedSucursal : undefined) ??
            sucursalesData.find((s) => s.id === primaryId)?.id ??
            sucursalesData[0].id
          if (onSucursalChange && defaultId !== selectedSucursal) onSucursalChange(defaultId)
          else if (!onSucursalChange && defaultId !== selectedSucursalState) setSelectedSucursalState(defaultId)
        }
      }
    }
    if (currentUser) {
      loadSucursales()
    }
  }, [currentUser, isAdmin, multiBranch, userSucursalIds.join(',')])

  const usarHorarioSemanalVista = useMemo(
    () => sucursales.find((s) => s.id === selectedSucursal)?.usarHorarioSemanal === true,
    [sucursales, selectedSucursal],
  )

  // Fecha de los datos pintados (no selectedDate/debouncedDate en tránsito).
  const fechaDatosAgenda = agendaDatosKey?.fecha || debouncedDate

  const getHorarioEfectivoEmpleado = useCallback(
    (empleado: Empleado): HorarioEfectivo => {
      const dia = diaSemanaFromFecha(fechaDatosAgenda)
      const fila = horariosSemanalesPorEmpleado.get(empleado.id)?.get(dia)
      return resolverHorarioEfectivo({
        usarHorarioSemanal: usarHorarioSemanalVista,
        horarioBase: { horaInicio: empleado.horarioInicio, horaFin: empleado.horarioFin },
        filaSemanal: fila,
        excepcion: excepcionesPorEmpleado[empleado.id] ?? null,
        asignacionDia: asignacionesPorEmpleado[empleado.id] ?? null,
      })
    },
    [
      fechaDatosAgenda,
      horariosSemanalesPorEmpleado,
      usarHorarioSemanalVista,
      excepcionesPorEmpleado,
      asignacionesPorEmpleado,
    ],
  )

  useEffect(() => {
    if (!cambiarSucursalEmpleado || !selectedSucursal) return
    setCambiarSucursalDestinoId(selectedSucursal)
  }, [cambiarSucursalEmpleado, selectedSucursal])

  // Carga atómica del día: empleadas + horarios + citas + bloques + ausencias/pagos.
  // Evita parpadeos por commits parciales y por re-disparos al llegar empleadosSucursal.
  useEffect(() => {
    let cancelled = false
    async function loadAgendaDia() {
      if (!debouncedSucursal || !debouncedDate) {
        if (!cancelled) {
          setEmpleadosSucursal([])
          setAsignacionesPorEmpleado({})
          setHorariosSemanalesPorEmpleado(new Map())
          setExcepcionesPorEmpleado({})
          setCitas([])
          setAusencias([])
          setPagosDelDia([])
          setGastosDelDia([])
          setBloquesAgenda([])
          setAgendaDatosKey(null)
        }
        return
      }

      // Solo spinner en la primera carga; al cambiar de día se mantiene la vista anterior
      // hasta el commit único (evita grid → spinner → grid).
      const primeraCarga = empleadosSucursal.length === 0 && citas.length === 0
      if (primeraCarga) setIsLoadingCitas(true)

      try {
        const [emps, ovMap, citasData, ausenciasData, pagosData, gastosData, bloquesList, excepcionesMap] =
          await Promise.all([
            getEmpleadosParaAgendaPorSucursalYDia(debouncedSucursal, debouncedDate),
            getAsignacionesPorFecha(debouncedDate),
            getCitasByDateAndSucursalFromDB(debouncedDate, debouncedSucursal),
            getAusenciasFromDB({ fechaDesde: debouncedDate, fechaHasta: debouncedDate }),
            getPagosFromDB(debouncedSucursal, debouncedDate),
            getGastosFromDB(debouncedDate, debouncedSucursal),
            getAgendaBloquesFromDB(debouncedSucursal, debouncedDate),
            getExcepcionesPorFecha(debouncedDate),
          ])
        if (cancelled) return

        let bloquesFinal = bloquesList as BloqueAgenda[]
        if (bloquesFinal.length === 0 && typeof window !== "undefined") {
          try {
            const stored = window.localStorage.getItem(`bloques_agenda_${debouncedDate}`)
            if (stored) {
              const parsed = JSON.parse(stored) as BloqueAgenda[]
              if (Array.isArray(parsed) && parsed.length > 0) {
                bloquesFinal = parsed
                const mig = await saveAgendaBloquesToDB(
                  debouncedSucursal,
                  debouncedDate,
                  parsed as AgendaBloque[],
                )
                if (!mig.ok) console.warn("Migración agenda_bloques localStorage→BD:", mig.error)
              }
            }
          } catch {
            /* migración desde localStorage ignorada si está corrupta */
          }
        }
        if (cancelled) return

        const horarios = await getHorariosSemanalesByEmpleadoIds(emps.map((e) => e.id))
        if (cancelled) return
        const pagosSinGcOnline = await excluirVentasSaldoGcOnlineDePagos(pagosData)
        if (cancelled) return

        const ausenciasEnriquecidas = ausenciasData.map((a) => {
          const emp = emps.find((e) => e.id === a.empleadoId)
          return {
            ...a,
            empleadoNombre: emp ? `${emp.nombre} ${emp.apellido}` : (a.empleadoNombre ?? ""),
          }
        })

        setEmpleadosSucursal(emps)
        setAsignacionesPorEmpleado(Object.fromEntries(ovMap))
        setHorariosSemanalesPorEmpleado(horarios)
        setExcepcionesPorEmpleado(Object.fromEntries(excepcionesMap))
        setCitas(citasData)
        setAusencias(ausenciasEnriquecidas)
        setPagosDelDia(pagosSinGcOnline)
        setGastosDelDia(gastosData)
        setBloquesAgenda(bloquesFinal)
        setAgendaDatosKey({ fecha: debouncedDate, sucursalId: debouncedSucursal })
      } catch (error) {
        if (cancelled) return
        console.error("Error cargando agenda del día:", error)
        toast.error("Error al cargar las citas")
        setEmpleadosSucursal([])
        setAsignacionesPorEmpleado({})
        setHorariosSemanalesPorEmpleado(new Map())
        setExcepcionesPorEmpleado({})
        setCitas([])
        setAusencias([])
        setPagosDelDia([])
        setGastosDelDia([])
        setBloquesAgenda([])
        setAgendaDatosKey(null)
      } finally {
        if (!cancelled) setIsLoadingCitas(false)
      }
    }
    void loadAgendaDia()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- no re-disparar por empleados/citas actuales
  }, [debouncedSucursal, debouncedDate, empleadosAgendaTick, refreshCitasKey])

  useEffect(() => {
    if (!ausenciaEditando) return
    const a = ausenciaEditando
    const partial = !!(a.horaInicio && a.horaFin)
    setFormEditAusencia({
      empleadoId: a.empleadoId,
      tipo: a.tipo,
      motivo: a.motivo ?? "",
      fechaInicio: a.fechaInicio,
      fechaFin: a.fechaFin,
      diaCompleto: !partial,
      horaInicio: (a.horaInicio ?? "10:00").substring(0, 5),
      horaFin: (a.horaFin ?? "12:00").substring(0, 5),
      estatus: a.estatus,
      motivoRechazo: a.motivoRechazo ?? "",
    })
  }, [ausenciaEditando])

  // Cargar datos del cliente cuando se abre el sheet de detalle
  useEffect(() => {
    if (!detalleCita) {
      setDetalleCliente(null)
      return
    }
    setLoadingDetalleCliente(true)
    getClienteById(detalleCita.clienteId)
      .then(c => setDetalleCliente(c))
      .catch(() => setDetalleCliente(null))
      .finally(() => setLoadingDetalleCliente(false))
  }, [detalleCita?.clienteId])

  // Devuelve ausencias aprobadas/pendientes del día para un empleado
  const getAusenciasEmpleadoHoy = (empleadoId: string): Ausencia[] =>
    ausencias.filter(a =>
      a.empleadoId === empleadoId &&
      (a.estatus === 'aprobada' || a.estatus === 'pendiente')
    )

  // Devuelve la ausencia parcial si el slot (HH:MM) cae dentro de su rango
  const isSlotBloqueadoPorAusencia = (slot: string, ausenciasEmp: Ausencia[]): Ausencia | null => {
    for (const a of ausenciasEmp) {
      // Si tiene hora_inicio y hora_fin explícitas, usarlas directamente
      if (a.horaInicio && a.horaFin) {
        const minSlot   = horaToMins(slot)
        const minInicio = horaToMins(a.horaInicio)
        const minFin    = horaToMins(a.horaFin)
        if (minSlot >= minInicio && minSlot < minFin) return a
      }
      // Sin hora_inicio/hora_fin → día completo, se maneja a nivel de columna
    }
    return null
  }

  const isEmpleadoDeVacaciones = (empleadoId: string, fecha: string): Vacacion | null => {
    const fechaDate = new Date(fecha)
    return (
      vacaciones.find((vac) => {
        if (vac.empleadoId !== empleadoId) return false
        if (vac.estado !== "aprobada") return false
        const inicio = new Date(vac.fechaInicio)
        const fin = new Date(vac.fechaFin)
        return fechaDate >= inicio && fechaDate <= fin
      }) || null
    )
  }

  const empleadosDeVacacionesHoy = useMemo(() => {
    return empleadosSucursal.filter((emp) => isEmpleadoDeVacaciones(emp.id, fechaDatosAgenda))
  }, [empleadosSucursal, fechaDatosAgenda, vacaciones])

  /**
   * Tarjeta automática de descanso semanal.
   * Solo si NO hay bloque manual de descanso día completo en agenda_bloques
   * (ese bloque tiene prioridad absoluta y no se toca ni se sustituye).
   * Tampoco si hay vacaciones, ausencia día completo, asignación o citas.
   */
  const esDescansoSemanalAutomatico = useCallback(
    (empleado: Empleado): boolean => {
      if (!usarHorarioSemanalVista) return false
      // Bloque manual en agenda_bloques gana siempre: no dibujar automático encima.
      if (bloquesAgenda.some((b) => b.empleadoId === empleado.id && esDescansoDiaCompleto(b))) {
        return false
      }
      if (isEmpleadoDeVacaciones(empleado.id, fechaDatosAgenda)) return false
      const ausenciasEmp = ausencias.filter(
        (a) =>
          a.empleadoId === empleado.id &&
          (a.estatus === "aprobada" || a.estatus === "pendiente"),
      )
      if (ausenciasEmp.some((a) => !a.horaInicio && !a.horaFin)) return false
      if (asignacionesPorEmpleado[empleado.id]) return false
      const fechaCitas = agendaDatosKey?.fecha
      const sucCitas = agendaDatosKey?.sucursalId
      const tieneCitas =
        !!fechaCitas &&
        !!sucCitas &&
        citas.some(
          (c) =>
            c.empleadoId === empleado.id &&
            c.fecha === fechaCitas &&
            c.sucursalId === sucCitas &&
            c.estado !== "cancelada",
        )
      if (tieneCitas) return false
      const horario = getHorarioEfectivoEmpleado(empleado)
      return !horario.trabaja
    },
    [
      usarHorarioSemanalVista,
      bloquesAgenda,
      fechaDatosAgenda,
      ausencias,
      asignacionesPorEmpleado,
      agendaDatosKey,
      citas,
      getHorarioEfectivoEmpleado,
      vacaciones,
    ],
  )

  /** Descanso del día: bloque manual primero; automático solo si no hay bloque. */
  const empleadosEnDescansoHoy = useMemo(() => {
    return empleadosSucursal.filter((emp) => {
      if (isEmpleadoDeVacaciones(emp.id, fechaDatosAgenda)) return false
      const bloqueDescanso = bloquesAgenda.some(
        (b) => b.empleadoId === emp.id && esDescansoDiaCompleto(b),
      )
      if (bloqueDescanso) return true
      return esDescansoSemanalAutomatico(emp)
    })
  }, [
    empleadosSucursal,
    fechaDatosAgenda,
    vacaciones,
    bloquesAgenda,
    esDescansoSemanalAutomatico,
  ])

  const empleadosDisponibles = useMemo(() => {
    const idsDescanso = new Set(empleadosEnDescansoHoy.map((e) => e.id))
    return empleadosSucursal.filter(
      (emp) =>
        !isEmpleadoDeVacaciones(emp.id, fechaDatosAgenda) && !idsDescanso.has(emp.id),
    )
  }, [empleadosSucursal, fechaDatosAgenda, vacaciones, empleadosEnDescansoHoy])

  // Solo realtime: la carga inicial de bloques va en loadAgendaDia (commit atómico).
  useEffect(() => {
    if (!debouncedSucursal || !debouncedDate) return

    const refreshDesdeServidor = async () => {
      const list = await getAgendaBloquesFromDB(debouncedSucursal, debouncedDate)
      setBloquesAgenda(list as BloqueAgenda[])
    }

    const channel = subscribeAgendaBloquesRealtime(debouncedSucursal, () => {
      void refreshDesdeServidor()
    })

    return () => {
      void unsubscribeAgendaBloquesRealtime(channel)
    }
  }, [debouncedSucursal, debouncedDate])

  // Realtime excepciones por fecha (válidas en cualquier sucursal ese día).
  useEffect(() => {
    if (!debouncedDate || !usarHorarioSemanalVista) return
    const channel = subscribeExcepcionesHorarioRealtime(debouncedDate, () => {
      setEmpleadosAgendaTick((t) => t + 1)
    })
    return () => {
      void unsubscribeExcepcionesHorarioRealtime(channel)
    }
  }, [debouncedDate, usarHorarioSemanalVista])

  // Filtra por la fecha/sucursal del último commit — no por debouncedDate en tránsito
  // (si no, al avanzar el debounce las citas quedan en 0 hasta que llega el fetch).
  const citasFiltradas = useMemo(() => {
    if (!agendaDatosKey) return []
    return citas.filter(
      (c) => c.fecha === agendaDatosKey.fecha && c.sucursalId === agendaDatosKey.sucursalId,
    )
  }, [citas, agendaDatosKey])

  const citasCanceladasDia = useMemo(
    () =>
      citasFiltradas
        .filter((c) => c.estado === "cancelada")
        .sort((a, b) => horaToMins(a.horaInicio) - horaToMins(b.horaInicio)),
    [citasFiltradas],
  )

  const [citasCanceladasOpen, setCitasCanceladasOpen] = useState(false)
  const [cortesiasDetalleOpen, setCortesiasDetalleOpen] = useState(false)
  const [garantiasDetalleOpen, setGarantiasDetalleOpen] = useState(false)

  const pagosCortesiasDelDia = useMemo(
    () =>
      pagosDelDia
        .filter(esPagoCortesia)
        .slice()
        .sort((a, b) => (a.hora || "").localeCompare(b.hora || "")),
    [pagosDelDia],
  )

  const totalMontoCortesiasDelDia = useMemo(
    () => pagosCortesiasDelDia.reduce((s, p) => s + montoValorPagoDetalle(p), 0),
    [pagosCortesiasDelDia],
  )

  const pagosGarantiasDelDia = useMemo(
    () =>
      pagosDelDia
        .filter(esPagoGarantia)
        .slice()
        .sort((a, b) => (a.hora || "").localeCompare(b.hora || "")),
    [pagosDelDia],
  )

  const totalMontoGarantiasDelDia = useMemo(
    () => pagosGarantiasDelDia.reduce((s, p) => s + montoValorPagoDetalle(p), 0),
    [pagosGarantiasDelDia],
  )

  useEffect(() => {
    setCitasCanceladasOpen(false)
  }, [selectedDate, selectedSucursal])

  /** Totales del día — misma lógica que Pagos/Caja (Total = servicios netos − gastos). */
  const statsDia = useMemo(() => {
    const porCobrar = citasFiltradas
      .filter((c) => !c.pagado && c.estado !== "cancelada" && c.estado !== "no-asistio")
      .reduce((s, c) => s + c.precio, 0)

    const citasCompletadas = citasFiltradas.filter((c) => c.estado === "completada").length
    const canceladas = citasFiltradas.filter((c) => c.estado === "cancelada").length

    let totalEfectivo = 0
    let totalTarjeta = 0
    let totalTransf = 0
    let totalOtro = 0
    for (const p of pagosDelDia) {
      if (p.estado !== "completado" || !cuentaEnTotales(p)) continue
      const d = distribuirMontoPago(p)
      totalEfectivo += d.efectivo
      totalTarjeta += d.tarjeta
      totalTransf += d.transferencia
      if (d.otro > 0.009) {
        if (p.descuentoTipo === "cortesia") {
          // no sumar — ya va a Descuentos
        } else if (p.giftCardCodigo) {
          // informativo — no entra al total
        } else {
          totalOtro += d.otro
        }
      }
    }
    const totalPropinas = pagosDelDia
      .filter((p) => p.estado === "completado" && cuentaEnTotales(p))
      .reduce((s, p) => s + (p.propina ?? 0), 0)
    const totalGastos = gastosDelDia.reduce((s, g) => s + g.monto, 0)
    const ingresosDelDia =
      totalEfectivo + totalTarjeta + totalTransf + totalOtro - totalPropinas - totalGastos

    const cortesias = pagosDelDia.filter(esPagoCortesia).length
    const garantias = pagosDelDia.filter(esPagoGarantia).length

    return {
      porCobrar,
      ingresosDelDia,
      citasCompletadas,
      canceladas,
      cortesias,
      garantias,
      granTotal: ingresosDelDia,
    }
  }, [citasFiltradas, pagosDelDia, gastosDelDia])

  const navigateDate = (direction: "prev" | "next" | "today") => {
    if (direction === "today") {
      const now = new Date()
      const year = now.getFullYear()
      const month = String(now.getMonth() + 1).padStart(2, '0')
      const day = String(now.getDate()).padStart(2, '0')
      onDateChange(`${year}-${month}-${day}`)
    } else {
      // Parsear la fecha correctamente para evitar problemas de zona horaria
      const [year, month, day] = selectedDate.split('-').map(Number)
      const date = new Date(year, month - 1, day)
      date.setDate(date.getDate() + (direction === "next" ? 1 : -1))
      const newYear = date.getFullYear()
      const newMonth = String(date.getMonth() + 1).padStart(2, '0')
      const newDay = String(date.getDate()).padStart(2, '0')
      onDateChange(`${newYear}-${newMonth}-${newDay}`)
    }
  }

  // Estado para la hora actual
  const [currentTime, setCurrentTime] = useState<string>("")
  const [isToday, setIsToday] = useState(false)
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false)

  useEffect(() => {
    const updateCurrentTime = () => {
      const now = new Date()
      const hours = String(now.getHours()).padStart(2, '0')
      const minutes = String(now.getMinutes()).padStart(2, '0')
      setCurrentTime(`${hours}:${minutes}`)
      
      // Verificar si la fecha seleccionada es hoy
      const today = new Date()
      const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
      setIsToday(selectedDate === todayStr)
    }

    updateCurrentTime()
    const interval = setInterval(updateCurrentTime, 60000) // Actualizar cada minuto

    return () => clearInterval(interval)
  }, [selectedDate])

  const agendaHeaderRef = useRef<HTMLDivElement>(null)
  const [agendaHeaderH, setAgendaHeaderH] = useState(40)

  const empleadosAgenda = useMemo(
    () => [...empleadosDisponibles, ...empleadosEnDescansoHoy, ...empleadosDeVacacionesHoy],
    [empleadosDisponibles, empleadosEnDescansoHoy, empleadosDeVacacionesHoy],
  )

  const nowLineOffsetPx = useMemo(() => {
    if (!isToday || !currentTime) return null
    const mins = horaToMins(currentTime)
    if (mins < AGENDA_INICIO_MIN || mins >= AGENDA_FIN_MIN) return null
    return horaToPx(currentTime)
  }, [isToday, currentTime])

  useEffect(() => {
    const el = agendaHeaderRef.current
    if (!el) return
    const update = () => setAgendaHeaderH(el.offsetHeight)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [empleadosAgenda, isLoadingCitas])

  const formatDate = (dateStr: string) => {
    // Parsear la fecha correctamente para evitar problemas de zona horaria
    // La fecha viene en formato YYYY-MM-DD, agregamos hora local para evitar conversión UTC
    const [year, month, day] = dateStr.split('-').map(Number)
    const date = new Date(year, month - 1, day)
    return new Intl.DateTimeFormat("es-MX", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(date)
  }

  const handleDragStart = useCallback((cita: Cita) => {
    setDraggedCita(cita)
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
  }, [])

  const handleDrop = useCallback((nuevoEstado: string) => {
    if (draggedCita) {
      console.log(`[v0] Moviendo cita ${draggedCita.id} a estado ${nuevoEstado}`)
      setDraggedCita(null)
    }
  }, [draggedCita])

  const openNuevaCitaSlot = useCallback((time: string, empleadoId: string) => {
    setSelectedSlot({ time, empleadoId })
    setDialogOpen(true)
  }, [])

  const handleSlotClick = useCallback(
    (
      time: string,
      empleadoId: string,
      isInRange: boolean,
      horarioEfectivo?: HorarioEfectivo,
      empleadoNombre?: string,
    ) => {
      if (isEmpleadoDeVacaciones(empleadoId, selectedDate)) return

      // Flag apagado: fuera de rango sigue bloqueado (comportamiento actual).
      if (!usarHorarioSemanalVista) {
        if (!isInRange) return
        openNuevaCitaSlot(time, empleadoId)
        return
      }

      // Flag encendido: fuera de horario avisa pero no bloquea.
      if (!isInRange && horarioEfectivo) {
        setFueraHorarioPending({
          time,
          empleadoId,
          nombre: empleadoNombre || "La empleada",
          horaInicio: horarioEfectivo.horaInicio,
          horaFin: horarioEfectivo.horaFin,
          esDescanso: horarioEfectivo.esDescansoSemanal || !horarioEfectivo.trabaja,
        })
        return
      }
      openNuevaCitaSlot(time, empleadoId)
    },
    [selectedDate, vacaciones, usarHorarioSemanalVista, openNuevaCitaSlot],
  )

  const handleCitaCreated = useCallback(async () => {
    if (selectedSucursal && selectedDate) {
      setIsLoadingCitas(true)
      try {
        const [citasData, pagosData, gastosData] = await Promise.all([
          getCitasByDateAndSucursalFromDB(selectedDate, selectedSucursal),
          getPagosFromDB(selectedSucursal, selectedDate),
          getGastosFromDB(selectedDate, selectedSucursal),
        ])
        const pagosSinGcOnline = await excluirVentasSaldoGcOnlineDePagos(pagosData)
        setCitas(citasData)
        setPagosDelDia(pagosSinGcOnline)
        setGastosDelDia(gastosData)
        await new Promise(resolve => setTimeout(resolve, 100))
      } catch (error) {
        console.error('Error recargando citas:', error)
      } finally {
        setIsLoadingCitas(false)
      }
    }
  }, [selectedSucursal, selectedDate])

  const handleCambiarEstado = useCallback(async (citaId: string, nuevoEstadoUI: string) => {
    try {
      const estadoDB = mapearEstadoABD(nuevoEstadoUI) as 'pendiente' | 'confirmada' | 'en-progreso' | 'completada' | 'cancelada' | 'no-asistio'
      // Usar campo "pagado" para diferenciar "pagado" de "pendiente-por-pagar"
      const pagado = nuevoEstadoUI === 'pagado' ? true : nuevoEstadoUI === 'pendiente-por-pagar' ? false : undefined
      const result = await updateCitaEstado(citaId, estadoDB, pagado)
      if (result.success) {
        toast.success(`Estado cambiado a: ${ESTADOS.find(e => e.value === nuevoEstadoUI)?.label}`)
        await handleCitaCreated()
      } else {
        toast.error(`Error al cambiar estado: ${result.error}`)
      }
    } catch (error) {
      console.error('Error cambiando estado:', error)
      toast.error('Error al cambiar el estado de la cita')
    }
  }, [handleCitaCreated])

  // Determinar el estado UI real de una cita usando tanto "estado" como el campo "pagado"
  const getEstadoUI = (cita: Cita): string => {
    if (cita.estado === 'completada') return cita.pagado ? 'pagado' : 'pendiente-por-pagar'
    return ESTADOS.find(e => e.dbValue === cita.estado)?.value || cita.estado
  }

  const persistBloquesForDate = async (fecha: string, bloques: BloqueAgenda[]) => {
    if (!selectedSucursal) return false
    const result = await saveAgendaBloquesToDB(selectedSucursal, fecha, bloques as AgendaBloque[])
    if (!result.ok) {
      toast.error(
        (() => {
          const msg = (result.error || "").toLowerCase()
          if (
            msg.includes("permission denied") ||
            msg.includes("jwt") ||
            msg.includes("row-level security") ||
            msg.includes("violates row-level")
          ) {
            return "Sin permiso para guardar descansos/comidas. En Supabase ejecuta supabase/agenda-bloques-rls.sql."
          }
          return result.error || "No se pudieron guardar los bloques en el servidor."
        })(),
      )
      return false
    }
    try {
      if (typeof window !== "undefined" && fecha === selectedDate) {
        window.localStorage.setItem(`bloques_agenda_${fecha}`, JSON.stringify(bloques))
      }
    } catch {
      /* respaldo local opcional */
    }
    if (fecha === selectedDate) setBloquesAgenda(bloques)
    return true
  }

  const persistBloques = async (bloques: BloqueAgenda[]) => {
    if (!selectedDate) return false
    return persistBloquesForDate(selectedDate, bloques)
  }

  const mergeBloqueExterno = async (fecha: string, bloque: BloqueAgenda) => {
    if (!selectedSucursal) return false
    const listaBase =
      fecha === selectedDate
        ? bloquesAgenda
        : await getAgendaBloquesFromDB(selectedSucursal, fecha)
    return persistBloquesForDate(fecha, [...listaBase, bloque])
  }

  const handleRegistrarBloqueAgenda = async (params: {
    fecha: string
    empleadoId: string
    tipo: "comida" | "descanso"
    horaInicio: string
    duracionMinutos: number
  }) => {
    const horaFin = addMinutesToHora(params.horaInicio, params.duracionMinutos)
    if (horaFin <= params.horaInicio.substring(0, 5)) {
      toast.error("La duración no produce un horario válido.")
      return false
    }
    const bloque: BloqueAgenda = {
      id: Math.random().toString(36).slice(2),
      empleadoId: params.empleadoId,
      tipo: params.tipo,
      horaInicio: params.horaInicio.substring(0, 5),
      horaFin,
    }
    const ok = await mergeBloqueExterno(params.fecha, bloque)
    if (ok) {
      toast.success(
        params.tipo === "comida" ? "Comida agregada a la agenda del día" : "Descanso agregado a la agenda del día",
      )
    }
    return ok
  }

  const handleAgregarBloque = async () => {
    if (!selectedDate) return
    if (!nuevoBloque.empleadoId) { toast.error('Selecciona una empleada'); return }
    let horaInicio: string | undefined
    let horaFin: string | undefined

    if (nuevoBloque.tipo === 'comida') {
      if (!nuevoBloque.horaInicio || !nuevoBloque.horaFin) {
        toast.error('Indica la hora de inicio y fin de la comida'); return
      }
      if (nuevoBloque.horaFin <= nuevoBloque.horaInicio) {
        toast.error('La hora de fin debe ser después de la de inicio'); return
      }
      horaInicio = nuevoBloque.horaInicio
      horaFin = nuevoBloque.horaFin
    } else if (nuevoBloque.descansoModo === 'franja') {
      horaInicio = nuevoBloque.horaInicio
      horaFin = addMinutesToHora(nuevoBloque.horaInicio, nuevoBloque.duracionFranjaMin)
      if (horaFin <= horaInicio) {
        toast.error('Duración inválida'); return
      }
    }

    const bloque: BloqueAgenda = {
      id: Math.random().toString(36).slice(2),
      empleadoId: nuevoBloque.empleadoId,
      tipo: nuevoBloque.tipo,
      horaInicio,
      horaFin,
      nota: normalizeBloqueNota(nuevoBloque.nota),
    }
    // Upsert del array completo: se reutiliza el estado actual para no perder notas de otros bloques.
    const ok = await persistBloquesForDate(selectedDate, [...bloquesAgenda, bloque])
    if (!ok) return
    toast.success(
      nuevoBloque.tipo === 'comida'
        ? 'Hora de comida marcada'
        : nuevoBloque.descansoModo === 'dia'
          ? 'Día de descanso marcado'
          : 'Descanso marcado en la agenda',
    )
    setNuevoBloque((prev) => ({ ...prev, empleadoId: '', nota: '' }))
  }

  const handleEliminarBloque = useCallback(async (id: string) => {
    if (!selectedDate) return
    // Filtra solo el bloque eliminado; el resto (incl. notas) se reescribe entero.
    const ok = await persistBloquesForDate(selectedDate, bloquesAgenda.filter((b) => b.id !== id))
    if (!ok) return
    setBloqueEditando((cur) => (cur?.id === id ? null : cur))
    setBloqueNotaEditando((cur) => (cur?.id === id ? null : cur))
  }, [selectedDate, bloquesAgenda, selectedSucursal])

  /**
   * Persiste bloques en BD + localStorage sin tocar el estado pintado.
   * El caller dispara empleadosAgendaTick para un commit atómico (sin parpadeo).
   */
  const guardarBloquesSinCommitLocal = useCallback(
    async (fecha: string, bloques: BloqueAgenda[]): Promise<boolean> => {
      if (!selectedSucursal) return false
      const result = await saveAgendaBloquesToDB(selectedSucursal, fecha, bloques as AgendaBloque[])
      if (!result.ok) {
        toast.error(result.error || "No se pudieron guardar los bloques en el servidor.")
        return false
      }
      try {
        if (typeof window !== "undefined") {
          window.localStorage.setItem(`bloques_agenda_${fecha}`, JSON.stringify(bloques))
        }
      } catch {
        /* respaldo local opcional */
      }
      return true
    },
    [selectedSucursal],
  )

  /** Tras confirmar AlertDialog de "Sí trabaja hoy" en tarjeta con bloque manual. */
  const ejecutarSiTrabajaHoyDesdeBloqueManual = useCallback(
    async (empleado: Empleado, bloque: BloqueAgenda) => {
      if (!selectedDate || !usarHorarioSemanalVista) return
      const horario = getHorarioEfectivoEmpleado(empleado)
      const siguiente = bloquesAgenda.filter((b) => b.id !== bloque.id)

      if (horario.trabaja) {
        // Semanal/base (efectivo) ya dice que trabaja → solo quitar el bloque manual.
        const ok = await guardarBloquesSinCommitLocal(selectedDate, siguiente)
        if (!ok) return
        toast.success("Día de descanso quitado")
        setEmpleadosAgendaTick((t) => t + 1)
        return
      }

      // Semanal dice descanso → pedir horas y luego borrar bloque + upsert excepción.
      setSiTrabajaHoyBloqueAEliminarId(bloque.id)
      setSiTrabajaHoyEsCambioHorario(false)
      setSiTrabajaHoraInicio((empleado.horarioInicio || "09:00").substring(0, 5))
      setSiTrabajaHoraFin((empleado.horarioFin || "18:00").substring(0, 5))
      setSiTrabajaHoyEmpleado(empleado)
    },
    [
      selectedDate,
      usarHorarioSemanalVista,
      getHorarioEfectivoEmpleado,
      bloquesAgenda,
      guardarBloquesSinCommitLocal,
    ],
  )

  /**
   * "Sí trabaja hoy" compartido (tarjeta de descanso y encabezado de empleada).
   * - Bloque manual: pide confirmación (solo con horario semanal activo).
   * - Descanso automático: abre el diálogo de horas con el horario base de la empleada.
   */
  /**
   * Horas por defecto para "Sí trabaja hoy": horario base de la empleada.
   * Si ya tiene citas hoy, el inicio es la primera cita (la mañana queda fuera de horario)
   * y el fin es el fin base (o el fin de la última cita si esta lo supera / el base no alcanza).
   */
  const calcularHorasSiTrabajaHoy = useCallback(
    (empleado: Empleado): { inicio: string; fin: string } => {
      const baseInicio = (empleado.horarioInicio || "09:00").substring(0, 5)
      const baseFin = (empleado.horarioFin || "18:00").substring(0, 5)
      const activas = citasFiltradas.filter(
        (c) => c.empleadoId === empleado.id && citaOcupaFranjaEnAgenda(c),
      )
      if (activas.length === 0) return { inicio: baseInicio, fin: baseFin }
      const inicio = activas
        .map((c) => c.horaInicio.substring(0, 5))
        .reduce((a, b) => (b < a ? b : a))
      const finUltima = activas
        .map((c) => c.horaFin.substring(0, 5))
        .reduce((a, b) => (b > a ? b : a))
      return { inicio, fin: finUltima > baseFin ? finUltima : baseFin }
    },
    [citasFiltradas],
  )

  const abrirSiTrabajaHoy = useCallback(
    (empleado: Empleado, bloqueDescanso: BloqueAgenda | null | undefined) => {
      if (bloqueDescanso) {
        if (!usarHorarioSemanalVista) return
        setSiTrabajaHoyConfirm({ empleado, bloque: bloqueDescanso })
        return
      }
      const horas = calcularHorasSiTrabajaHoy(empleado)
      setSiTrabajaHoyBloqueAEliminarId(null)
      setSiTrabajaHoyEsCambioHorario(false)
      setSiTrabajaHoyEmpleado(empleado)
      setSiTrabajaHoraInicio(horas.inicio)
      setSiTrabajaHoraFin(horas.fin)
    },
    [usarHorarioSemanalVista, calcularHorasSiTrabajaHoy],
  )

  /**
   * "Cambiar horario de hoy…": mismo diálogo de horas que "Sí trabaja hoy",
   * precargado con el horario efectivo actual de la empleada (que ya trabaja).
   */
  const abrirCambiarHorarioHoy = useCallback(
    (empleado: Empleado) => {
      if (!usarHorarioSemanalVista) return
      const horario = getHorarioEfectivoEmpleado(empleado)
      setSiTrabajaHoyBloqueAEliminarId(null)
      setSiTrabajaHoyEsCambioHorario(true)
      setSiTrabajaHoyEmpleado(empleado)
      setSiTrabajaHoraInicio(
        (horario.horaInicio || empleado.horarioInicio || "09:00").substring(0, 5),
      )
      setSiTrabajaHoraFin((horario.horaFin || empleado.horarioFin || "18:00").substring(0, 5))
    },
    [usarHorarioSemanalVista, getHorarioEfectivoEmpleado],
  )

  /** Citas activas de la empleada hoy que quedarían fuera del horario indicado en el diálogo. */
  const citasFueraDelNuevoHorario = useMemo(() => {
    if (!siTrabajaHoyEmpleado) return 0
    if (!siTrabajaHoraInicio || !siTrabajaHoraFin || siTrabajaHoraFin <= siTrabajaHoraInicio) return 0
    const nuevoHorario = {
      horaInicio: siTrabajaHoraInicio,
      horaFin: siTrabajaHoraFin,
      trabaja: true,
    }
    return citasFiltradas.filter(
      (c) =>
        c.empleadoId === siTrabajaHoyEmpleado.id &&
        citaOcupaFranjaEnAgenda(c) &&
        citaFueraDeHorario(c.horaInicio, c.horaFin, nuevoHorario),
    ).length
  }, [siTrabajaHoyEmpleado, siTrabajaHoraInicio, siTrabajaHoraFin, citasFiltradas])

  /** "Descanso por horas…": abre Comidas y descansos con la empleada y una franja precargada. */
  const abrirDescansoPorHoras = useCallback(
    (empleado: Empleado) => {
      const horario = getHorarioEfectivoEmpleado(empleado)
      const baseInicio = (
        horario.trabaja && horario.horaInicio ? horario.horaInicio : empleado.horarioInicio || "09:00"
      ).substring(0, 5)
      const baseFin = (
        horario.trabaja && horario.horaFin ? horario.horaFin : empleado.horarioFin || "18:00"
      ).substring(0, 5)
      const duracionFranjaMin = 60
      // Punto medio del turno, redondeado a 15 min; se acota para que la franja quepa en el turno.
      const minInicio = horaToMins(baseInicio)
      const minFin = horaToMins(baseFin)
      let minSugerido = Math.round((minInicio + minFin) / 2 / 15) * 15
      minSugerido = Math.min(minSugerido, minFin - duracionFranjaMin)
      minSugerido = Math.max(minSugerido, minInicio)
      const horaInicio = addMinutesToHora("00:00", minSugerido)
      setNuevoBloque({
        empleadoId: empleado.id,
        tipo: "descanso",
        descansoModo: "franja",
        horaInicio,
        horaFin: addMinutesToHora(horaInicio, duracionFranjaMin),
        duracionFranjaMin,
        nota: "",
      })
      setIsBloquesOpen(true)
    },
    [getHorarioEfectivoEmpleado],
  )

  /** "Cambiar día de descanso…": abre el diálogo pequeño con selector de fecha. */
  const abrirCambiarDiaDescanso = useCallback(
    (empleado: Empleado, hoyEsDescanso: boolean) => {
      const horas = calcularHorasSiTrabajaHoy(empleado)
      setCambiarDescansoHoraInicio(horas.inicio)
      setCambiarDescansoHoraFin(horas.fin)
      setCambiarDescansoFecha("")
      setCambiarDescansoCitas(null)
      setCambiarDescansoEmpleado({ empleado, hoyEsDescanso })
    },
    [calcularHorasSiTrabajaHoy],
  )

  // Aviso de citas existentes en la fecha elegida (solo SELECT de conteo).
  useEffect(() => {
    if (!cambiarDescansoEmpleado || !cambiarDescansoFecha || cambiarDescansoFecha === fechaDatosAgenda) {
      setCambiarDescansoCitas(null)
      return
    }
    let cancelled = false
    const fecha = cambiarDescansoFecha
    setCambiarDescansoCitas({ fecha, count: null, loading: true })
    void contarCitasActivasEmpleadoEnFecha(cambiarDescansoEmpleado.empleado.id, fecha).then((count) => {
      if (!cancelled) setCambiarDescansoCitas({ fecha, count, loading: false })
    })
    return () => {
      cancelled = true
    }
  }, [cambiarDescansoEmpleado, cambiarDescansoFecha, fechaDatosAgenda])

  const guardarCambioDiaDescanso = useCallback(async () => {
    if (!cambiarDescansoEmpleado) return
    const { empleado, hoyEsDescanso } = cambiarDescansoEmpleado
    if (!cambiarDescansoFecha) {
      toast.error("Elige la nueva fecha de descanso")
      return
    }
    if (cambiarDescansoFecha === fechaDatosAgenda) {
      toast.error("La nueva fecha debe ser distinta de hoy")
      return
    }
    if (
      hoyEsDescanso &&
      (!cambiarDescansoHoraInicio ||
        !cambiarDescansoHoraFin ||
        cambiarDescansoHoraFin <= cambiarDescansoHoraInicio)
    ) {
      toast.error("Revisa hora inicio y fin de hoy")
      return
    }
    setGuardandoCambioDescanso(true)
    let huboCambios = false
    try {
      // 1) Hoy era su descanso: pasa a trabajar con las horas indicadas.
      if (hoyEsDescanso) {
        const resHoy = await upsertExcepcionHorario({
          empleadoId: empleado.id,
          fecha: fechaDatosAgenda,
          trabaja: true,
          horaInicio: cambiarDescansoHoraInicio,
          horaFin: cambiarDescansoHoraFin,
          nota: excepcionesPorEmpleado[empleado.id]?.nota ?? null,
        })
        if (!resHoy.success) {
          toast.error(resHoy.error || "No se pudo guardar el horario de hoy")
          return
        }
        huboCambios = true
      }
      // 2) Nueva fecha de descanso.
      const resNueva = await upsertExcepcionHorario({
        empleadoId: empleado.id,
        fecha: cambiarDescansoFecha,
        trabaja: false,
        nota: "Descanso cambiado",
      })
      if (!resNueva.success) {
        toast.error(resNueva.error || "No se pudo guardar el nuevo día de descanso")
        return
      }
      huboCambios = true
      toast.success("Día de descanso cambiado")
      setCambiarDescansoEmpleado(null)
    } finally {
      setGuardandoCambioDescanso(false)
      if (huboCambios) setEmpleadosAgendaTick((t) => t + 1)
    }
  }, [
    cambiarDescansoEmpleado,
    cambiarDescansoFecha,
    cambiarDescansoHoraInicio,
    cambiarDescansoHoraFin,
    fechaDatosAgenda,
    excepcionesPorEmpleado,
  ])

  const handleGuardarBloqueEditado = async (actualizado: BloqueAgenda) => {
    // map conserva el resto de bloques (y sus notas) intactos
    const next = bloquesAgenda.map((b) => (b.id === actualizado.id ? actualizado : b))
    const ok = await persistBloques(next)
    if (!ok) return
    setBloqueEditando(null)
    setBloqueNotaEditando(null)
    toast.success("Bloque actualizado")
  }

  const enrichAusenciasList = useCallback(
    (data: Ausencia[]) =>
      data.map((a) => {
        const emp = empleadosSucursal.find((e) => e.id === a.empleadoId)
        return {
          ...a,
          empleadoNombre: emp ? `${emp.nombre} ${emp.apellido}` : (a.empleadoNombre ?? ""),
        }
      }),
    [empleadosSucursal],
  )

  const aplicarAusenciasDelServidor = async () => {
    if (!selectedDate) return
    try {
      const data = await getAusenciasFromDB({ fechaDesde: selectedDate, fechaHasta: selectedDate })
      setAusencias(enrichAusenciasList(data))
    } catch {
      toast.error("Error al actualizar ausencias")
    }
  }

  const cargarAusencias = async () => {
    setIsLoadingAusencias(true)
    try {
      await aplicarAusenciasDelServidor()
    } catch {
      toast.error("Error al cargar ausencias")
    } finally {
      setIsLoadingAusencias(false)
    }
  }

  const handleEliminarAusenciaConf = useCallback(async (id: string) => {
    if (!confirm("¿Eliminar esta ausencia del sistema?")) return
    const r = await deleteAusencia(id)
    if (r.success) {
      toast.success("Ausencia eliminada")
      setAusenciaEditando((cur) => (cur?.id === id ? null : cur))
      await aplicarAusenciasDelServidor()
    } else toast.error(r.error ?? "Error al eliminar")
  }, [selectedDate, empleadosSucursal])

  const handleGuardarAusenciaEditada = async () => {
    if (!ausenciaEditando) return
    if (formEditAusencia.fechaFin < formEditAusencia.fechaInicio) {
      toast.error("La fecha fin debe ser igual o posterior al inicio")
      return
    }
    if (formEditAusencia.estatus === "rechazada" && !formEditAusencia.motivoRechazo.trim()) {
      toast.error("Indica el motivo del rechazo")
      return
    }
    const esParcial = !formEditAusencia.diaCompleto
    if (esParcial && horaToMins(formEditAusencia.horaFin) <= horaToMins(formEditAusencia.horaInicio)) {
      toast.error("La hora fin debe ser posterior a la de inicio")
      return
    }
    const durMin = esParcial
      ? (horaToMins(formEditAusencia.horaFin) - horaToMins(formEditAusencia.horaInicio)) / 60
      : null
    setIsSavingAusenciaEdit(true)
    try {
      const actor = currentUser?.name || currentUser?.email || "Usuario"
      const r = await updateAusencia(ausenciaEditando.id, {
        empleadoId: formEditAusencia.empleadoId,
        tipo: formEditAusencia.tipo,
        motivo: formEditAusencia.motivo.trim() || null,
        fechaInicio: formEditAusencia.fechaInicio,
        fechaFin: formEditAusencia.fechaFin,
        horaInicio: esParcial ? formEditAusencia.horaInicio : null,
        horaFin: esParcial ? formEditAusencia.horaFin : null,
        duracionHoras: esParcial && durMin != null && durMin > 0 ? durMin : null,
        estatus: formEditAusencia.estatus,
        motivoRechazo:
          formEditAusencia.estatus === "rechazada" ? formEditAusencia.motivoRechazo.trim() || null : null,
        actorNombre: actor,
      })
      if (r.success) {
        toast.success("Ausencia actualizada")
        setAusenciaEditando(null)
        await aplicarAusenciasDelServidor()
      } else toast.error(r.error ?? "Error al guardar")
    } finally {
      setIsSavingAusenciaEdit(false)
    }
  }

  const handleCrearAusencia = async () => {
    if (!ausenciaForm.empleadoId) { toast.error('Selecciona una empleada'); return }
    setIsSavingAusencia(true)
    try {
      const esParcial = !ausenciaForm.diaCompleto
      const durMin = esParcial
        ? (horaToMins(ausenciaForm.horaFin) - horaToMins(ausenciaForm.horaInicio)) / 60
        : undefined
      const result = await createAusencia({
        empleadoId: ausenciaForm.empleadoId,
        tipo: ausenciaForm.tipo,
        motivo: ausenciaForm.motivo || undefined,
        fechaInicio: selectedDate,
        fechaFin: selectedDate,
        horaInicio: esParcial ? ausenciaForm.horaInicio : undefined,
        horaFin:    esParcial ? ausenciaForm.horaFin    : undefined,
        duracionHoras: esParcial && durMin && durMin > 0 ? durMin : undefined,
      })
      if (result.success) {
        toast.success('Ausencia registrada')
        setAusenciaForm({ empleadoId: '', tipo: 'falta', motivo: '', duracionHoras: '', diaCompleto: true, horaInicio: '10:00', horaFin: '12:00' })
        await cargarAusencias()
      } else {
        toast.error(result.error ?? 'Error al registrar')
      }
    } finally {
      setIsSavingAusencia(false)
    }
  }

  const handleAprobarAusencia = async (id: string) => {
    const resp = currentUser?.email ?? currentUser?.name ?? 'Admin'
    const r = await aprobarAusencia(id, resp)
    if (r.success) { toast.success('Aprobada'); await cargarAusencias() }
    else toast.error(r.error ?? 'Error')
  }

  const handleRechazarAusencia = async (id: string) => {
    if (!motivoRechazoAusencia.trim()) { toast.error('Indica el motivo'); return }
    const resp = currentUser?.email ?? currentUser?.name ?? 'Admin'
    const r = await rechazarAusencia(id, resp, motivoRechazoAusencia)
    if (r.success) {
      toast.success('Rechazada')
      setRechazandoAusenciaId(null)
      setMotivoRechazoAusencia('')
      await cargarAusencias()
    } else toast.error(r.error ?? 'Error')
  }

  const handleGuardarDuracion = async () => {
    if (!editingDuracionCita || nuevaDuracion < 5) return
    setIsSavingDuracion(true)
    try {
      const modificadoPor = currentUser ? (currentUser.name || currentUser.email || "Sistema") : "Sistema"
      const result = await updateCita(editingDuracionCita.id, {
        hora_inicio: editingDuracionCita.horaInicio,
        duracion: nuevaDuracion,
        creadoPor: editingDuracionCita.creadoPor,
        modificadoPor,
      })
      if (result.success) {
        toast.success(`Duración actualizada a ${nuevaDuracion} min`)
        setIsDuracionDialogOpen(false)
        setEditingDuracionCita(null)
        await handleCitaCreated()
      } else {
        toast.error(`Error al actualizar duración: ${result.error}`)
      }
    } catch (err: any) {
      toast.error(err.message || "Error inesperado")
    } finally {
      setIsSavingDuracion(false)
    }
  }

  const confirmarCambioSucursalDia = async () => {
    if (!cambiarSucursalEmpleado || !cambiarSucursalDestinoId) return
    setGuardandoCambioSucursal(true)
    try {
      const res = await guardarAsignacionSucursalDia({
        empleadoId: cambiarSucursalEmpleado.id,
        fecha: selectedDate,
        sucursalId: cambiarSucursalDestinoId,
        usuarioId: currentUser?.id ?? null,
      })
      if (!res.success) {
        toast.error(res.error ?? "No se pudo guardar la asignación")
        return
      }
      toast.success("Sucursal actualizada para este día")
      setCambiarSucursalEmpleado(null)
      setEmpleadosAgendaTick((t) => t + 1)
    } finally {
      setGuardandoCambioSucursal(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Header con filtros */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => navigateDate("prev")}>
            <ChevronLeft className="h-4 w-4" />
          </Button>

          {/* Fecha como botón — abre el date picker completo */}
          <Popover open={isDatePickerOpen} onOpenChange={setIsDatePickerOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className="gap-2 font-medium capitalize px-3 h-9 min-w-[210px] justify-between"
              >
                <div className="flex items-center gap-2">
                  <CalendarIcon className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span>{formatDate(selectedDate)}</span>
                </div>
                {isToday && currentTime && (
                  <Badge variant="secondary" className="text-[10px] font-normal ml-1">
                    {currentTime}
                  </Badge>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start" side="bottom">
              {(() => {
                const [y, m, d] = selectedDate.split('-').map(Number)
                const selected = new Date(y, m - 1, d)
                return (
                  <Calendar
                    mode="single"
                    selected={selected}
                    defaultMonth={selected}
                    onSelect={(date) => {
                      if (date) {
                        const ny = date.getFullYear()
                        const nm = String(date.getMonth() + 1).padStart(2, '0')
                        const nd = String(date.getDate()).padStart(2, '0')
                        onDateChange(`${ny}-${nm}-${nd}`)
                      }
                      setIsDatePickerOpen(false)
                    }}
                    captionLayout="dropdown-buttons"
                    fromYear={2020}
                    toYear={2030}
                    initialFocus
                    classNames={{
                      caption_label: "text-sm font-medium",
                      nav_button: "h-7 w-7 bg-transparent p-0 opacity-70 hover:opacity-100",
                    }}
                  />
                )
              })()}
            </PopoverContent>
          </Popover>

          <Button variant="outline" size="icon" onClick={() => navigateDate("next")}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button 
            variant={isToday ? "default" : "outline"} 
            size="sm" 
            onClick={() => navigateDate("today")}
            className="ml-2"
          >
            Hoy
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsBloquesOpen(true)}
            className="ml-2"
            title="Marcar comidas y descansos del día"
          >
            <UtensilsCrossed className="h-4 w-4 mr-2" />
            Comidas y descansos
            {bloquesAgenda.length > 0 && (
              <Badge className="ml-2 h-5 min-w-5 px-1 text-xs" variant="secondary">
                {bloquesAgenda.length}
              </Badge>
            )}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => { setIsAusenciasOpen(true); cargarAusencias() }}
            className="ml-2"
            title="Registrar ausencias del día"
          >
            <UserX className="h-4 w-4 mr-2" />
            Ausencias
            {ausencias.filter(a => a.estatus === 'pendiente').length > 0 && (
              <Badge className="ml-2 h-5 min-w-5 px-1 text-xs bg-yellow-500 hover:bg-yellow-500">
                {ausencias.filter(a => a.estatus === 'pendiente').length}
              </Badge>
            )}
          </Button>
        </div>

        {canPickSucursal && sucursales.length > 1 ? (
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-muted-foreground" />
            <Select value={selectedSucursal} onValueChange={setSelectedSucursal}>
              <SelectTrigger className="w-[200px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sucursales.map((sucursal) => (
                  <SelectItem key={sucursal.id} value={sucursal.id}>
                    {sucursal.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : sucursales.length === 1 ? (
          <div className="flex items-center gap-2 px-3 py-2 border rounded-md bg-muted/50">
            <MapPin className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">{sucursales[0]?.nombre}</span>
          </div>
        ) : null}
      </div>

      {empleadosDeVacacionesHoy.length > 0 && (
        <Card className="bg-amber-50 border-amber-200">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <Palmtree className="h-5 w-5 text-amber-600" />
              <div>
                <p className="font-medium text-amber-800">Personal de Vacaciones</p>
                <p className="text-sm text-amber-700">
                  {empleadosDeVacacionesHoy.map((e) => `${e.nombre} ${e.apellido}`).join(", ")}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Vista Timeline por empleada */}
      <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                Agenda por Empleada
                {empleadosDeVacacionesHoy.length > 0 && (
                  <Badge variant="outline" className="ml-2 text-amber-600 border-amber-300">
                    {empleadosDeVacacionesHoy.length} de vacaciones
                  </Badge>
                )}
                {empleadosEnDescansoHoy.length > 0 && (
                  <Badge variant="outline" className="ml-2 text-slate-600 border-slate-300">
                    {empleadosEnDescansoHoy.length} descanso
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoadingCitas ? (
                <div className="flex items-center justify-center h-[600px]">
                  <div className="text-center">
                    <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
                    <p className="text-sm text-muted-foreground">Cargando citas...</p>
                  </div>
                </div>
              ) : (
                <div className="h-[620px] overflow-y-auto overflow-x-auto relative">
                  <div
                    className="relative pl-[76px]"
                    style={{
                      minWidth: `${empleadosAgenda.length * 155 + 76}px`,
                    }}
                  >
                    {nowLineOffsetPx != null && (
                      <div
                        className="pointer-events-none absolute inset-x-0 z-[5] flex items-center"
                        style={{
                          top: agendaHeaderH + COLUMNA_HEADER_GAP_PX + nowLineOffsetPx,
                          transform: "translateY(-50%)",
                        }}
                        aria-hidden
                      >
                        <div className="sticky left-0 flex w-[76px] shrink-0 items-center justify-end gap-0.5 pr-1">
                          <span className="whitespace-nowrap text-[11px] font-medium leading-none tabular-nums text-red-600/90 dark:text-red-400/90">
                            {formatHora12(currentTime)}
                          </span>
                          <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-red-500" />
                        </div>
                        <div
                          className="h-[2px] flex-1 bg-[#ef4444] shadow-[0_0_4px_rgba(239,68,68,0.6)]"
                        />
                      </div>
                    )}
                  <div
                    className="grid gap-1.5"
                    style={{
                      gridTemplateColumns: `repeat(${empleadosAgenda.length || 1}, minmax(155px, 1fr))`,
                    }}
                  >
                    {/* TODO: optimizar — extraer columna de empleada a EmpleadaColumn con React.memo (render inline ~680 líneas) */}
                    {empleadosAgenda.map((empleado, empIdx) => {
                      const citasEmpleado = citasFiltradas.filter((c) => c.empleadoId === empleado.id)
                      const citasEmpleadoAgenda = citasEmpleado.filter(citaOcupaFranjaEnAgenda)
                      const vacacionEmpleado = isEmpleadoDeVacaciones(empleado.id, fechaDatosAgenda)
                      // Prioridad: bloque manual agenda_bloques > tarjeta automática (semanal/excepción).
                      const bloqueDescansoHoy = bloquesAgenda.find(
                        (b) => b.empleadoId === empleado.id && esDescansoDiaCompleto(b),
                      )
                      const descansoAutomaticoHoy =
                        !bloqueDescansoHoy && esDescansoSemanalAutomatico(empleado)
                      const descansoHoy = !!(bloqueDescansoHoy || descansoAutomaticoHoy)
                      const ausenciasEmp = getAusenciasEmpleadoHoy(empleado.id)
                      const ausenciaDiaCompleto = ausenciasEmp.find(a => !a.horaInicio && !a.horaFin)
                      const noDisponible = !!(vacacionEmpleado || descansoHoy || ausenciaDiaCompleto)

                      const asignacionHoy = asignacionesPorEmpleado[empleado.id]
                      const esCubriendo =
                        asignacionHoy != null &&
                        empleado.sucursalId !== selectedSucursal
                      const horarioEfectivo = getHorarioEfectivoEmpleado(empleado)
                      const excepcionHoy = excepcionesPorEmpleado[empleado.id]
                      const tieneExcepcionTrabaja = excepcionHoy?.trabaja === true
                      const esDescansoSemanalConCitas =
                        usarHorarioSemanalVista &&
                        !horarioEfectivo.trabaja &&
                        !vacacionEmpleado &&
                        !descansoHoy &&
                        !ausenciaDiaCompleto
                      const labelHorario =
                        esDescansoSemanalConCitas
                          ? "Día de descanso · con citas"
                          : `${formatHora12(horarioEfectivo.horaInicio)} - ${formatHora12(horarioEfectivo.horaFin)}`
                      const nombreEmpleada = `${empleado.nombre} ${empleado.apellido}`.trim()
                      // Misma regla que la tarjeta de descanso: con bloque manual solo si hay horario semanal.
                      const puedeSiTrabajaHoyDesdeNombre =
                        descansoHoy &&
                        !vacacionEmpleado &&
                        !ausenciaDiaCompleto &&
                        (bloqueDescansoHoy ? usarHorarioSemanalVista : true)
                      // Descanso semanal con citas: la columna sigue activa (descansoHoy=false) pero
                      // también debe poder declararse "Sí trabaja hoy" (horas → excepción trabaja=true).
                      const puedeSiTrabajaHoyEnMenu =
                        puedeSiTrabajaHoyDesdeNombre || esDescansoSemanalConCitas
                      // Solo con horario semanal activo; sin vacaciones/ausencia de día completo ni bloque manual de día completo.
                      const puedeDescansoPorHoras =
                        usarHorarioSemanalVista &&
                        !vacacionEmpleado &&
                        !ausenciaDiaCompleto &&
                        !descansoHoy
                      // Empleada que ya trabaja hoy: ajustar su horario de hoy (las que están en descanso usan "Sí trabaja hoy").
                      const puedeCambiarHorarioHoy =
                        usarHorarioSemanalVista &&
                        !vacacionEmpleado &&
                        !ausenciaDiaCompleto &&
                        !descansoHoy &&
                        !esDescansoSemanalConCitas &&
                        horarioEfectivo.trabaja
                      const puedeCambiarDiaDescanso =
                        usarHorarioSemanalVista &&
                        !vacacionEmpleado &&
                        !ausenciaDiaCompleto &&
                        !bloqueDescansoHoy
                      // Hoy es su descanso (semanal o por excepción) y no hay bloque manual.
                      const hoyEsDescansoSemanal = !horarioEfectivo.trabaja
                      // Admin siempre tiene "Cambiar sucursal"; recepción solo ve el menú si hay alguna acción propia.
                      const mostrarMenuNombre =
                        isAdmin ||
                        puedeSiTrabajaHoyEnMenu ||
                        puedeCambiarHorarioHoy ||
                        puedeDescansoPorHoras ||
                        puedeCambiarDiaDescanso
                      const notaDescansoAuto = excepcionHoy && !excepcionHoy.trabaja
                        ? excepcionHoy.nota
                        : null

                    return (
                      <div
                        key={empleado.id}
                        className={cn(
                          "flex min-h-full flex-col space-y-1 self-stretch",
                          noDisponible && "opacity-60",
                          vacacionEmpleado && "rounded-md bg-amber-50 dark:bg-amber-950/20",
                          descansoHoy && "rounded-md bg-slate-100 dark:bg-slate-800",
                          ausenciaDiaCompleto && "rounded-md bg-red-50 dark:bg-red-950/20",
                        )}
                      >
                        {/* Encabezado compacto de empleada */}
                        <div
                          ref={empIdx === 0 ? agendaHeaderRef : undefined}
                          className={cn(
                            "sticky top-0 z-20 flex items-center gap-1.5 border-b pb-1.5",
                            vacacionEmpleado && "bg-amber-50 px-1.5 pt-1.5 dark:bg-amber-950/20",
                            descansoHoy && "bg-slate-100 px-1.5 pt-1.5 dark:bg-slate-800",
                            ausenciaDiaCompleto && "bg-red-50 px-1.5 pt-1.5 dark:bg-red-950/20",
                            !noDisponible && "bg-background",
                          )}
                        >
                          {mostrarMenuNombre ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  className={cn(
                                    "flex min-w-0 flex-1 items-center gap-1.5 rounded-md py-0.5 pl-0.5 pr-0 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring",
                                    descansoHoy && "cursor-pointer",
                                  )}
                                  title={`${empleado.nombre} ${empleado.apellido} — opciones`}
                                >
                                  <div
                                    className={cn(
                                      "h-7 w-7 shrink-0 rounded-full flex items-center justify-center",
                                      vacacionEmpleado && "bg-amber-200",
                                      descansoHoy && "bg-slate-300 dark:bg-slate-600",
                                      ausenciaDiaCompleto && "bg-red-200",
                                      !noDisponible && "bg-primary/10",
                                    )}
                                  >
                                    {vacacionEmpleado ? (
                                      <Palmtree className="h-3.5 w-3.5 text-amber-600" />
                                    ) : descansoHoy ? (
                                      <BedDouble className="h-3.5 w-3.5 text-slate-500" />
                                    ) : ausenciaDiaCompleto ? (
                                      <UserX className="h-3.5 w-3.5 text-red-600" />
                                    ) : (
                                      <UserIcon className="h-3.5 w-3.5 text-primary" />
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p className="font-semibold text-xs truncate leading-tight flex items-center gap-1">
                                      {empleado.nombre} {empleado.apellido}
                                      {esCubriendo && (
                                        <MapPin
                                          className="h-3 w-3 shrink-0 text-blue-600"
                                          aria-label={
                                            asignacionHoy?.horaInicio && asignacionHoy?.horaFin
                                              ? `Cubriendo otra sucursal de ${formatHora12(asignacionHoy.horaInicio)} a ${formatHora12(asignacionHoy.horaFin)}`
                                              : "Cubriendo otra sucursal"
                                          }
                                        />
                                      )}
                                    </p>
                                    {vacacionEmpleado ? (
                                      <p className="text-[10px] text-amber-600 font-medium leading-tight">Vacaciones</p>
                                    ) : descansoHoy ? (
                                      <p className="text-[10px] text-slate-500 leading-tight">Descanso</p>
                                    ) : ausenciaDiaCompleto ? (
                                      <p className="text-[10px] text-red-600 font-medium leading-tight capitalize">{TIPO_AUSENCIA_LABELS[ausenciaDiaCompleto.tipo]} · {ausenciaDiaCompleto.estatus}</p>
                                    ) : (
                                      <p className={cn(
                                        "text-[10px] leading-tight",
                                        esDescansoSemanalConCitas ? "text-orange-600 font-medium" : "text-muted-foreground",
                                      )}>
                                        {labelHorario}
                                        {!esDescansoSemanalConCitas && esCubriendo && (
                                          <span className="text-blue-600 font-medium">
                                            {" "}
                                            · Cubriendo
                                            {asignacionHoy?.horaInicio && asignacionHoy?.horaFin
                                              ? ` (${formatHora12(asignacionHoy.horaInicio)} – ${formatHora12(asignacionHoy.horaFin)})`
                                              : ""}
                                          </span>
                                        )}
                                      </p>
                                    )}
                                  </div>
                                  {!noDisponible && (
                                    <Badge variant="outline" className="flex-shrink-0 text-[10px] px-1 py-0 h-4">
                                      {citasEmpleadoAgenda.length}
                                    </Badge>
                                  )}
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start" className="z-[200]">
                                {puedeSiTrabajaHoyEnMenu && (
                                  <DropdownMenuItem
                                    onSelect={() => abrirSiTrabajaHoy(empleado, bloqueDescansoHoy)}
                                  >
                                    <CheckCircle className="mr-2 h-4 w-4" />
                                    Sí trabaja hoy
                                  </DropdownMenuItem>
                                )}
                                {puedeCambiarHorarioHoy && (
                                  <DropdownMenuItem onSelect={() => abrirCambiarHorarioHoy(empleado)}>
                                    <Clock className="mr-2 h-4 w-4" />
                                    Cambiar horario de hoy…
                                  </DropdownMenuItem>
                                )}
                                {puedeDescansoPorHoras && (
                                  <DropdownMenuItem onSelect={() => abrirDescansoPorHoras(empleado)}>
                                    <BedDouble className="mr-2 h-4 w-4" />
                                    Descanso por horas… (franja en que no trabaja)
                                  </DropdownMenuItem>
                                )}
                                {puedeCambiarDiaDescanso && (
                                  <DropdownMenuItem
                                    onSelect={() => abrirCambiarDiaDescanso(empleado, hoyEsDescansoSemanal)}
                                  >
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    Cambiar día de descanso…
                                  </DropdownMenuItem>
                                )}
                                {isAdmin && (
                                  <DropdownMenuItem
                                    onSelect={() => setCambiarSucursalEmpleado(empleado)}
                                  >
                                    <Building2 className="mr-2 h-4 w-4" />
                                    Cambiar sucursal para este día
                                  </DropdownMenuItem>
                                )}
                                {isAdmin && usarHorarioSemanalVista && tieneExcepcionTrabaja && (
                                  <DropdownMenuItem
                                    onSelect={() => {
                                      void (async () => {
                                        const res = await eliminarExcepcionHorario(
                                          empleado.id,
                                          fechaDatosAgenda,
                                        )
                                        if (!res.success) {
                                          toast.error(res.error || "No se pudo quitar la excepción")
                                          return
                                        }
                                        toast.success("Excepción quitada")
                                        setEmpleadosAgendaTick((t) => t + 1)
                                      })()
                                    }}
                                  >
                                    <X className="mr-2 h-4 w-4" />
                                    Quitar excepción
                                  </DropdownMenuItem>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : (
                            <>
                              <div
                                className={cn(
                                  "h-7 w-7 rounded-full flex items-center justify-center flex-shrink-0",
                                  vacacionEmpleado && "bg-amber-200",
                                  descansoHoy && "bg-slate-300 dark:bg-slate-600",
                                  ausenciaDiaCompleto && "bg-red-200",
                                  !noDisponible && "bg-primary/10",
                                )}
                              >
                                {vacacionEmpleado ? (
                                  <Palmtree className="h-3.5 w-3.5 text-amber-600" />
                                ) : descansoHoy ? (
                                  <BedDouble className="h-3.5 w-3.5 text-slate-500" />
                                ) : ausenciaDiaCompleto ? (
                                  <UserX className="h-3.5 w-3.5 text-red-600" />
                                ) : (
                                  <UserIcon className="h-3.5 w-3.5 text-primary" />
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="font-semibold text-xs truncate leading-tight flex items-center gap-1">
                                  {empleado.nombre} {empleado.apellido}
                                  {esCubriendo && (
                                    <MapPin className="h-3 w-3 shrink-0 text-blue-600" aria-label="Cubriendo otra sucursal" />
                                  )}
                                </p>
                                {vacacionEmpleado ? (
                                  <p className="text-[10px] text-amber-600 font-medium leading-tight">Vacaciones</p>
                                ) : descansoHoy ? (
                                  <p className="text-[10px] text-slate-500 leading-tight">Descanso</p>
                                ) : ausenciaDiaCompleto ? (
                                  <p className="text-[10px] text-red-600 font-medium leading-tight capitalize">{TIPO_AUSENCIA_LABELS[ausenciaDiaCompleto.tipo]} · {ausenciaDiaCompleto.estatus}</p>
                                ) : (
                                  <p className={cn(
                                    "text-[10px] leading-tight",
                                    esDescansoSemanalConCitas ? "text-orange-600 font-medium" : "text-muted-foreground",
                                  )}>
                                    {labelHorario}
                                    {!esDescansoSemanalConCitas && esCubriendo && (
                                      <span className="text-blue-600 font-medium"> · Cubriendo</span>
                                    )}
                                  </p>
                                )}
                              </div>
                              {!noDisponible && (
                                <Badge variant="outline" className="flex-shrink-0 text-[10px] px-1 py-0 h-4">
                                  {citasEmpleadoAgenda.length}
                                </Badge>
                              )}
                            </>
                          )}
                        </div>

                        {vacacionEmpleado ? (
                          <div
                            className="relative min-h-0 flex-1"
                            style={{ minHeight: `${AGENDA_TIMELINE_H}px` }}
                          >
                            <div className="mx-1.5 flex h-24 items-center justify-center rounded-lg border border-amber-200 bg-amber-50/80 dark:bg-amber-950/30">
                              <div className="text-center">
                                <Palmtree className="h-6 w-6 text-amber-400 mx-auto mb-1" />
                                <p className="text-xs text-amber-600 font-medium">De vacaciones</p>
                                <p className="text-[10px] text-amber-500">
                                  {new Date(vacacionEmpleado.fechaInicio).toLocaleDateString("es-MX")} –{" "}
                                  {new Date(vacacionEmpleado.fechaFin).toLocaleDateString("es-MX")}
                                </p>
                              </div>
                            </div>
                          </div>
                        ) : ausenciaDiaCompleto ? (
                          <div
                            className="relative min-h-0 flex-1"
                            style={{ minHeight: `${AGENDA_TIMELINE_H}px` }}
                          >
                            <div
                              role="button"
                              tabIndex={0}
                              className="relative mx-1.5 flex h-24 cursor-pointer items-center justify-center rounded-lg border border-red-200 bg-red-50/80 transition-colors hover:bg-red-100/80 dark:bg-red-950/30"
                              onClick={() => setAusenciaEditando(ausenciaDiaCompleto)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault()
                                  setAusenciaEditando(ausenciaDiaCompleto)
                                }
                              }}
                            >
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <button
                                    type="button"
                                    className="absolute top-1.5 right-1.5 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground z-10"
                                    aria-label="Opciones ausencia"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <MoreVertical className="h-4 w-4" />
                                  </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="z-[200]" onClick={(e) => e.stopPropagation()}>
                                  <DropdownMenuItem onSelect={() => setAusenciaEditando(ausenciaDiaCompleto)}>
                                    <Edit className="h-4 w-4 mr-2" />
                                    Editar
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onSelect={() => void handleEliminarAusenciaConf(ausenciaDiaCompleto.id)}
                                  >
                                    <X className="h-4 w-4 mr-2" />
                                    Eliminar
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                              <div className="text-center px-6">
                                <UserX className="h-6 w-6 text-red-400 mx-auto mb-1" />
                                <p className="text-xs text-red-700 font-medium capitalize">{TIPO_AUSENCIA_LABELS[ausenciaDiaCompleto.tipo]}</p>
                                {ausenciaDiaCompleto.motivo && (
                                  <p className="text-[10px] text-red-500 max-w-[120px] mx-auto truncate">{ausenciaDiaCompleto.motivo}</p>
                                )}
                                <p className="text-[10px] text-red-400 capitalize">{ausenciaDiaCompleto.estatus}</p>
                              </div>
                            </div>
                          </div>
                        ) : descansoHoy ? (
                          <div
                            className="relative min-h-0 flex-1"
                            style={{ minHeight: `${AGENDA_TIMELINE_H}px` }}
                          >
                            {(() => {
                              const bloqueDescanso = bloqueDescansoHoy
                              const notaDescanso = bloqueDescanso
                                ? normalizeBloqueNota(bloqueDescanso.nota)
                                : notaDescansoAuto
                              return (
                            <div className="relative mx-1.5 flex h-24 items-center justify-center rounded-lg border border-slate-200 bg-slate-50/80 dark:border-slate-700 dark:bg-slate-800/50">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <button
                                    type="button"
                                    className="absolute top-1.5 right-1.5 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground z-10"
                                    aria-label="Opciones descanso"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <MoreVertical className="h-4 w-4" />
                                  </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="z-[200]">
                                  {bloqueDescanso ? (
                                    <>
                                      {usarHorarioSemanalVista && (
                                        <DropdownMenuItem
                                          onSelect={() => abrirSiTrabajaHoy(empleado, bloqueDescanso)}
                                        >
                                          <CheckCircle className="h-4 w-4 mr-2" />
                                          Sí trabaja hoy
                                        </DropdownMenuItem>
                                      )}
                                      <DropdownMenuItem
                                        onSelect={() => setBloqueEditando(bloqueDescanso)}
                                      >
                                        <Edit className="h-4 w-4 mr-2" />
                                        Editar
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onSelect={() => setBloqueNotaEditando(bloqueDescanso)}
                                      >
                                        <FileText className="h-4 w-4 mr-2" />
                                        Editar nota
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        className="text-destructive focus:text-destructive"
                                        onSelect={() => handleEliminarBloque(bloqueDescanso.id)}
                                      >
                                        <X className="h-4 w-4 mr-2" />
                                        Eliminar
                                      </DropdownMenuItem>
                                    </>
                                  ) : (
                                    <>
                                      <DropdownMenuItem
                                        onSelect={() => abrirSiTrabajaHoy(empleado, null)}
                                      >
                                        <CheckCircle className="h-4 w-4 mr-2" />
                                        Sí trabaja hoy
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onSelect={() => {
                                          setNotaExcepcionEmpleado(empleado)
                                          setNotaExcepcionTexto(notaDescansoAuto || "")
                                        }}
                                      >
                                        <FileText className="h-4 w-4 mr-2" />
                                        Editar nota
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                              <div className="text-center px-2 min-w-0">
                                <BedDouble className="h-6 w-6 text-slate-400 mx-auto mb-1" />
                                <p className="text-xs text-slate-600 dark:text-slate-400">Día de descanso</p>
                                {notaDescanso && (
                                  <p
                                    className="text-[10px] text-muted-foreground mt-0.5 max-w-[140px] mx-auto truncate"
                                    title={notaDescanso}
                                  >
                                    {notaDescanso}
                                  </p>
                                )}
                              </div>
                            </div>
                              )
                            })()}
                          </div>
                        ) : (
                          /* Timeline absoluto — soporta citas solapadas */
                          (() => {
                            const overlapMap = getOverlapInfo(citasEmpleadoAgenda)
                            const totalH = AGENDA_TIMELINE_H
                            return (
                              <div className="relative" style={{ height: `${totalH}px` }}>
                                {/* Etiquetas de hora + fondos de slot */}
                                {TIME_SLOTS.map((slot, idx) => {
                                  const isInRange = slotEnHorarioEfectivo(slot, horarioEfectivo)
                                  const fueraHorarioRayado =
                                    usarHorarioSemanalVista && !isInRange
                                  const bloqueVentana = bloquesAgenda.find(
                                    (b) =>
                                      b.empleadoId === empleado.id &&
                                      bloqueTieneVentanaHoraria(b) &&
                                      slot >= b.horaInicio!.substring(0, 5) &&
                                      slot < b.horaFin!.substring(0, 5),
                                  )
                                  const isVentanaComida = bloqueVentana?.tipo === 'comida'
                                  const isVentanaDescanso = bloqueVentana?.tipo === 'descanso'
                                  const isBloqueVentana = !!(isVentanaComida || isVentanaDescanso)
                                  const ausenciaSlot = isSlotBloqueadoPorAusencia(slot, ausenciasEmp)
                                  const isAusenciaParcial = !!ausenciaSlot
                                  const asignacionParcial =
                                    asignacionHoy && esAsignacionParcial(asignacionHoy)
                                  const slotDisponibleAsignacion =
                                    !asignacionParcial ||
                                    isSlotDisponiblePorAsignacionSucursal(
                                      slot,
                                      selectedSucursal,
                                      empleado.sucursalId,
                                      asignacionHoy,
                                    )
                                  const isBloqueadoPorAsignacion =
                                    asignacionParcial && !slotDisponibleAsignacion
                                  const isOcupado = citasEmpleadoAgenda.some((c) => {
                                    const ni = c.horaInicio.substring(0, 5)
                                    const nf = c.horaFin.substring(0, 5)
                                    return slot >= ni && slot < nf
                                  })
                                  const bloqueado =
                                    isBloqueVentana || isAusenciaParcial || isBloqueadoPorAsignacion
                                  const slotClickeable =
                                    !bloqueado &&
                                    !isOcupado &&
                                    (isInRange || usarHorarioSemanalVista)
                                  return (
                                    <div
                                      key={slot}
                                      className={cn(
                                        "absolute flex gap-1 group",
                                        !isInRange && !fueraHorarioRayado && "bg-muted/30",
                                        fueraHorarioRayado &&
                                          !isBloqueVentana &&
                                          !isAusenciaParcial &&
                                          !isBloqueadoPorAsignacion &&
                                          "bg-muted/50 bg-[repeating-linear-gradient(-45deg,transparent,transparent_3px,rgba(0,0,0,0.07)_3px,rgba(0,0,0,0.07)_6px)] dark:bg-[repeating-linear-gradient(-45deg,transparent,transparent_3px,rgba(255,255,255,0.06)_3px,rgba(255,255,255,0.06)_6px)]",
                                        isVentanaComida && "bg-orange-50 dark:bg-orange-950/20",
                                        isVentanaDescanso && "bg-slate-100/80 dark:bg-slate-900/35",
                                        isAusenciaParcial && !isBloqueVentana && "bg-red-50 dark:bg-red-950/20",
                                        isBloqueadoPorAsignacion &&
                                          !isBloqueVentana &&
                                          !isAusenciaParcial &&
                                          "bg-muted/50 bg-[repeating-linear-gradient(-45deg,transparent,transparent_3px,rgba(0,0,0,0.07)_3px,rgba(0,0,0,0.07)_6px)] dark:bg-[repeating-linear-gradient(-45deg,transparent,transparent_3px,rgba(255,255,255,0.06)_3px,rgba(255,255,255,0.06)_6px)]",
                                        slotClickeable && "hover:bg-accent/40 cursor-pointer",
                                        (isOcupado || bloqueado) && "cursor-default",
                                      )}
                                      style={{ top: `${idx * SLOT_H}px`, height: `${SLOT_H - 2}px`, left: 0, right: 0 }}
                                      onClick={() => {
                                        if (!slotClickeable) return
                                        handleSlotClick(
                                          slot,
                                          empleado.id,
                                          isInRange,
                                          horarioEfectivo,
                                          nombreEmpleada,
                                        )
                                      }}
                                    >
                                      <div className="text-[10px] text-muted-foreground pt-1 w-12 flex-shrink-0 leading-tight select-none">
                                        {formatHora12(slot)}
                                      </div>
                                      <div className="flex-1 border-l border-border/40 relative">
                                        {isVentanaComida && (
                                          <span className="absolute inset-0 flex items-center pl-1 text-[10px] text-orange-600 dark:text-orange-400 pointer-events-none">
                                            <UtensilsCrossed className="h-2.5 w-2.5 mr-0.5 shrink-0" /> Comida
                                          </span>
                                        )}
                                        {isVentanaDescanso && (
                                          <span className="absolute inset-0 flex items-center pl-1 text-[10px] text-slate-600 dark:text-slate-400 pointer-events-none">
                                            <BedDouble className="h-2.5 w-2.5 mr-0.5 shrink-0" /> Descanso
                                          </span>
                                        )}
                                        {isAusenciaParcial && !isBloqueVentana && (
                                          <span className="absolute inset-0 flex items-center pl-1 text-[10px] text-red-600 dark:text-red-400 pointer-events-none">
                                            <UserX className="h-2.5 w-2.5 mr-0.5 shrink-0" />
                                            <span className="capitalize truncate">{TIPO_AUSENCIA_LABELS[ausenciaSlot.tipo]}</span>
                                          </span>
                                        )}
                                        {isBloqueadoPorAsignacion && !isBloqueVentana && !isAusenciaParcial && (
                                          <span className="absolute inset-0 flex items-center pl-1 text-[10px] text-muted-foreground pointer-events-none">
                                            <MapPin className="h-2.5 w-2.5 mr-0.5 shrink-0 opacity-70" />
                                            <span className="truncate">
                                              {esCubriendo
                                                ? "Fuera de horario"
                                                : asignacionHoy?.horaInicio && asignacionHoy?.horaFin
                                                  ? `En otra sucursal (${formatHora12(asignacionHoy.horaInicio)} – ${formatHora12(asignacionHoy.horaFin)})`
                                                  : "En otra sucursal"}
                                            </span>
                                          </span>
                                        )}
                                        {slotClickeable && (
                                          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                                            <Plus className="h-3 w-3 text-muted-foreground" />
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  )
                                })}

                                {/* Bloques comida / descanso por horas — tarjeta con menú */}
                                {bloquesAgenda
                                  .filter(
                                    (b) =>
                                      b.empleadoId === empleado.id && bloqueTieneVentanaHoraria(b),
                                  )
                                  .map((bloque) => {
                                    const mins =
                                      horaToMins(bloque.horaFin!.substring(0, 5)) -
                                      horaToMins(bloque.horaInicio!.substring(0, 5))
                                    const topPx = horaToPx(bloque.horaInicio!)
                                    const heightPx = duracionToPx(mins)
                                    const cardH = Math.max(heightPx, 36)
                                    const LEFT_OFFSET = 36
                                    const isComidaB = bloque.tipo === "comida"
                                    const notaBloque = normalizeBloqueNota(bloque.nota)
                                    const mostrarNotaEnTarjeta = !!notaBloque && cardH >= 52
                                    const tarjeta = (
                                      <div
                                        className={cn(
                                          "absolute z-[15] rounded-md border shadow-sm flex flex-col overflow-hidden",
                                          isComidaB
                                            ? "bg-orange-50/95 dark:bg-orange-950/40 border-orange-300 dark:border-orange-700"
                                            : "bg-slate-100/95 dark:bg-slate-900/60 border-slate-300 dark:border-slate-600",
                                        )}
                                        style={{
                                          top: `${topPx}px`,
                                          left: `${LEFT_OFFSET}px`,
                                          width: `calc(100% - ${LEFT_OFFSET}px)`,
                                          height: `${cardH}px`,
                                        }}
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <div className="flex items-start justify-between gap-1 px-1 py-0.5 min-h-[22px]">
                                          <span
                                            className={cn(
                                              "text-[10px] font-medium leading-tight truncate flex items-center gap-0.5 pt-0.5",
                                              isComidaB
                                                ? "text-orange-800 dark:text-orange-200"
                                                : "text-slate-700 dark:text-slate-200",
                                            )}
                                          >
                                            {isComidaB ? (
                                              <UtensilsCrossed className="h-3 w-3 shrink-0" />
                                            ) : (
                                              <BedDouble className="h-3 w-3 shrink-0" />
                                            )}
                                            <span className="tabular-nums">
                                              {formatHora12(bloque.horaInicio ?? "")}–{formatHora12(bloque.horaFin ?? "")}
                                            </span>
                                          </span>
                                          <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                              <button
                                                type="button"
                                                className="rounded p-0.5 shrink-0 hover:bg-black/10 dark:hover:bg-white/10"
                                                aria-label="Opciones bloque"
                                                onClick={(e) => e.stopPropagation()}
                                              >
                                                <MoreVertical className="h-3.5 w-3.5" />
                                              </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end" className="z-[200]" onClick={(e) => e.stopPropagation()}>
                                              <DropdownMenuItem onSelect={() => setBloqueEditando(bloque)}>
                                                <Edit className="h-4 w-4 mr-2" />
                                                Editar
                                              </DropdownMenuItem>
                                              <DropdownMenuItem onSelect={() => setBloqueNotaEditando(bloque)}>
                                                <FileText className="h-4 w-4 mr-2" />
                                                Editar nota
                                              </DropdownMenuItem>
                                              <DropdownMenuItem
                                                className="text-destructive focus:text-destructive"
                                                onSelect={() => handleEliminarBloque(bloque.id)}
                                              >
                                                <X className="h-4 w-4 mr-2" />
                                                Eliminar
                                              </DropdownMenuItem>
                                            </DropdownMenuContent>
                                          </DropdownMenu>
                                        </div>
                                        {mostrarNotaEnTarjeta && (
                                          <p className="px-1 pb-0.5 text-[9px] leading-tight text-muted-foreground line-clamp-2 break-words">
                                            {notaBloque}
                                          </p>
                                        )}
                                      </div>
                                    )
                                    if (notaBloque && !mostrarNotaEnTarjeta) {
                                      return (
                                        <Tooltip key={bloque.id}>
                                          <TooltipTrigger asChild>{tarjeta}</TooltipTrigger>
                                          <TooltipContent side="right" className="max-w-[220px] text-xs break-words">
                                            {notaBloque}
                                          </TooltipContent>
                                        </Tooltip>
                                      )
                                    }
                                    return <React.Fragment key={bloque.id}>{tarjeta}</React.Fragment>
                                  })}

                                {/* Ausencias parciales — tarjeta con menú (misma columna que la agenda) */}
                                {ausenciasEmp
                                  .filter(
                                    (aus) =>
                                      aus.horaInicio &&
                                      aus.horaFin &&
                                      (aus.estatus === "aprobada" || aus.estatus === "pendiente"),
                                  )
                                  .map((aus) => {
                                    const mins =
                                      horaToMins(aus.horaFin!.substring(0, 5)) -
                                      horaToMins(aus.horaInicio!.substring(0, 5))
                                    const topPx = horaToPx(aus.horaInicio!)
                                    const heightPx = duracionToPx(mins)
                                    const LEFT_OFFSET = 36
                                    return (
                                      <div
                                        key={aus.id}
                                        role="button"
                                        tabIndex={0}
                                        className={cn(
                                          "absolute z-[14] rounded-md border shadow-sm flex flex-col cursor-pointer",
                                          "bg-red-50/95 dark:bg-red-950/35 border-red-300 dark:border-red-800",
                                          "hover:bg-red-100/95 dark:hover:bg-red-950/50 transition-colors",
                                        )}
                                        style={{
                                          top: `${topPx}px`,
                                          left: `${LEFT_OFFSET}px`,
                                          width: `calc(100% - ${LEFT_OFFSET}px)`,
                                          height: `${Math.max(heightPx, 36)}px`,
                                        }}
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          setAusenciaEditando(aus)
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault()
                                            e.stopPropagation()
                                            setAusenciaEditando(aus)
                                          }
                                        }}
                                      >
                                        <div className="flex items-start justify-between gap-1 px-1 py-0.5 min-h-[22px]">
                                          <span className="text-[10px] font-medium leading-tight truncate flex items-center gap-0.5 pt-0.5 text-red-800 dark:text-red-200 min-w-0">
                                            <UserX className="h-3 w-3 shrink-0" />
                                            <span className="capitalize truncate">{TIPO_AUSENCIA_LABELS[aus.tipo]}</span>
                                            <span className="tabular-nums opacity-80 shrink-0">
                                              {formatHora12(aus.horaInicio ?? "")}–{formatHora12(aus.horaFin ?? "")}
                                            </span>
                                          </span>
                                          <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                              <button
                                                type="button"
                                                className="rounded p-0.5 shrink-0 hover:bg-black/10 dark:hover:bg-white/10 text-red-800 dark:text-red-200"
                                                aria-label="Opciones ausencia"
                                                onClick={(e) => e.stopPropagation()}
                                              >
                                                <MoreVertical className="h-3.5 w-3.5" />
                                              </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end" className="z-[200]" onClick={(e) => e.stopPropagation()}>
                                              <DropdownMenuItem onSelect={() => setAusenciaEditando(aus)}>
                                                <Edit className="h-4 w-4 mr-2" />
                                                Editar
                                              </DropdownMenuItem>
                                              <DropdownMenuItem
                                                className="text-destructive focus:text-destructive"
                                                onSelect={() => void handleEliminarAusenciaConf(aus.id)}
                                              >
                                                <X className="h-4 w-4 mr-2" />
                                                Eliminar
                                              </DropdownMenuItem>
                                            </DropdownMenuContent>
                                          </DropdownMenu>
                                        </div>
                                        <div className="px-1 pb-0.5 mt-auto">
                                          <Badge
                                            variant="outline"
                                            className={cn(
                                              "text-[9px] h-4 px-1 py-0 border font-normal",
                                              ESTATUS_AUSENCIA_COLORS[aus.estatus],
                                            )}
                                          >
                                            {ESTATUS_AUSENCIA_LABELS[aus.estatus]}
                                          </Badge>
                                        </div>
                                      </div>
                                    )
                                  })}

                                {/* Tarjetas de citas — posicionadas absolutamente */}
                                {citasEmpleadoAgenda.map((cita) => {
                                  const { col, totalCols } = overlapMap.get(cita.id) ?? { col: 0, totalCols: 1 }
                                  const topPx = horaToPx(cita.horaInicio)
                                  const heightPx = duracionToPx(cita.duracion)
                                  const LEFT_OFFSET = 36
                                  const widthFrac = 1 / totalCols
                                  const estadoUI = getEstadoUI(cita)
                                  const cardStyle = ESTADO_CARD[estadoUI] ?? ESTADO_CARD["pendiente"]
                                  const initials = getInitials(cita.clienteNombre)
                                  // Modo compacto cuando la tarjeta es muy estrecha (solapamiento 3+)
                                  const isCompact = totalCols >= 3
                                  const marcaFueraHorario =
                                    usarHorarioSemanalVista &&
                                    citaFueraDeHorario(cita.horaInicio, cita.horaFin, horarioEfectivo)

                                  return (
                                    <div
                                      key={cita.id}
                                      className={cn(
                                        "absolute z-[18] rounded-md border shadow-sm cursor-pointer select-none",
                                        "hover:shadow-md hover:z-20 transition-all",
                                        cardStyle.bg,
                                        cardStyle.border,
                                        cita.clienteVetado && "border-l-4 border-l-red-600",
                                        !cita.clienteVetado && cita.clienteProblematico && "border-l-4 border-l-orange-500",
                                      )}
                                      onClick={(e) => { e.stopPropagation(); setDetalleCita(cita) }}
                                      style={{
                                        top: `${topPx}px`,
                                        left: `calc(${LEFT_OFFSET}px + ${col * widthFrac} * (100% - ${LEFT_OFFSET}px))`,
                                        width: `calc(${widthFrac} * (100% - ${LEFT_OFFSET}px))`,
                                        height: `${heightPx}px`,
                                        overflow: "visible",
                                      }}
                                    >
                                      {/* Barra de color = drag handle */}
                                      <div
                                        className={cn("h-2 w-full rounded-t-md shrink-0 cursor-grab active:cursor-grabbing", cardStyle.bar)}
                                        draggable
                                        onDragStart={(e) => { e.stopPropagation(); handleDragStart(cita) }}
                                        onClick={(e) => e.stopPropagation()}
                                        title="Arrastrar"
                                      />

                                      {/* Contenido */}
                                      <div className="px-1.5 pt-0.5 pb-1 h-[calc(100%-4px)] flex flex-col gap-0.5 overflow-hidden">

                                        {/* Fila superior: iniciales + nombre + botón menú */}
                                        <div className="flex items-center gap-1 shrink-0">
                                          {/* Avatar iniciales */}
                                          <div className={cn(
                                            "rounded-full flex items-center justify-center font-bold shrink-0",
                                            cardStyle.bar,
                                            isCompact ? "h-4 w-4 text-[7px]" : "h-5 w-5 text-[8px]",
                                            "text-white"
                                          )}>
                                            {initials}
                                          </div>

                                          {/* Nombre cliente */}
                                          {!isCompact && (
                                            <p className="flex-1 flex items-center gap-0.5 font-semibold text-[11px] text-foreground leading-tight min-w-0" title={cita.clienteNombre}>
                                              <span className="truncate min-w-0">{cita.clienteNombre}</span>
                                              {cita.clienteEmbajadora && <span className="shrink-0" title="Embajadora">⭐</span>}
                                              {cita.clienteVetado && <span className="shrink-0" title="Vetada">🚫</span>}
                                              {cita.clienteProblematico && <span className="shrink-0" title="Problemática">⚠️</span>}
                                            </p>
                                          )}

                                          {/* Menú de acciones — siempre visible */}
                                          <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                              <button
                                                className={cn(
                                                  "shrink-0 rounded flex items-center justify-center",
                                                  "hover:bg-black/10 transition-colors",
                                                  isCompact ? "h-4 w-4" : "h-5 w-5",
                                                )}
                                                onClick={(e) => e.stopPropagation()}
                                              >
                                                <MoreVertical className={isCompact ? "h-2 w-2" : "h-3 w-3"} />
                                              </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent
                                              align="end"
                                              side="bottom"
                                              className="z-[200]"
                                              onClick={(e) => e.stopPropagation()}
                                            >
                                              {/* Info del cliente en cabecera del menú */}
                                              <div className="px-2 py-1.5 border-b mb-1">
                                                <p className="text-xs font-semibold truncate max-w-[180px]">{cita.clienteNombre}{cita.clienteEmbajadora && "⭐"}{cita.clienteVetado && "🚫"}{cita.clienteProblematico && "⚠️"}</p>
                                                <p className="text-[11px] text-muted-foreground truncate max-w-[180px]">{cita.servicioNombre}</p>
                                              </div>
                                              <DropdownMenuItem
                                                onSelect={() => {
                                                  setEditingCita(cita)
                                                  setIsEditDialogOpen(true)
                                                }}
                                              >
                                                <Edit className="h-4 w-4 mr-2" />
                                                Editar Cita
                                              </DropdownMenuItem>
                                              <DropdownMenuItem
                                                onSelect={() => {
                                                  setCitaParaAgregarServicio(cita)
                                                  setIsAgregarServicioOpen(true)
                                                }}
                                              >
                                                <ListPlus className="h-4 w-4 mr-2" />
                                                Agregar servicio
                                              </DropdownMenuItem>
                                              <DropdownMenuItem
                                                onSelect={() => {
                                                  setEditingDuracionCita(cita)
                                                  setNuevaDuracion(cita.duracion)
                                                  setIsDuracionDialogOpen(true)
                                                }}
                                              >
                                                <Timer className="h-4 w-4 mr-2" />
                                                Editar Duración
                                              </DropdownMenuItem>
                                              <DropdownMenuItem
                                                onSelect={() => {
                                                  setCajaCita(cita)
                                                  setIsCajaOpen(true)
                                                }}
                                                className="text-emerald-700 focus:text-emerald-700 focus:bg-emerald-50"
                                              >
                                                <ShoppingBag className="h-4 w-4 mr-2" />
                                                Ir a Caja
                                              </DropdownMenuItem>
                                              <DropdownMenuSeparator />
                                              <div className="px-2 py-1 text-xs font-semibold text-muted-foreground">
                                                Cambiar Estado:
                                              </div>
                                              {ESTADOS.map((estado) => {
                                                const isCurrentState = estadoUI === estado.value
                                                return (
                                                  <DropdownMenuItem
                                                    key={estado.value}
                                                    onClick={(e) => {
                                                      e.stopPropagation()
                                                      handleCambiarEstado(cita.id, estado.value)
                                                    }}
                                                    disabled={isCurrentState}
                                                    className={isCurrentState ? "bg-accent" : ""}
                                                  >
                                                    <div className={cn("h-2 w-2 rounded-full mr-2 shrink-0", estado.color)} />
                                                    {estado.label}
                                                  </DropdownMenuItem>
                                                )
                                              })}
                                            </DropdownMenuContent>
                                          </DropdownMenu>
                                        </div>

                                        {/* Nombre en modo compacto */}
                                        {isCompact && (
                                          <p className="flex items-center gap-0.5 text-[9px] font-medium text-foreground leading-tight min-w-0">
                                            <span className="truncate min-w-0">{cita.clienteNombre}</span>
                                            {cita.clienteEmbajadora && <span className="shrink-0" title="Embajadora">⭐</span>}
                                            {cita.clienteVetado && <span className="shrink-0" title="Vetada">🚫</span>}
                                            {cita.clienteProblematico && <span className="shrink-0" title="Problemática">⚠️</span>}
                                          </p>
                                        )}

                                        {/* Servicio */}
                                        <p className={cn(
                                          "text-muted-foreground leading-tight truncate shrink-0",
                                          isCompact ? "text-[9px]" : "text-[10px]"
                                        )} title={cita.servicioNombre}>
                                          {cita.servicioNombre}
                                        </p>

                                        {marcaFueraHorario && (
                                          <p
                                            className="text-[9px] text-orange-600 dark:text-orange-400 leading-tight truncate shrink-0"
                                            title="Fuera de horario"
                                          >
                                            ⚠ fuera de horario
                                          </p>
                                        )}

                                        {/* Footer: hora + precio */}
                                        <div className={cn(
                                          "flex items-center justify-between mt-auto shrink-0",
                                          cardStyle.text,
                                          isCompact ? "text-[8px]" : "text-[10px]"
                                        )}>
                                          <span className="flex items-center gap-0.5 font-medium">
                                            <Clock className={isCompact ? "h-2 w-2 shrink-0" : "h-2.5 w-2.5 shrink-0"} />
                                            {formatHora12(cita.horaInicio.substring(0, 5))}
                                            {!isCompact && <>–{formatHora12(cita.horaFin.substring(0, 5))}</>}
                                          </span>
                                          {!isCompact && (
                                            <span className="font-semibold">${cita.precio}</span>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>
                            )
                          })()
                        )}
                      </div>
                    )
                  })}
                  </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
      </div>

      {/* Resumen de estadísticas del día */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
        <Card>
          <CardContent className="p-3">
            <div className="text-lg font-bold text-orange-600 tabular-nums">{fmtMXN(statsDia.porCobrar)}</div>
            <p className="text-xs text-muted-foreground">Por cobrar</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <div className="text-lg font-bold text-emerald-600 tabular-nums">{fmtMXN(statsDia.ingresosDelDia)}</div>
            <p className="text-xs text-muted-foreground">Ingresos del día</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <div className="text-lg font-bold text-green-600 tabular-nums">{statsDia.citasCompletadas}</div>
            <p className="text-xs text-muted-foreground">Citas completadas</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <div className="text-lg font-bold text-red-600 tabular-nums">{statsDia.canceladas}</div>
            <p className="text-xs text-muted-foreground">Canceladas</p>
          </CardContent>
        </Card>
        <Card
          className={cn(
            statsDia.cortesias > 0 &&
              "cursor-pointer hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          )}
          role={statsDia.cortesias > 0 ? "button" : undefined}
          tabIndex={statsDia.cortesias > 0 ? 0 : undefined}
          onClick={() => {
            if (statsDia.cortesias > 0) setCortesiasDetalleOpen(true)
          }}
          onKeyDown={(e) => {
            if (statsDia.cortesias > 0 && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault()
              setCortesiasDetalleOpen(true)
            }
          }}
        >
          <CardContent className="p-3">
            <div className="text-lg font-bold tabular-nums">{statsDia.cortesias}</div>
            <p className="text-xs text-muted-foreground">Cortesías</p>
          </CardContent>
        </Card>
        <Card
          className={cn(
            statsDia.garantias > 0 &&
              "cursor-pointer hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          )}
          role={statsDia.garantias > 0 ? "button" : undefined}
          tabIndex={statsDia.garantias > 0 ? 0 : undefined}
          onClick={() => {
            if (statsDia.garantias > 0) setGarantiasDetalleOpen(true)
          }}
          onKeyDown={(e) => {
            if (statsDia.garantias > 0 && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault()
              setGarantiasDetalleOpen(true)
            }
          }}
        >
          <CardContent className="p-3">
            <div className="text-lg font-bold tabular-nums">{statsDia.garantias}</div>
            <p className="text-xs text-muted-foreground">Garantías</p>
          </CardContent>
        </Card>
        <Card className="border-amber-200/80 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20">
          <CardContent className="p-3">
            <div className="text-lg font-bold text-amber-900 dark:text-amber-200 tabular-nums">{fmtMXN(statsDia.granTotal)}</div>
            <p className="text-xs text-muted-foreground">Gran Total</p>
          </CardContent>
        </Card>
      </div>

      <Dialog open={cortesiasDetalleOpen} onOpenChange={setCortesiasDetalleOpen}>
        <DialogContent className="sm:max-w-md max-h-[min(85vh,560px)] flex flex-col">
          <DialogHeader>
            <DialogTitle>Cortesías del día</DialogTitle>
            <DialogDescription>
              {formatDate(selectedDate)} — sucursal actual
              {pagosCortesiasDelDia.length > 0
                ? ` · ${pagosCortesiasDelDia.length} registro${pagosCortesiasDelDia.length === 1 ? "" : "s"}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-3 min-h-0 flex-1 overflow-y-auto pr-1">
            {pagosCortesiasDelDia.map((p, index) => {
              const lineasServicio = serviciosPagoLineas(p)
              const montoValor = montoValorPagoDetalle(p)
              return (
                <li
                  key={p.id}
                  className="rounded-lg border bg-muted/30 px-3 py-2.5 text-sm space-y-1.5"
                >
                  {pagosCortesiasDelDia.length > 1 && (
                    <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Cortesía {index + 1}
                    </div>
                  )}
                  <div className="font-medium" title={p.clienteNombre}>
                    {p.clienteNombre || "—"}
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-0.5 list-disc pl-4">
                    {lineasServicio.map((linea, i) => (
                      <li key={`${p.id}-svc-${i}`}>{linea}</li>
                    ))}
                  </ul>
                  <div className="text-xs font-medium tabular-nums text-foreground pt-0.5">
                    {fmtMXN(montoValor)}
                  </div>
                </li>
              )
            })}
          </ul>
          {pagosCortesiasDelDia.length > 0 && (
            <div className="border-t pt-3 mt-1 flex items-center justify-between gap-3 text-sm shrink-0">
              <span className="font-medium text-muted-foreground">
                Total cortesías
                {pagosCortesiasDelDia.length > 1
                  ? ` (${pagosCortesiasDelDia.length})`
                  : ""}
              </span>
              <span className="font-bold tabular-nums">{fmtMXN(totalMontoCortesiasDelDia)}</span>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={garantiasDetalleOpen} onOpenChange={setGarantiasDetalleOpen}>
        <DialogContent className="sm:max-w-md max-h-[min(85vh,560px)] flex flex-col">
          <DialogHeader>
            <DialogTitle>Garantías del día</DialogTitle>
            <DialogDescription>
              {formatDate(selectedDate)} — sucursal actual
              {pagosGarantiasDelDia.length > 0
                ? ` · ${pagosGarantiasDelDia.length} registro${pagosGarantiasDelDia.length === 1 ? "" : "s"}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-3 min-h-0 flex-1 overflow-y-auto pr-1">
            {pagosGarantiasDelDia.map((p, index) => {
              const lineasServicio = serviciosPagoLineas(p)
              const montoValor = montoValorPagoDetalle(p)
              return (
                <li
                  key={p.id}
                  className="rounded-lg border bg-muted/30 px-3 py-2.5 text-sm space-y-1.5"
                >
                  {pagosGarantiasDelDia.length > 1 && (
                    <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Garantía {index + 1}
                    </div>
                  )}
                  <div className="font-medium" title={p.clienteNombre}>
                    {p.clienteNombre || "—"}
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-0.5 list-disc pl-4">
                    {lineasServicio.map((linea, i) => (
                      <li key={`${p.id}-svc-${i}`}>{linea}</li>
                    ))}
                  </ul>
                  <div className="text-xs font-medium tabular-nums text-foreground pt-0.5">
                    {fmtMXN(montoValor)}
                  </div>
                </li>
              )
            })}
          </ul>
          {pagosGarantiasDelDia.length > 0 && (
            <div className="border-t pt-3 mt-1 flex items-center justify-between gap-3 text-sm shrink-0">
              <span className="font-medium text-muted-foreground">
                Total garantías
                {pagosGarantiasDelDia.length > 1
                  ? ` (${pagosGarantiasDelDia.length})`
                  : ""}
              </span>
              <span className="font-bold tabular-nums">{fmtMXN(totalMontoGarantiasDelDia)}</span>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {citasCanceladasDia.length > 0 && (
        <Card className="border-red-200/60 dark:border-red-900/50">
          <Collapsible open={citasCanceladasOpen} onOpenChange={setCitasCanceladasOpen}>
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-muted/40 rounded-t-xl transition-colors"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <XCircle className="h-4 w-4 shrink-0 text-red-500" aria-hidden />
                  <span className="text-sm font-medium">Citas canceladas del día</span>
                  <Badge variant="secondary" className="shrink-0 text-[10px]">
                    {citasCanceladasDia.length}
                  </Badge>
                </div>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
                    citasCanceladasOpen && "rotate-180",
                  )}
                  aria-hidden
                />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <CardContent className="border-t pt-3 pb-4 space-y-2">
                <p className="text-xs text-muted-foreground pb-1">
                  {formatDate(selectedDate)} — sucursal actual. Horario original de cada cita.
                </p>
                <ul className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                  {citasCanceladasDia.map((c) => (
                    <li
                      key={c.id}
                      className="rounded-lg border border-red-100 dark:border-red-950/60 bg-red-50/40 dark:bg-red-950/20 px-3 py-2 text-sm flex gap-2 items-start"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-foreground truncate" title={c.clienteNombre}>
                          {c.clienteNombre}{c.clienteEmbajadora && "⭐"}{c.clienteVetado && "🚫"}{c.clienteProblematico && "⚠️"}
                        </div>
                        <div className="text-xs text-muted-foreground truncate mt-0.5" title={c.servicioNombre}>
                          {c.servicioNombre}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <UserIcon className="h-3 w-3 shrink-0" />
                            <span className="truncate max-w-[140px]" title={c.empleadoNombre}>
                              {c.empleadoNombre}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums text-foreground/90">
                            <Clock className="h-3 w-3 shrink-0" />
                            {formatHora12(c.horaInicio.substring(0, 5))}–{formatHora12(c.horaFin.substring(0, 5))}
                          </span>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="shrink-0 h-8 text-xs"
                        onClick={() => {
                          setEditingCita(c)
                          setIsEditDialogOpen(true)
                        }}
                      >
                        <Edit className="h-3.5 w-3.5 mr-1" />
                        Editar
                      </Button>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </CollapsibleContent>
          </Collapsible>
        </Card>
      )}

      <Dialog open={isBloquesOpen} onOpenChange={setIsBloquesOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Comidas y descansos — {selectedDate.split('-').reverse().join('/')}</DialogTitle>
            <DialogDescription>
              Agrega bloques de comida o descanso para esta sucursal y día. Se guardan en el servidor y los ven todas las cuentas (admin y managers).
            </DialogDescription>
          </DialogHeader>

          {/* Formulario para agregar nuevo bloque */}
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Empleada</Label>
              <Select
                value={nuevoBloque.empleadoId}
                onValueChange={(v) => setNuevoBloque((prev) => ({ ...prev, empleadoId: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar empleada" />
                </SelectTrigger>
                <SelectContent>
                  {empleadosSucursal.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.nombre} {emp.apellido}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Tipo de bloque</Label>
              <Select
                value={
                  nuevoBloque.tipo === "comida"
                    ? "comida"
                    : nuevoBloque.descansoModo === "dia"
                      ? "descanso_dia"
                      : "descanso_franja"
                }
                onValueChange={(v) => {
                  if (v === "comida") {
                    setNuevoBloque((prev) => ({ ...prev, tipo: "comida", descansoModo: "dia" }))
                  } else if (v === "descanso_dia") {
                    setNuevoBloque((prev) => ({ ...prev, tipo: "descanso", descansoModo: "dia" }))
                  } else {
                    setNuevoBloque((prev) => ({ ...prev, tipo: "descanso", descansoModo: "franja" }))
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="comida">
                    <span className="flex items-center gap-2"><UtensilsCrossed className="h-4 w-4 text-orange-500" /> Comida (rango de horas)</span>
                  </SelectItem>
                  <SelectItem value="descanso_dia">
                    <span className="flex items-center gap-2"><BedDouble className="h-4 w-4 text-slate-500" /> Descanso — todo el día</span>
                  </SelectItem>
                  <SelectItem value="descanso_franja">
                    <span className="flex items-center gap-2"><BedDouble className="h-4 w-4 text-slate-600" /> Descanso — franja horaria</span>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {nuevoBloque.tipo === 'comida' && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="comida-inicio">Inicio</Label>
                  <Input
                    id="comida-inicio"
                    type="time"
                    value={nuevoBloque.horaInicio}
                    onChange={(e) => setNuevoBloque((prev) => ({ ...prev, horaInicio: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="comida-fin">Fin</Label>
                  <Input
                    id="comida-fin"
                    type="time"
                    value={nuevoBloque.horaFin}
                    onChange={(e) => setNuevoBloque((prev) => ({ ...prev, horaFin: e.target.value }))}
                  />
                </div>
              </div>
            )}

            {nuevoBloque.tipo === 'descanso' && nuevoBloque.descansoModo === 'franja' && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="desc-franja-inicio">Hora de inicio</Label>
                  <Input
                    id="desc-franja-inicio"
                    type="time"
                    value={nuevoBloque.horaInicio}
                    onChange={(e) => setNuevoBloque((prev) => ({ ...prev, horaInicio: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Duración</Label>
                  <Select
                    value={String(nuevoBloque.duracionFranjaMin)}
                    onValueChange={(v) => setNuevoBloque((prev) => ({ ...prev, duracionFranjaMin: Number(v) }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[15, 30, 45, 60, 90, 120].map((m) => (
                        <SelectItem key={m} value={String(m)}>{m} min</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="nuevo-bloque-nota">
                  Nota <span className="text-muted-foreground font-normal">(opcional)</span>
                </Label>
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {nuevoBloque.nota.length}/{NOTA_BLOQUE_MAX}
                </span>
              </div>
              <Textarea
                id="nuevo-bloque-nota"
                rows={2}
                maxLength={NOTA_BLOQUE_MAX}
                value={nuevoBloque.nota}
                onChange={(e) =>
                  setNuevoBloque((prev) => ({
                    ...prev,
                    nota: e.target.value.slice(0, NOTA_BLOQUE_MAX),
                  }))
                }
                placeholder="Ej. cita médica, regresa a las 3:30"
                className="min-h-[52px] resize-none text-sm"
              />
            </div>

            <Button className="w-full" onClick={handleAgregarBloque}>
              <Plus className="mr-2 h-4 w-4" />
              Agregar bloque
            </Button>
          </div>

          {/* Lista de bloques activos para este día */}
          {bloquesAgenda.length > 0 && (
            <div className="space-y-2 border-t pt-4">
              <p className="text-sm font-medium text-muted-foreground">Bloques activos hoy</p>
              <div className="space-y-2">
                {bloquesAgenda.map((bloque) => {
                  const emp = empleadosSucursal.find((e) => e.id === bloque.empleadoId)
                  if (!emp) return null
                  const notaVisible = normalizeBloqueNota(bloque.nota)
                  return (
                    <div
                      key={bloque.id}
                      className={cn(
                        "flex items-start justify-between gap-2 rounded-md border px-3 py-2",
                        bloque.tipo === 'comida'
                          ? "bg-orange-50 border-orange-200 dark:bg-orange-950/20"
                          : "bg-slate-50 border-slate-200 dark:bg-slate-800/50",
                      )}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        {bloque.tipo === 'comida' ? (
                          <UtensilsCrossed className="h-4 w-4 text-orange-500 shrink-0 mt-0.5" />
                        ) : (
                          <BedDouble className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{emp.nombre} {emp.apellido}</p>
                          <p className="text-xs text-muted-foreground">
                            {bloque.tipo === 'comida'
                              ? `Comida: ${formatHora12(bloque.horaInicio ?? "")} – ${formatHora12(bloque.horaFin ?? "")}`
                              : bloqueTieneVentanaHoraria(bloque)
                                ? `Descanso: ${formatHora12(bloque.horaInicio ?? "")} – ${formatHora12(bloque.horaFin ?? "")}`
                                : 'Día de descanso'}
                          </p>
                          {notaVisible && (
                            <p className="text-[11px] text-muted-foreground/80 mt-0.5 break-words whitespace-pre-wrap leading-snug">
                              {notaVisible}
                            </p>
                          )}
                        </div>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setBloqueEditando(bloque)}>
                            <Edit className="h-4 w-4 mr-2" />
                            Editar
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setBloqueNotaEditando(bloque)}>
                            <FileText className="h-4 w-4 mr-2" />
                            Editar nota
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onSelect={() => handleEliminarBloque(bloque.id)}
                          >
                            <X className="h-4 w-4 mr-2" />
                            Eliminar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2 border-t">
            <Button variant="outline" onClick={() => setIsBloquesOpen(false)}>
              Cerrar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AgendaEditarBloqueDialog
        bloque={bloqueEditando}
        open={!!bloqueEditando}
        onOpenChange={(o) => { if (!o) setBloqueEditando(null) }}
        empleados={empleadosSucursal}
        onSave={handleGuardarBloqueEditado}
        onDelete={handleEliminarBloque}
      />

      <AgendaEditarNotaBloqueDialog
        bloque={bloqueNotaEditando}
        open={!!bloqueNotaEditando}
        onOpenChange={(o) => { if (!o) setBloqueNotaEditando(null) }}
        onSave={handleGuardarBloqueEditado}
      />

      <AlertDialog
        open={!!fueraHorarioPending}
        onOpenChange={(open) => {
          if (!open) setFueraHorarioPending(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Fuera de horario</AlertDialogTitle>
            <AlertDialogDescription>
              {fueraHorarioPending
                ? fueraHorarioPending.esDescanso
                  ? `${fueraHorarioPending.nombre} tiene día de descanso ese día.`
                  : `${fueraHorarioPending.nombre} está fuera de su horario de ese día: ${formatHora12(fueraHorarioPending.horaInicio)} a ${formatHora12(fueraHorarioPending.horaFin)}`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Elegir otra hora</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!fueraHorarioPending) return
                const { time, empleadoId } = fueraHorarioPending
                setFueraHorarioPending(null)
                openNuevaCitaSlot(time, empleadoId)
              }}
            >
              Agendar de todos modos
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!siTrabajaHoyConfirm}
        onOpenChange={(open) => {
          if (!open) setSiTrabajaHoyConfirm(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sí trabaja hoy</AlertDialogTitle>
            <AlertDialogDescription>
              Esto quita el día de descanso marcado y la empleada vuelve a la agenda. ¿Continuar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!siTrabajaHoyConfirm) return
                const { empleado, bloque } = siTrabajaHoyConfirm
                setSiTrabajaHoyConfirm(null)
                void ejecutarSiTrabajaHoyDesdeBloqueManual(empleado, bloque)
              }}
            >
              Continuar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={!!siTrabajaHoyEmpleado}
        onOpenChange={(open) => {
          if (!open) {
            setSiTrabajaHoyEmpleado(null)
            setSiTrabajaHoyBloqueAEliminarId(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {siTrabajaHoyEsCambioHorario ? "Cambiar horario de hoy" : "Sí trabaja hoy"}
            </DialogTitle>
            <DialogDescription>
              {siTrabajaHoyEmpleado
                ? `Define el horario de ${siTrabajaHoyEmpleado.nombre} ${siTrabajaHoyEmpleado.apellido} para este día.${
                    siTrabajaHoyEsCambioHorario ? " Fuera de este horario la agenda queda cerrada." : ""
                  }`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <div className="space-y-2">
              <Label htmlFor="si-trabaja-inicio">Hora inicio</Label>
              <Input
                id="si-trabaja-inicio"
                type="time"
                value={siTrabajaHoraInicio}
                onChange={(e) => setSiTrabajaHoraInicio(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="si-trabaja-fin">Hora fin</Label>
              <Input
                id="si-trabaja-fin"
                type="time"
                value={siTrabajaHoraFin}
                onChange={(e) => setSiTrabajaHoraFin(e.target.value)}
              />
            </div>
          </div>
          {citasFueraDelNuevoHorario > 0 && (
            <p className="flex items-start gap-1.5 rounded-md border border-orange-200 bg-orange-50 px-2 py-1.5 text-xs text-orange-700 dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {citasFueraDelNuevoHorario === 1
                  ? "1 cita de esta empleada queda fuera del nuevo horario."
                  : `${citasFueraDelNuevoHorario} citas de esta empleada quedan fuera del nuevo horario.`}{" "}
                No se mueven ni se cancelan; solo se marcarán con advertencia.
              </span>
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSiTrabajaHoyEmpleado(null)
                setSiTrabajaHoyBloqueAEliminarId(null)
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={guardandoSiTrabaja || !siTrabajaHoyEmpleado}
              onClick={() => {
                if (!siTrabajaHoyEmpleado) return
                if (!siTrabajaHoraInicio || !siTrabajaHoraFin || siTrabajaHoraFin <= siTrabajaHoraInicio) {
                  toast.error("Revisa hora inicio y fin")
                  return
                }
                void (async () => {
                  setGuardandoSiTrabaja(true)
                  try {
                    const bloqueId = siTrabajaHoyBloqueAEliminarId
                    // Primero persistir borrado del bloque (si aplica) sin pintar,
                    // luego upsert de excepción; un solo tick recarga todo.
                    if (bloqueId && selectedDate) {
                      const siguiente = bloquesAgenda.filter((b) => b.id !== bloqueId)
                      const okBloques = await guardarBloquesSinCommitLocal(selectedDate, siguiente)
                      if (!okBloques) return
                    }
                    const res = await upsertExcepcionHorario({
                      empleadoId: siTrabajaHoyEmpleado.id,
                      fecha: fechaDatosAgenda,
                      trabaja: true,
                      horaInicio: siTrabajaHoraInicio,
                      horaFin: siTrabajaHoraFin,
                      nota: excepcionesPorEmpleado[siTrabajaHoyEmpleado.id]?.nota ?? null,
                    })
                    if (!res.success) {
                      toast.error(res.error || "No se pudo guardar")
                      return
                    }
                    toast.success(
                      bloqueId
                        ? "Día de descanso quitado y excepción guardada"
                        : siTrabajaHoyEsCambioHorario
                          ? "Horario de hoy actualizado"
                          : "Excepción guardada",
                    )
                    setSiTrabajaHoyEmpleado(null)
                    setSiTrabajaHoyBloqueAEliminarId(null)
                    setEmpleadosAgendaTick((t) => t + 1)
                  } finally {
                    setGuardandoSiTrabaja(false)
                  }
                })()
              }}
            >
              {guardandoSiTrabaja ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Guardando...
                </>
              ) : (
                "Guardar"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!cambiarDescansoEmpleado}
        onOpenChange={(open) => {
          if (!open && !guardandoCambioDescanso) setCambiarDescansoEmpleado(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cambiar día de descanso</DialogTitle>
            <DialogDescription>
              {cambiarDescansoEmpleado
                ? `Elige la nueva fecha de descanso de ${cambiarDescansoEmpleado.empleado.nombre} ${cambiarDescansoEmpleado.empleado.apellido}.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-2">
              <Label htmlFor="cambiar-descanso-fecha">Nueva fecha de descanso</Label>
              <Input
                id="cambiar-descanso-fecha"
                type="date"
                value={cambiarDescansoFecha}
                onChange={(e) => setCambiarDescansoFecha(e.target.value)}
              />
              {cambiarDescansoFecha && cambiarDescansoFecha === fechaDatosAgenda && (
                <p className="text-xs text-destructive">La nueva fecha debe ser distinta de hoy.</p>
              )}
              {cambiarDescansoCitas &&
                cambiarDescansoCitas.fecha === cambiarDescansoFecha &&
                (cambiarDescansoCitas.loading ? (
                  <p className="text-xs text-muted-foreground">Revisando citas de esa fecha…</p>
                ) : cambiarDescansoCitas.count === null ? (
                  <p className="text-xs text-muted-foreground">
                    No se pudieron consultar las citas de esa fecha.
                  </p>
                ) : cambiarDescansoCitas.count > 0 ? (
                  <p className="flex items-start gap-1.5 rounded-md border border-orange-200 bg-orange-50 px-2 py-1.5 text-xs text-orange-700 dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-300">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Esa fecha ya tiene {cambiarDescansoCitas.count}{" "}
                      {cambiarDescansoCitas.count === 1 ? "cita" : "citas"} de esta empleada. No se
                      cancelan ni se mueven; tendrás que reubicarlas.
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">Esa fecha no tiene citas de esta empleada.</p>
                ))}
            </div>
            {cambiarDescansoEmpleado?.hoyEsDescanso && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs text-muted-foreground">
                  Hoy era su descanso: trabajará hoy en este horario.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="cambiar-descanso-inicio">Hora inicio (hoy)</Label>
                    <Input
                      id="cambiar-descanso-inicio"
                      type="time"
                      value={cambiarDescansoHoraInicio}
                      onChange={(e) => setCambiarDescansoHoraInicio(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="cambiar-descanso-fin">Hora fin (hoy)</Label>
                    <Input
                      id="cambiar-descanso-fin"
                      type="time"
                      value={cambiarDescansoHoraFin}
                      onChange={(e) => setCambiarDescansoHoraFin(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={guardandoCambioDescanso}
              onClick={() => setCambiarDescansoEmpleado(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={
                guardandoCambioDescanso ||
                !cambiarDescansoFecha ||
                cambiarDescansoFecha === fechaDatosAgenda
              }
              onClick={() => void guardarCambioDiaDescanso()}
            >
              {guardandoCambioDescanso ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Guardando...
                </>
              ) : (
                "Guardar"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!notaExcepcionEmpleado}
        onOpenChange={(open) => {
          if (!open) setNotaExcepcionEmpleado(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar nota</DialogTitle>
            <DialogDescription>
              Nota del día de descanso
              {notaExcepcionEmpleado
                ? ` de ${notaExcepcionEmpleado.nombre} ${notaExcepcionEmpleado.apellido}`
                : ""}
              .
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={notaExcepcionTexto}
            onChange={(e) => setNotaExcepcionTexto(e.target.value.slice(0, 200))}
            placeholder="Nota opcional"
            rows={3}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setNotaExcepcionEmpleado(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={guardandoNotaExcepcion || !notaExcepcionEmpleado}
              onClick={() => {
                if (!notaExcepcionEmpleado) return
                void (async () => {
                  setGuardandoNotaExcepcion(true)
                  try {
                    const res = await upsertExcepcionHorario({
                      empleadoId: notaExcepcionEmpleado.id,
                      fecha: fechaDatosAgenda,
                      trabaja: false,
                      nota: notaExcepcionTexto,
                    })
                    if (!res.success) {
                      toast.error(res.error || "No se pudo guardar la nota")
                      return
                    }
                    toast.success("Nota guardada")
                    setNotaExcepcionEmpleado(null)
                    setEmpleadosAgendaTick((t) => t + 1)
                  } finally {
                    setGuardandoNotaExcepcion(false)
                  }
                })()
              }}
            >
              {guardandoNotaExcepcion ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Guardando...
                </>
              ) : (
                "Guardar"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <NuevaCitaDialog
        open={dialogOpen}
        onOpenChange={async (open) => {
          setDialogOpen(open)
          if (!open) {
            setSelectedSlot(null)
            await new Promise(resolve => setTimeout(resolve, 300))
            await handleCitaCreated()
          }
        }}
        selectedDate={selectedDate}
        selectedTime={selectedSlot?.time}
        selectedEmpleadoId={selectedSlot?.empleadoId}
        sucursalId={selectedSucursal}
        onRegistrarBloqueAgenda={handleRegistrarBloqueAgenda}
      />

      <EditarCitaDialog
        open={isEditDialogOpen}
        onOpenChange={(open) => {
          setIsEditDialogOpen(open)
          if (!open) setEditingCita(null)
        }}
        cita={editingCita}
        sucursalId={selectedSucursal}
        onCitaUpdated={handleCitaCreated}
      />

      <AgregarServicioCitaDialog
        open={isAgregarServicioOpen && !!citaParaAgregarServicio}
        onOpenChange={(open) => {
          setIsAgregarServicioOpen(open)
          if (!open) setCitaParaAgregarServicio(null)
        }}
        citaBase={citaParaAgregarServicio}
        sucursalId={selectedSucursal}
        fecha={selectedDate}
        citasExistentes={citas}
        onSuccess={handleCitaCreated}
      />

      <CajaDialog
        open={isCajaOpen}
        onOpenChange={(open) => {
          setIsCajaOpen(open)
          if (!open) setCajaCita(null)
        }}
        cita={cajaCita}
        onPagoCobrado={handleCitaCreated}
      />

      {/* Dialog edición de duración */}
      <Dialog
        open={isDuracionDialogOpen}
        onOpenChange={(open) => {
          setIsDuracionDialogOpen(open)
          if (!open) setEditingDuracionCita(null)
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Timer className="h-4 w-4" />
              Editar duración
            </DialogTitle>
            <DialogDescription>
              {editingDuracionCita && (
                <>
                  <span className="font-medium">{editingDuracionCita.clienteNombre}</span>
                  {" — "}{editingDuracionCita.servicioNombre}
                  <br />
                  <span className="text-xs">Hora inicio: {formatHora12(editingDuracionCita.horaInicio.substring(0, 5))}</span>
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Duración (minutos)</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={5}
                  max={480}
                  step={5}
                  value={nuevaDuracion}
                  onChange={(e) => setNuevaDuracion(Number(e.target.value))}
                  className="w-28"
                />
                <span className="text-sm text-muted-foreground">
                  = {Math.floor(nuevaDuracion / 60) > 0 && `${Math.floor(nuevaDuracion / 60)}h `}
                  {nuevaDuracion % 60 > 0 && `${nuevaDuracion % 60}min`}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {[30, 45, 60, 90, 120].map((min) => (
                <Button
                  key={min}
                  size="sm"
                  variant={nuevaDuracion === min ? "default" : "outline"}
                  onClick={() => setNuevaDuracion(min)}
                >
                  {min < 60 ? `${min}min` : `${min / 60}h`}
                </Button>
              ))}
            </div>
            {editingDuracionCita && (
              <p className="text-xs text-muted-foreground">
                Nueva hora fin:{" "}
                <span className="font-medium text-foreground">
                  {(() => {
                    const [h, m] = editingDuracionCita.horaInicio.substring(0, 5).split(":").map(Number)
                    const total = h * 60 + m + nuevaDuracion
                    return formatHora12(
                      `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`,
                    )
                  })()}
                </span>
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button variant="outline" onClick={() => setIsDuracionDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleGuardarDuracion} disabled={isSavingDuracion || nuevaDuracion < 5}>
              {isSavingDuracion ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Guardar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Dialog editar ausencia (desde agenda o lista del día) ───── */}
      <Dialog
        open={!!ausenciaEditando}
        onOpenChange={(open) => {
          if (!open) setAusenciaEditando(null)
        }}
      >
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Edit className="h-4 w-4" />
              Editar ausencia
            </DialogTitle>
            <DialogDescription>
              Cambia tipo, fechas, horario y estatus. La agenda se actualiza al guardar o eliminar.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1 col-span-2">
                <Label className="text-xs">Empleada *</Label>
                <Select
                  value={formEditAusencia.empleadoId}
                  onValueChange={(v) => setFormEditAusencia((p) => ({ ...p, empleadoId: v }))}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Seleccionar..." />
                  </SelectTrigger>
                  <SelectContent>
                    {empleadosSucursal.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.nombre} {e.apellido}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 col-span-2">
                <Label className="text-xs">Tipo *</Label>
                <Select
                  value={formEditAusencia.tipo}
                  onValueChange={(v) => setFormEditAusencia((p) => ({ ...p, tipo: v as TipoAusencia }))}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(TIPO_AUSENCIA_LABELS) as TipoAusencia[]).map((t) => (
                      <SelectItem key={t} value={t}>
                        {TIPO_AUSENCIA_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Fecha inicio *</Label>
                <Input
                  type="date"
                  value={formEditAusencia.fechaInicio}
                  onChange={(e) => {
                    const v = e.target.value
                    setFormEditAusencia((p) => ({
                      ...p,
                      fechaInicio: v,
                      fechaFin: v > p.fechaFin ? v : p.fechaFin,
                    }))
                  }}
                  className="h-9"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Fecha fin *</Label>
                <Input
                  type="date"
                  min={formEditAusencia.fechaInicio}
                  value={formEditAusencia.fechaFin}
                  onChange={(e) => setFormEditAusencia((p) => ({ ...p, fechaFin: e.target.value }))}
                  className="h-9"
                />
              </div>

              <div className="space-y-1 col-span-2">
                <Label className="text-xs">Estatus</Label>
                <Select
                  value={formEditAusencia.estatus}
                  onValueChange={(v) => setFormEditAusencia((p) => ({ ...p, estatus: v as EstatusAusencia }))}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(ESTATUS_AUSENCIA_LABELS) as EstatusAusencia[]).map((s) => (
                      <SelectItem key={s} value={s}>
                        {ESTATUS_AUSENCIA_LABELS[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex gap-2 col-span-2">
                <button
                  type="button"
                  onClick={() => setFormEditAusencia((p) => ({ ...p, diaCompleto: true }))}
                  className={cn(
                    "flex-1 h-8 text-xs rounded border font-medium transition-colors",
                    formEditAusencia.diaCompleto
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground border-border hover:bg-muted",
                  )}
                >
                  Día completo
                </button>
                <button
                  type="button"
                  onClick={() => setFormEditAusencia((p) => ({ ...p, diaCompleto: false }))}
                  className={cn(
                    "flex-1 h-8 text-xs rounded border font-medium transition-colors",
                    !formEditAusencia.diaCompleto
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground border-border hover:bg-muted",
                  )}
                >
                  Rango de horas
                </button>
              </div>

              {!formEditAusencia.diaCompleto && (
                <div className="grid grid-cols-2 gap-3 col-span-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Hora inicio</Label>
                    <Select
                      value={formEditAusencia.horaInicio}
                      onValueChange={(v) => setFormEditAusencia((p) => ({ ...p, horaInicio: v }))}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-52">
                        {Array.from({ length: 21 }, (_, i) => {
                          const h = Math.floor(i / 2) + 10
                          const m = i % 2 === 0 ? "00" : "30"
                          const val = `${String(h).padStart(2, "0")}:${m}`
                          return (
                            <SelectItem key={val} value={val}>
                              {formatHora12(val)}
                            </SelectItem>
                          )
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Hora fin</Label>
                    <Select
                      value={formEditAusencia.horaFin}
                      onValueChange={(v) => setFormEditAusencia((p) => ({ ...p, horaFin: v }))}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-52">
                        {Array.from({ length: 21 }, (_, i) => {
                          const h = Math.floor(i / 2) + 10
                          const m = i % 2 === 0 ? "00" : "30"
                          const val = `${String(h).padStart(2, "0")}:${m}`
                          return (
                            <SelectItem key={val} value={val}>
                              {formatHora12(val)}
                            </SelectItem>
                          )
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <div className="space-y-1 col-span-2">
                <Label className="text-xs">Motivo (opcional)</Label>
                <Input
                  className="h-9 text-sm"
                  placeholder="Ej. cita médica..."
                  value={formEditAusencia.motivo}
                  onChange={(e) => setFormEditAusencia((p) => ({ ...p, motivo: e.target.value }))}
                />
              </div>

              {formEditAusencia.estatus === "rechazada" && (
                <div className="space-y-1 col-span-2">
                  <Label className="text-xs">Motivo del rechazo *</Label>
                  <Textarea
                    rows={2}
                    className="text-sm resize-none"
                    placeholder="Motivo..."
                    value={formEditAusencia.motivoRechazo}
                    onChange={(e) => setFormEditAusencia((p) => ({ ...p, motivoRechazo: e.target.value }))}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap justify-between gap-2 pt-2 border-t">
            <Button
              variant="destructive"
              type="button"
              size="sm"
              disabled={!ausenciaEditando || isSavingAusenciaEdit}
              onClick={() => ausenciaEditando && void handleEliminarAusenciaConf(ausenciaEditando.id)}
            >
              Eliminar
            </Button>
            <div className="flex gap-2 ml-auto">
              <Button variant="outline" size="sm" type="button" onClick={() => setAusenciaEditando(null)}>
                Cancelar
              </Button>
              <Button size="sm" type="button" disabled={isSavingAusenciaEdit} onClick={() => void handleGuardarAusenciaEditada()}>
                {isSavingAusenciaEdit ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                Guardar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Dialog Ausencias del día ──────────────────────────────────── */}
      <Dialog open={isAusenciasOpen} onOpenChange={(v) => { setIsAusenciasOpen(v); if (!v) { setRechazandoAusenciaId(null); setMotivoRechazoAusencia('') } }}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0">
          <DialogHeader className="px-6 pt-5 pb-3 border-b flex-shrink-0">
            <DialogTitle className="flex items-center gap-2">
              <UserX className="h-4 w-4" />
              Ausencias — {selectedDate.split('-').reverse().join('/')}
            </DialogTitle>
            <DialogDescription>
              Registra y gestiona faltas, permisos e incapacidades del día
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto">
            {/* Formulario rápido de registro */}
            <div className="px-6 py-4 bg-muted/30 border-b space-y-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Registrar ausencia</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Empleada *</Label>
                  <Select value={ausenciaForm.empleadoId} onValueChange={(v) => setAusenciaForm(p => ({ ...p, empleadoId: v }))}>
                    <SelectTrigger className="h-8 text-sm">
                      <SelectValue placeholder="Seleccionar..." />
                    </SelectTrigger>
                    <SelectContent>
                      {empleadosSucursal.map(e => (
                        <SelectItem key={e.id} value={e.id}>{e.nombre} {e.apellido}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Tipo *</Label>
                  <Select value={ausenciaForm.tipo} onValueChange={(v) => setAusenciaForm(p => ({ ...p, tipo: v as TipoAusencia }))}>
                    <SelectTrigger className="h-8 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(TIPO_AUSENCIA_LABELS) as TipoAusencia[]).map(t => (
                        <SelectItem key={t} value={t}>{TIPO_AUSENCIA_LABELS[t]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {/* Motivo */}
              <div className="space-y-1">
                <Label className="text-xs">Motivo (opcional)</Label>
                <Input className="h-8 text-sm" placeholder="Ej. cita médica, familiar..."
                  value={ausenciaForm.motivo} onChange={e => setAusenciaForm(p => ({ ...p, motivo: e.target.value }))} />
              </div>

              {/* Toggle día completo / rango de horas */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAusenciaForm(p => ({ ...p, diaCompleto: true }))}
                  className={cn(
                    "flex-1 h-8 text-xs rounded border font-medium transition-colors",
                    ausenciaForm.diaCompleto
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground border-border hover:bg-muted"
                  )}
                >
                  Día completo
                </button>
                <button
                  type="button"
                  onClick={() => setAusenciaForm(p => ({ ...p, diaCompleto: false }))}
                  className={cn(
                    "flex-1 h-8 text-xs rounded border font-medium transition-colors",
                    !ausenciaForm.diaCompleto
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground border-border hover:bg-muted"
                  )}
                >
                  Rango de horas
                </button>
              </div>

              {/* Selectores de hora (sólo en modo parcial) */}
              {!ausenciaForm.diaCompleto && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Hora inicio</Label>
                    <Select value={ausenciaForm.horaInicio} onValueChange={(v) => setAusenciaForm(p => ({ ...p, horaInicio: v }))}>
                      <SelectTrigger className="h-8 text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-52">
                        {Array.from({ length: 21 }, (_, i) => {
                          const h = Math.floor(i / 2) + 10
                          const m = i % 2 === 0 ? '00' : '30'
                          const val = `${String(h).padStart(2, '0')}:${m}`
                          return <SelectItem key={val} value={val}>{formatHora12(val)}</SelectItem>
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Hora fin</Label>
                    <Select value={ausenciaForm.horaFin} onValueChange={(v) => setAusenciaForm(p => ({ ...p, horaFin: v }))}>
                      <SelectTrigger className="h-8 text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-52">
                        {Array.from({ length: 21 }, (_, i) => {
                          const h = Math.floor(i / 2) + 10
                          const m = i % 2 === 0 ? '00' : '30'
                          const val = `${String(h).padStart(2, '0')}:${m}`
                          return <SelectItem key={val} value={val}>{formatHora12(val)}</SelectItem>
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <Button size="sm" onClick={handleCrearAusencia} disabled={isSavingAusencia} className="h-8">
                  {isSavingAusencia ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Plus className="h-3.5 w-3.5 mr-1" />}
                  Registrar
                </Button>
              </div>
            </div>

            {/* Lista de ausencias del día */}
            <div className="px-6 py-4 space-y-3">
              {isLoadingAusencias ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : ausencias.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <UserX className="h-8 w-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Sin ausencias registradas para este día</p>
                </div>
              ) : (
                ausencias.map(a => (
                  <div key={a.id} className="rounded-lg border bg-card p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-semibold">{a.empleadoNombre}</p>
                          <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium", TIPO_AUSENCIA_COLORS[a.tipo])}>
                            {TIPO_AUSENCIA_LABELS[a.tipo]}
                          </span>
                          <Badge className={cn("text-xs border", ESTATUS_AUSENCIA_COLORS[a.estatus])}>
                            {ESTATUS_AUSENCIA_LABELS[a.estatus]}
                          </Badge>
                        </div>
                        {a.motivo && <p className="text-xs text-muted-foreground mt-0.5">{a.motivo}</p>}
                        {a.duracionHoras != null && (
                          <p className="text-xs text-muted-foreground">{a.duracionHoras}h de ausencia</p>
                        )}
                        {a.aprobadoPor && (
                          <p className="text-xs text-muted-foreground">
                            {a.estatus === 'aprobada' ? 'Aprobada' : 'Rechazada'} por {a.aprobadoPor}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="outline" size="sm" className="h-7 w-7 p-0" aria-label="Más opciones">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="z-[250]">
                            <DropdownMenuItem onSelect={() => setAusenciaEditando(a)}>
                              <Edit className="h-4 w-4 mr-2" />
                              Editar
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onSelect={() => void handleEliminarAusenciaConf(a.id)}
                            >
                              <X className="h-4 w-4 mr-2" />
                              Eliminar
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                        {a.estatus === "pendiente" && isAdmin && (
                          <div className="flex gap-1 shrink-0 flex-wrap justify-end">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs text-green-700 border-green-300 hover:bg-green-50"
                              onClick={() => handleAprobarAusencia(a.id)}
                            >
                              <CheckCircle className="h-3 w-3 mr-1" />
                              Aprobar
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs text-red-700 border-red-300 hover:bg-red-50"
                              onClick={() => setRechazandoAusenciaId(a.id)}
                            >
                              <XCircle className="h-3 w-3 mr-1" />
                              Rechazar
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                    {/* Formulario inline de rechazo */}
                    {rechazandoAusenciaId === a.id && (
                      <div className="mt-2 space-y-2 border-t pt-2">
                        <Textarea rows={2} placeholder="Motivo del rechazo..."
                          className="text-sm"
                          value={motivoRechazoAusencia}
                          onChange={e => setMotivoRechazoAusencia(e.target.value)} />
                        <div className="flex gap-2 justify-end">
                          <Button size="sm" variant="ghost" className="h-7 text-xs"
                            onClick={() => { setRechazandoAusenciaId(null); setMotivoRechazoAusencia('') }}>
                            Cancelar
                          </Button>
                          <Button size="sm" variant="destructive" className="h-7 text-xs"
                            onClick={() => handleRechazarAusencia(a.id)}>
                            Confirmar rechazo
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="px-6 py-3 border-t flex-shrink-0 flex justify-end">
            <Button variant="outline" size="sm" onClick={() => setIsAusenciasOpen(false)}>
              Cerrar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Sheet detalle de cita ── */}
      <Sheet open={!!detalleCita} onOpenChange={(o) => { if (!o) setDetalleCita(null) }}>
        <SheetContent side="right" className="w-[380px] sm:max-w-none p-0 flex flex-col gap-0 overflow-hidden">
          {detalleCita && (() => {
            const estadoUI = getEstadoUI(detalleCita)
            const cardStyle = ESTADO_CARD[estadoUI] ?? ESTADO_CARD["pendiente"]
            const estadoLabel = ESTADOS.find(e => e.value === estadoUI)?.label ?? estadoUI
            const estadoColor = ESTADOS.find(e => e.value === estadoUI)?.color ?? "bg-gray-400"
            const fecha = detalleCita.fecha
              ? new Date(detalleCita.fecha + "T12:00:00").toLocaleDateString("es-MX", { weekday: "long", year: "numeric", month: "long", day: "numeric" })
              : "—"
            return (
              <>
                {/* Cabecera con color del estado */}
                <div className={cn("px-5 pt-5 pb-4", cardStyle.bg)}>
                  <div className={cn("h-1 w-full rounded-full mb-4", cardStyle.bar)} />
                  <SheetHeader className="p-0 space-y-1">
                    <SheetTitle className="text-base font-bold leading-tight">{detalleCita.clienteNombre}{detalleCita.clienteEmbajadora && " ⭐"}{detalleCita.clienteVetado && " 🚫"}{detalleCita.clienteProblematico && " ⚠️"}</SheetTitle>
                    {detalleCita.clienteEmbajadora && (
                      <span className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-amber-500">
                        ⭐ Embajadora
                      </span>
                    )}
                    {detalleCita.clienteVetado && (
                      <span className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-red-600">
                        🚫 Vetada
                      </span>
                    )}
                    {detalleCita.clienteProblematico && (
                      <span className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-orange-500">
                        ⚠️ Problemática
                      </span>
                    )}
                    <p className="text-sm text-muted-foreground">{detalleCita.servicioNombre}</p>
                  </SheetHeader>
                  <div className="mt-3 flex items-center gap-2">
                    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full text-white", estadoColor)}>
                      <span className="h-1.5 w-1.5 rounded-full bg-white/70" />
                      {estadoLabel}
                    </span>
                    {detalleCita.pagado && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-green-100 text-green-700 border border-green-300">
                        <CheckCircle className="h-3 w-3" /> Pagado
                      </span>
                    )}
                  </div>
                </div>

                <Separator />

                {/* Datos */}
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-0.5">
                      <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-wide">Fecha</p>
                      <p className="text-sm font-semibold capitalize">{fecha}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-wide">Horario</p>
                      <p className="text-sm font-semibold">{formatHora12(detalleCita.horaInicio.substring(0, 5))} – {formatHora12(detalleCita.horaFin.substring(0, 5))}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-wide">Duración</p>
                      <p className="text-sm font-semibold">{detalleCita.duracion} min</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-wide">Precio</p>
                      <p className="text-sm font-semibold">${detalleCita.precio}</p>
                    </div>
                  </div>

                  <Separator />

                  <div className="space-y-0.5">
                    <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-wide">Empleada</p>
                    <p className="text-sm font-semibold">{detalleCita.empleadoNombre}</p>
                  </div>

                  {/* Notas de la cita */}
                  {detalleCita.notas && (
                    <>
                      <Separator />
                      <div className="space-y-1">
                        <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-wide flex items-center gap-1">
                          <FileText className="h-3 w-3" /> Notas de la cita
                        </p>
                        <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">{detalleCita.notas}</p>
                      </div>
                    </>
                  )}

                  {/* Información del cliente */}
                  <Separator />
                  <div className="space-y-3">
                    <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-wide flex items-center gap-1">
                      <UserIcon className="h-3 w-3" /> Ficha del cliente
                    </p>

                    {loadingDetalleCliente ? (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span className="text-xs">Cargando...</span>
                      </div>
                    ) : detalleCliente ? (
                      <div className="space-y-2.5">
                        {/* Contacto */}
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          {detalleCliente.telefono && (
                            <div>
                              <p className="text-[10px] text-muted-foreground">Teléfono</p>
                              <p className="font-medium text-xs">{detalleCliente.telefono}</p>
                            </div>
                          )}
                          {detalleCliente.email && (
                            <div>
                              <p className="text-[10px] text-muted-foreground">Email</p>
                              <p className="font-medium text-xs truncate">{detalleCliente.email}</p>
                            </div>
                          )}
                          <div>
                            <p className="text-[10px] text-muted-foreground">Visitas</p>
                            <p className="font-medium text-xs">{detalleCliente.totalVisitas}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-muted-foreground">Total gastado</p>
                            <p className="font-medium text-xs">${detalleCliente.totalGastado.toLocaleString('es-MX')}</p>
                          </div>
                        </div>

                        {/* Alergias */}
                        {detalleCliente.alergias && detalleCliente.alergias.length > 0 && (
                          <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 space-y-1">
                            <p className="text-[10px] font-semibold text-red-700 uppercase tracking-wide flex items-center gap-1">
                              <AlertTriangle className="h-3 w-3" /> Alergias
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {detalleCliente.alergias.map((a, i) => (
                                <span key={i} className="text-[11px] bg-red-100 text-red-700 border border-red-200 rounded px-1.5 py-0.5">{a}</span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Preferencias */}
                        {detalleCliente.preferencias && detalleCliente.preferencias.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide">Preferencias</p>
                            <div className="flex flex-wrap gap-1">
                              {detalleCliente.preferencias.map((p, i) => (
                                <span key={i} className="text-[11px] bg-blue-50 text-blue-700 border border-blue-200 rounded px-1.5 py-0.5">{p}</span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Notas del cliente */}
                        {detalleCliente.notas && (
                          <div className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 space-y-1">
                            <p className="text-[10px] font-semibold text-amber-700 uppercase tracking-wide flex items-center gap-1">
                              <FileText className="h-3 w-3" /> Notas del cliente
                            </p>
                            <p className="text-xs text-amber-900 whitespace-pre-wrap leading-relaxed">{detalleCliente.notas}</p>
                          </div>
                        )}

                        {!detalleCliente.notas && (!detalleCliente.alergias || detalleCliente.alergias.length === 0) && (!detalleCliente.preferencias || detalleCliente.preferencias.length === 0) && (
                          <p className="text-xs text-muted-foreground italic">Sin notas ni preferencias registradas</p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground italic">No se encontró la ficha del cliente</p>
                    )}
                  </div>

                  {/* Log de auditoría */}
                  {(detalleCita.createdAt || detalleCita.creadoPor || detalleCita.modificadoPor) && (
                    <>
                      <Separator />
                      <div className="space-y-2">
                        <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-wide flex items-center gap-1">
                          <History className="h-3 w-3" /> Registro
                        </p>
                        <div className="rounded-md bg-slate-50 border border-slate-200 px-3 py-2.5 space-y-2 text-xs">

                          {/* Creación */}
                          <div className="space-y-1">
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Creación</p>
                            {detalleCita.creadoPor ? (
                              <div className="flex items-center gap-2">
                                <UserIcon className="h-3 w-3 text-slate-400 shrink-0" />
                                <span className="font-semibold text-slate-700">{detalleCita.creadoPor}</span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <UserIcon className="h-3 w-3 text-slate-300 shrink-0" />
                                <span className="text-slate-400 italic">Usuario no registrado</span>
                              </div>
                            )}
                            {detalleCita.createdAt && (
                              <div className="flex items-center gap-2">
                                <Clock className="h-3 w-3 text-slate-400 shrink-0" />
                                <span className="text-slate-600">
                                  {new Date(detalleCita.createdAt).toLocaleDateString("es-MX", {
                                    day: "numeric", month: "short", year: "numeric",
                                  })}{" · "}
                                  {new Date(detalleCita.createdAt).toLocaleTimeString("es-MX", {
                                    hour: "2-digit", minute: "2-digit",
                                  })}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Última modificación (solo si existe y difiere de creación) */}
                          {detalleCita.updatedAt && detalleCita.createdAt &&
                            detalleCita.updatedAt !== detalleCita.createdAt && (
                            <>
                              <div className="border-t border-slate-200" />
                              <div className="space-y-1">
                                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Última modificación</p>
                                {detalleCita.modificadoPor ? (
                                  <div className="flex items-center gap-2">
                                    <UserIcon className="h-3 w-3 text-slate-400 shrink-0" />
                                    <span className="font-semibold text-slate-700">{detalleCita.modificadoPor}</span>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <UserIcon className="h-3 w-3 text-slate-300 shrink-0" />
                                    <span className="text-slate-400 italic">Usuario no registrado</span>
                                  </div>
                                )}
                                <div className="flex items-center gap-2">
                                  <Clock className="h-3 w-3 text-slate-400 shrink-0" />
                                  <span className="text-slate-600">
                                    {new Date(detalleCita.updatedAt).toLocaleDateString("es-MX", {
                                      day: "numeric", month: "short", year: "numeric",
                                    })}{" · "}
                                    {new Date(detalleCita.updatedAt).toLocaleTimeString("es-MX", {
                                      hour: "2-digit", minute: "2-digit",
                                    })}
                                  </span>
                                </div>
                              </div>
                            </>
                          )}

                        </div>
                      </div>
                    </>
                  )}
                </div>

                <Separator />

                {/* Acciones */}
                <div className="px-5 py-4 flex flex-col gap-2">
                  <Button
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                    onClick={() => {
                      setCajaCita(detalleCita)
                      setIsCajaOpen(true)
                      setDetalleCita(null)
                    }}
                  >
                    <ShoppingBag className="h-4 w-4" />
                    Ir a Caja
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full gap-1.5"
                    onClick={() => {
                      setEditingCita(detalleCita)
                      setIsEditDialogOpen(true)
                      setDetalleCita(null)
                    }}
                  >
                    <Edit className="h-4 w-4" />
                    Editar Cita
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full gap-1.5"
                    onClick={() => {
                      setEditingDuracionCita(detalleCita)
                      setNuevaDuracion(detalleCita.duracion)
                      setIsDuracionDialogOpen(true)
                      setDetalleCita(null)
                    }}
                  >
                    <Timer className="h-4 w-4" />
                    Editar Duración
                  </Button>
                </div>
              </>
            )
          })()}
        </SheetContent>
      </Sheet>

      <Dialog
        open={!!cambiarSucursalEmpleado}
        onOpenChange={(open) => {
          if (!open) setCambiarSucursalEmpleado(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cambiar sucursal para este día</DialogTitle>
            <DialogDescription>
              {formatDate(selectedDate)} · Solo afecta este día en la agenda; la sucursal base del perfil no cambia.
              Si eliges la sucursal base de la empleada, se quita la asignación especial.
            </DialogDescription>
          </DialogHeader>
          {cambiarSucursalEmpleado && (
            <div className="space-y-4 py-2">
              <p className="text-sm font-medium">
                {cambiarSucursalEmpleado.nombre} {cambiarSucursalEmpleado.apellido}
              </p>
              <p className="text-xs text-muted-foreground">
                Sucursal base:{" "}
                <strong>
                  {sucursales.find((s) => s.id === cambiarSucursalEmpleado.sucursalId)?.nombre ?? "—"}
                </strong>
              </p>
              <div className="space-y-2">
                <Label>Sucursal para este día</Label>
                <Select value={cambiarSucursalDestinoId} onValueChange={setCambiarSucursalDestinoId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar sucursal" />
                  </SelectTrigger>
                  <SelectContent>
                    {sucursales.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" type="button" onClick={() => setCambiarSucursalEmpleado(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={guardandoCambioSucursal || !cambiarSucursalDestinoId}
              onClick={() => void confirmarCambioSucursalDia()}
            >
              {guardandoCambioSucursal ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/**
 * Horario semanal por empleada + excepciones por fecha.
 * Activo solo cuando la sucursal tiene usar_horario_semanal = true.
 */

import type { RealtimeChannel } from "@supabase/supabase-js"
import { supabase } from "@/lib/supabase/client"

/** Subconjunto de AsignacionSucursalDiaInfo para no crear ciclo con empleado-sucursal-dia. */
export type AsignacionHorarioDia = {
  horaInicio: string | null
  horaFin: string | null
}

export interface HorarioSemanalDia {
  diaSemana: number // 0=Dom … 6=Sáb
  trabaja: boolean
  horaInicio: string | null
  horaFin: string | null
}

/** Override puntual por (empleado_id, fecha). Aplica en cualquier sucursal ese día. */
export interface HorarioExcepcionDia {
  empleadoId: string
  fecha: string
  trabaja: boolean
  horaInicio: string | null
  horaFin: string | null
  nota: string | null
}

export type FuenteHorarioEfectivo = "asignacion_parcial" | "excepcion" | "semanal" | "base"

export interface HorarioEfectivo {
  horaInicio: string
  horaFin: string
  trabaja: boolean
  /** true cuando la fuente efectiva dice descanso ese día (semanal o excepción). */
  esDescansoSemanal: boolean
  fuente: FuenteHorarioEfectivo
}

/** Normaliza "09:00:00" / "9:00" → "09:00". */
export function normalizarHoraHHMM(hora: string | null | undefined): string | null {
  if (hora == null) return null
  const s = String(hora).trim()
  if (!s) return null
  const parts = s.split(":")
  if (parts.length < 2) return null
  const h = parts[0].padStart(2, "0")
  const m = parts[1].padStart(2, "0").substring(0, 2)
  return `${h}:${m}`
}

export function diaSemanaFromFecha(fecha: string): number {
  return new Date(fecha + "T12:00:00").getDay()
}

function mapRow(row: {
  dia_semana: number
  trabaja: boolean
  hora_inicio: string | null
  hora_fin: string | null
}): HorarioSemanalDia {
  return {
    diaSemana: row.dia_semana,
    trabaja: row.trabaja !== false,
    horaInicio: normalizarHoraHHMM(row.hora_inicio),
    horaFin: normalizarHoraHHMM(row.hora_fin),
  }
}

function mapExcepcion(row: {
  empleado_id: string
  fecha: string
  trabaja: boolean
  hora_inicio: string | null
  hora_fin: string | null
  nota: string | null
}): HorarioExcepcionDia {
  return {
    empleadoId: row.empleado_id,
    fecha: String(row.fecha).split("T")[0],
    trabaja: row.trabaja !== false,
    horaInicio: normalizarHoraHHMM(row.hora_inicio),
    horaFin: normalizarHoraHHMM(row.hora_fin),
    nota: row.nota?.trim() ? row.nota.trim() : null,
  }
}

/** Filas semanales de varias empleadas → Map<empleadoId, Map<diaSemana, fila>> */
export async function getHorariosSemanalesByEmpleadoIds(
  empleadoIds: string[],
): Promise<Map<string, Map<number, HorarioSemanalDia>>> {
  const result = new Map<string, Map<number, HorarioSemanalDia>>()
  if (empleadoIds.length === 0) return result
  try {
    const { data, error } = await supabase
      .from("empleado_horario_semanal")
      .select("empleado_id, dia_semana, trabaja, hora_inicio, hora_fin")
      .in("empleado_id", empleadoIds)

    if (error || !data) return result

    for (const row of data as {
      empleado_id: string
      dia_semana: number
      trabaja: boolean
      hora_inicio: string | null
      hora_fin: string | null
    }[]) {
      let byDia = result.get(row.empleado_id)
      if (!byDia) {
        byDia = new Map()
        result.set(row.empleado_id, byDia)
      }
      byDia.set(row.dia_semana, mapRow(row))
    }
    return result
  } catch {
    return result
  }
}

export async function getHorarioSemanalEmpleado(
  empleadoId: string,
): Promise<HorarioSemanalDia[]> {
  try {
    const { data, error } = await supabase
      .from("empleado_horario_semanal")
      .select("dia_semana, trabaja, hora_inicio, hora_fin")
      .eq("empleado_id", empleadoId)
      .order("dia_semana")

    if (error || !data) return []
    return (data as {
      dia_semana: number
      trabaja: boolean
      hora_inicio: string | null
      hora_fin: string | null
    }[]).map(mapRow)
  } catch {
    return []
  }
}

export type FilaHorarioSemanalUpsert = {
  diaSemana: number
  trabaja: boolean
  horaInicio: string | null
  horaFin: string | null
}

/** Upsert de las 7 filas por (empleado_id, dia_semana). */
export async function upsertHorariosSemanales(
  empleadoId: string,
  filas: FilaHorarioSemanalUpsert[],
): Promise<{ success: boolean; error?: string }> {
  try {
    const now = new Date().toISOString()
    const payload = filas.map((f) => ({
      empleado_id: empleadoId,
      dia_semana: f.diaSemana,
      trabaja: f.trabaja,
      hora_inicio: f.trabaja ? normalizarHoraHHMM(f.horaInicio) : null,
      hora_fin: f.trabaja ? normalizarHoraHHMM(f.horaFin) : null,
      updated_at: now,
    }))

    const { error } = await (supabase as any).from("empleado_horario_semanal").upsert(payload, {
      onConflict: "empleado_id,dia_semana",
    })

    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Error inesperado"
    return { success: false, error: msg }
  }
}

/** Excepciones de una fecha → Map<empleadoId, excepcion> */
export async function getExcepcionesPorFecha(
  fecha: string,
): Promise<Map<string, HorarioExcepcionDia>> {
  const map = new Map<string, HorarioExcepcionDia>()
  if (!fecha) return map
  try {
    const { data, error } = await (supabase as any)
      .from("empleado_horario_excepcion")
      .select("empleado_id, fecha, trabaja, hora_inicio, hora_fin, nota")
      .eq("fecha", fecha)

    if (error || !data) return map
    for (const row of data as {
      empleado_id: string
      fecha: string
      trabaja: boolean
      hora_inicio: string | null
      hora_fin: string | null
      nota: string | null
    }[]) {
      map.set(row.empleado_id, mapExcepcion(row))
    }
    return map
  } catch {
    return map
  }
}

/** Excepciones en un rango → Map<empleadoId, Map<fecha, excepcion>> */
export async function getExcepcionesPorEmpleadosYRango(
  empleadoIds: string[],
  fechaDesde: string,
  fechaHasta: string,
): Promise<Map<string, Map<string, HorarioExcepcionDia>>> {
  const result = new Map<string, Map<string, HorarioExcepcionDia>>()
  if (empleadoIds.length === 0) return result
  try {
    const { data, error } = await (supabase as any)
      .from("empleado_horario_excepcion")
      .select("empleado_id, fecha, trabaja, hora_inicio, hora_fin, nota")
      .in("empleado_id", empleadoIds)
      .gte("fecha", fechaDesde)
      .lte("fecha", fechaHasta)

    if (error || !data) return result
    for (const row of data as {
      empleado_id: string
      fecha: string
      trabaja: boolean
      hora_inicio: string | null
      hora_fin: string | null
      nota: string | null
    }[]) {
      const ex = mapExcepcion(row)
      let byFecha = result.get(ex.empleadoId)
      if (!byFecha) {
        byFecha = new Map()
        result.set(ex.empleadoId, byFecha)
      }
      byFecha.set(ex.fecha, ex)
    }
    return result
  } catch {
    return result
  }
}

export async function upsertExcepcionHorario(params: {
  empleadoId: string
  fecha: string
  trabaja: boolean
  horaInicio?: string | null
  horaFin?: string | null
  nota?: string | null
}): Promise<{ success: boolean; error?: string }> {
  try {
    const payload = {
      empleado_id: params.empleadoId,
      fecha: params.fecha,
      trabaja: params.trabaja,
      hora_inicio: params.trabaja ? normalizarHoraHHMM(params.horaInicio) : null,
      hora_fin: params.trabaja ? normalizarHoraHHMM(params.horaFin) : null,
      nota: params.nota != null && String(params.nota).trim() ? String(params.nota).trim() : null,
      updated_at: new Date().toISOString(),
    }
    const { error } = await (supabase as any).from("empleado_horario_excepcion").upsert(payload, {
      onConflict: "empleado_id,fecha",
    })
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Error inesperado"
    return { success: false, error: msg }
  }
}

export async function eliminarExcepcionHorario(
  empleadoId: string,
  fecha: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await (supabase as any)
      .from("empleado_horario_excepcion")
      .delete()
      .eq("empleado_id", empleadoId)
      .eq("fecha", fecha)
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Error inesperado"
    return { success: false, error: msg }
  }
}

/** Realtime: cualquier cambio de excepción en esa fecha (aplica en todas las sucursales). */
export function subscribeExcepcionesHorarioRealtime(
  fecha: string,
  onRemoteChange: () => void,
): RealtimeChannel {
  const channel = supabase
    .channel(`realtime:empleado_horario_excepcion:${fecha}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "empleado_horario_excepcion",
        filter: `fecha=eq.${fecha}`,
      },
      () => {
        onRemoteChange()
      },
    )
    .subscribe((status) => {
      if (status === "CHANNEL_ERROR") {
        console.warn(
          "subscribeExcepcionesHorarioRealtime: canal en error (¿Realtime activado para empleado_horario_excepcion?)",
        )
      }
    })
  return channel
}

export async function unsubscribeExcepcionesHorarioRealtime(
  channel: RealtimeChannel,
): Promise<void> {
  await supabase.removeChannel(channel)
}

/**
 * Prioridad: asignación parcial con horas > excepción por fecha > semanal > base.
 */
export function resolverHorarioEfectivo(params: {
  usarHorarioSemanal: boolean
  horarioBase: { horaInicio: string; horaFin: string }
  filaSemanal: HorarioSemanalDia | null | undefined
  excepcion?: HorarioExcepcionDia | null
  asignacionDia?: AsignacionHorarioDia | null
}): HorarioEfectivo {
  const baseIni = normalizarHoraHHMM(params.horarioBase.horaInicio) || "09:00"
  const baseFin = normalizarHoraHHMM(params.horarioBase.horaFin) || "18:00"

  const ovIni = normalizarHoraHHMM(params.asignacionDia?.horaInicio)
  const ovFin = normalizarHoraHHMM(params.asignacionDia?.horaFin)
  if (ovIni && ovFin) {
    return {
      horaInicio: ovIni,
      horaFin: ovFin,
      trabaja: true,
      esDescansoSemanal: false,
      fuente: "asignacion_parcial",
    }
  }

  if (params.usarHorarioSemanal && params.excepcion) {
    const trabaja = params.excepcion.trabaja !== false
    return {
      horaInicio: normalizarHoraHHMM(params.excepcion.horaInicio) || baseIni,
      horaFin: normalizarHoraHHMM(params.excepcion.horaFin) || baseFin,
      trabaja,
      esDescansoSemanal: !trabaja,
      fuente: "excepcion",
    }
  }

  if (params.usarHorarioSemanal && params.filaSemanal) {
    const trabaja = params.filaSemanal.trabaja !== false
    return {
      horaInicio: normalizarHoraHHMM(params.filaSemanal.horaInicio) || baseIni,
      horaFin: normalizarHoraHHMM(params.filaSemanal.horaFin) || baseFin,
      trabaja,
      esDescansoSemanal: !trabaja,
      fuente: "semanal",
    }
  }

  return {
    horaInicio: baseIni,
    horaFin: baseFin,
    trabaja: true,
    esDescansoSemanal: false,
    fuente: "base",
  }
}

/**
 * ¿La cita queda fuera del horario efectivo?
 * - Si trabaja=false: TODAS las citas cuentan como fuera.
 * - Si empieza antes de horaInicio o termina después de horaFin: fuera.
 */
export function citaFueraDeHorario(
  citaHoraInicio: string,
  citaHoraFin: string,
  horario: Pick<HorarioEfectivo, "horaInicio" | "horaFin" | "trabaja">,
): boolean {
  if (!horario.trabaja) return true
  const ini = normalizarHoraHHMM(citaHoraInicio)
  const fin = normalizarHoraHHMM(citaHoraFin)
  const hIni = normalizarHoraHHMM(horario.horaInicio)
  const hFin = normalizarHoraHHMM(horario.horaFin)
  if (!ini || !fin || !hIni || !hFin) return false
  return ini < hIni || fin > hFin
}

/** Slot HH:mm dentro del horario efectivo (inicio inclusivo, fin exclusivo). */
export function slotEnHorarioEfectivo(
  slot: string,
  horario: Pick<HorarioEfectivo, "horaInicio" | "horaFin" | "trabaja">,
): boolean {
  if (!horario.trabaja) return false
  const s = normalizarHoraHHMM(slot)
  const hIni = normalizarHoraHHMM(horario.horaInicio)
  const hFin = normalizarHoraHHMM(horario.horaFin)
  if (!s || !hIni || !hFin) return false
  return s >= hIni && s < hFin
}

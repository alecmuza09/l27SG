/**
 * Horario semanal por empleada (empleado_horario_semanal).
 * Activo solo cuando la sucursal tiene usar_horario_semanal = true.
 */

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

export type FuenteHorarioEfectivo = "asignacion_parcial" | "semanal" | "base"

export interface HorarioEfectivo {
  horaInicio: string
  horaFin: string
  /** false solo cuando hay fila semanal con trabaja=false (y no override parcial). */
  trabaja: boolean
  /** true cuando la fuente semanal dice descanso ese día. */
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

export function resolverHorarioEfectivo(params: {
  usarHorarioSemanal: boolean
  horarioBase: { horaInicio: string; horaFin: string }
  filaSemanal: HorarioSemanalDia | null | undefined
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
 * - Si trabaja=false (descanso semanal): TODAS las citas cuentan como fuera.
 * - Si empieza antes de horaInicio o termina después de horaFin: fuera.
 * Horas se normalizan a HH:MM antes de comparar.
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

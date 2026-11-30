// Mock data for employees

/** Valor de `area` para personal de oficina (no es una sucursal). */
export const AREA_OFICINA = "oficina"

/** Valor del filtro UI de sucursal para Oficina. */
export const OFICINA_FILTER_VALUE = "oficina"

export type EmpleadosOficinaOpciones = {
  /** Incluye personal con area = 'oficina' junto al resto. */
  incluirOficina?: boolean
  /** Solo personal con area = 'oficina'. */
  soloOficina?: boolean
}

export function isEmpleadoOficina(empleado: { area?: string | null }): boolean {
  return (empleado.area ?? "").trim().toLowerCase() === AREA_OFICINA
}

/** Filtra empleados según selector de sucursal (incluye valor sintético "oficina"). */
export function empleadoMatchesSucursalFilter(
  empleado: { sucursalId: string; area?: string | null },
  filterSucursal: string,
  verOficina = false,
): boolean {
  const esOficina = isEmpleadoOficina(empleado)
  if (filterSucursal === "todos") return verOficina ? true : !esOficina
  if (filterSucursal === OFICINA_FILTER_VALUE) return esOficina
  return !esOficina && empleado.sucursalId === filterSucursal
}

export interface Empleado {
  id: string
  nombre: string
  apellido: string
  email: string
  telefono: string
  rol: "terapeuta" | "esteticista" | "recepcionista" | "manager"
  sucursalId: string
  especialidades: string[]
  horarioInicio: string
  horarioFin: string
  /** Días que trabaja: 0=Dom, 1=Lun, ..., 6=Sáb. Los no incluidos son días de descanso. */
  diasTrabajo: number[]
  /**
   * Si true, la agenda solo muestra a la empleada en sus `diasTrabajo`
   * (salvo asignación del día o cita no cancelada).
   */
  respetarDiasTrabajo?: boolean
  /** Inicio horario de comida (HH:MM). Opcional. */
  comidaInicio?: string | null
  /** Fin horario de comida (HH:MM). Opcional. */
  comidaFin?: string | null
  activo: boolean
  eliminado: boolean
  comision: number
  foto?: string
  /** Fecha de ingreso (YYYY-MM-DD), opcional */
  fechaIngreso?: string | null
  /** Fin de vigencia del contrato (YYYY-MM-DD), opcional */
  fechaContratoHasta?: string | null
  /** Área organizacional (p. ej. 'oficina'); opcional */
  area?: string | null
  /** Puesto / cargo; opcional */
  puesto?: string | null
}

export const MOCK_EMPLEADOS: Empleado[] = [
  {
    id: "1",
    nombre: "María",
    apellido: "González",
    email: "maria.gonzalez@luna27.com",
    telefono: "+52 55 1111 2222",
    rol: "terapeuta",
    sucursalId: "1",
    especialidades: ["Masaje Relajante", "Masaje Deportivo", "Aromaterapia"],
    horarioInicio: "09:00",
    horarioFin: "18:00",
    diasTrabajo: [1, 2, 3, 4, 5],
    activo: true,
    eliminado: false,
    comision: 40,
  },
  {
    id: "2",
    nombre: "Ana",
    apellido: "Garza",
    email: "ana.garza@luna27.com",
    telefono: "+52 55 2222 3333",
    rol: "esteticista",
    sucursalId: "1",
    especialidades: ["Facial Hidratante", "Tratamiento Corporal"],
    horarioInicio: "10:00",
    horarioFin: "19:00",
    diasTrabajo: [1, 2, 3, 4, 5, 6],
    activo: true,
    eliminado: false,
    comision: 35,
  },
  {
    id: "3",
    nombre: "Gaby",
    apellido: "Pérez",
    email: "gaby.perez@luna27.com",
    telefono: "+52 55 3333 4444",
    rol: "esteticista",
    sucursalId: "1",
    especialidades: ["Manicure & Pedicure", "Facial Hidratante"],
    horarioInicio: "09:00",
    horarioFin: "17:00",
    diasTrabajo: [1, 2, 3, 4, 5],
    activo: true,
    eliminado: false,
    comision: 30,
  },
  {
    id: "4",
    nombre: "Andrea",
    apellido: "Rodríguez",
    email: "andrea.rodriguez@luna27.com",
    telefono: "+52 55 4444 5555",
    rol: "terapeuta",
    sucursalId: "1",
    especialidades: ["Masaje Relajante", "Aromaterapia", "Masaje con Piedras Calientes"],
    horarioInicio: "11:00",
    horarioFin: "20:00",
    diasTrabajo: [2, 3, 4, 5, 6],
    activo: true,
    eliminado: false,
    comision: 40,
  },
  {
    id: "5",
    nombre: "Laura",
    apellido: "Martínez",
    email: "laura.martinez@luna27.com",
    telefono: "+52 55 5555 6666",
    rol: "terapeuta",
    sucursalId: "2",
    especialidades: ["Masaje Deportivo", "Reflexología"],
    horarioInicio: "09:00",
    horarioFin: "18:00",
    diasTrabajo: [1, 2, 3, 4, 5],
    activo: true,
    eliminado: false,
    comision: 40,
  },
]

export function getEmpleadoById(id: string): Empleado | undefined {
  return MOCK_EMPLEADOS.find((e) => e.id === id)
}

export function getEmpleadosBySucursal(sucursalId: string): Empleado[] {
  return MOCK_EMPLEADOS.filter((e) => e.sucursalId === sucursalId && e.activo)
}

// ============================================
// Funciones para Supabase
// ============================================

import { supabase } from '@/lib/supabase/client'
import type { Database } from '@/lib/supabase/types'

type EmpleadoRow = Database['public']['Tables']['empleados']['Row']
type EmpleadoUpdate = Database['public']['Tables']['empleados']['Update']

// Función helper para transformar datos de la BD al formato de la interfaz
function normalizarHora(h: string | null | undefined): string | undefined {
  if (!h) return undefined
  const s = String(h).trim().substring(0, 5)
  return s.length >= 4 ? s : undefined
}

function normalizarFechaDb(v: string | null | undefined): string | null {
  if (v == null || String(v).trim() === "") return null
  return String(v).split("T")[0]
}

export function transformEmpleado(empleado: EmpleadoRow): Empleado {
  const row = empleado as EmpleadoRow & { area?: string | null; puesto?: string | null }
  return {
    id: empleado.id,
    nombre: empleado.nombre,
    apellido: empleado.apellido,
    email: empleado.email ?? '',
    telefono: empleado.telefono ?? '',
    rol: empleado.rol as "terapeuta" | "esteticista" | "recepcionista" | "manager",
    sucursalId: empleado.sucursal_id,
    especialidades: empleado.especialidades || [],
    horarioInicio: empleado.horario_inicio,
    horarioFin: empleado.horario_fin,
    diasTrabajo: empleado.dias_trabajo || [],
    respetarDiasTrabajo: empleado.respetar_dias_trabajo === true,
    comidaInicio: normalizarHora(empleado.comida_inicio),
    comidaFin: normalizarHora(empleado.comida_fin),
    activo: empleado.activo,
    eliminado: (empleado as any).eliminado ?? false,
    comision: Number(empleado.comision),
    foto: empleado.foto || undefined,
    fechaIngreso: normalizarFechaDb(empleado.fecha_ingreso),
    fechaContratoHasta: normalizarFechaDb(empleado.fecha_contrato_hasta),
    area: row.area ?? null,
    puesto: row.puesto ?? null,
  }
}

/** Por defecto excluye area = 'oficina' (conserva NULL). */
function applyOficinaQueryFilter<T extends { or: Function; eq: Function }>(
  query: T,
  opciones?: EmpleadosOficinaOpciones,
): T {
  if (opciones?.soloOficina) {
    return query.eq('area', AREA_OFICINA) as T
  }
  if (opciones?.incluirOficina) {
    return query
  }
  // neq solo excluiría filas con valor; hay que conservar NULL
  return query.or('area.is.null,area.neq.oficina') as T
}

// Obtener todos los empleados desde Supabase (solo activos por defecto)
export async function getEmpleadosFromDB(
  sucursalId?: string,
  opciones?: EmpleadosOficinaOpciones,
): Promise<Empleado[]> {
  try {
    let query = supabase
      .from('empleados')
      .select('*')
      .eq('activo', true)
      .eq('eliminado', false)
      .order('nombre')

    query = applyOficinaQueryFilter(query, opciones)

    // Filtrar por sucursal si se especifica (no aplica a soloOficina: viven bajo una sede técnica)
    if (sucursalId && !opciones?.soloOficina) {
      query = query.eq('sucursal_id', sucursalId)
    }

    const { data, error } = await query

    if (error) {
      console.error('Error obteniendo empleados:', error)
      return []
    }

    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Monterrey' })
    return data.map(transformEmpleado).filter(e => {
      if (!e.fechaContratoHasta) return true
      return e.fechaContratoHasta >= hoy
    })
  } catch (error) {
    console.error('Error inesperado obteniendo empleados:', error)
    return []
  }
}

// Obtener solo empleados eliminados (eliminado = true)
export async function getEmpleadosEliminadosFromDB(
  sucursalId?: string,
  opciones?: EmpleadosOficinaOpciones,
): Promise<Empleado[]> {
  try {
    let query = supabase
      .from('empleados')
      .select('*')
      .eq('eliminado', true)
      .order('nombre')

    query = applyOficinaQueryFilter(query, opciones)

    if (sucursalId && !opciones?.soloOficina) {
      query = query.eq('sucursal_id', sucursalId)
    }

    const { data, error } = await query

    if (error) {
      console.error('Error obteniendo empleados eliminados:', error)
      return []
    }

    return data.map(transformEmpleado)
  } catch (error) {
    console.error('Error inesperado obteniendo empleados eliminados:', error)
    return []
  }
}

// Obtener empleadas inactivas (activo = false, no eliminadas)
export async function getEmpleadasInactivasFromDB(
  sucursalId?: string,
  opciones?: EmpleadosOficinaOpciones,
): Promise<Empleado[]> {
  try {
    let query = supabase
      .from('empleados')
      .select('*')
      .eq('activo', false)
      .eq('eliminado', false)
      .order('nombre', { ascending: true })

    query = applyOficinaQueryFilter(query, opciones)

    if (sucursalId && !opciones?.soloOficina) {
      query = query.eq('sucursal_id', sucursalId)
    }

    const { data, error } = await query

    if (error) {
      console.error('Error obteniendo empleadas inactivas:', error)
      return []
    }

    return (data ?? []).map(transformEmpleado)
  } catch (error) {
    console.error('Error inesperado obteniendo empleadas inactivas:', error)
    return []
  }
}

// Obtener empleados activos por sucursal desde Supabase
export async function getEmpleadosBySucursalFromDB(
  sucursalId: string,
  opciones?: EmpleadosOficinaOpciones,
): Promise<Empleado[]> {
  try {
    let query = supabase
      .from('empleados')
      .select('*')
      .eq('sucursal_id', sucursalId)
      .eq('activo', true)
      .order('nombre')

    query = applyOficinaQueryFilter(query, opciones)

    const { data, error } = await query

    if (error) {
      console.error('Error obteniendo empleados:', error)
      return []
    }

    return data.map(transformEmpleado)
  } catch (error) {
    console.error('Error inesperado obteniendo empleados:', error)
    return []
  }
}

// Obtener un empleado por ID desde Supabase
export async function getEmpleadoByIdFromDB(id: string): Promise<Empleado | null> {
  try {
    const { data, error } = await supabase
      .from('empleados')
      .select('*')
      .eq('id', id)
      .single()

    if (error) {
      console.error('Error obteniendo empleado:', error)
      return null
    }

    return transformEmpleado(data)
  } catch (error) {
    console.error('Error inesperado obteniendo empleado:', error)
    return null
  }
}

// Eliminar empleado (soft delete - marcar como inactivo)
export async function eliminarEmpleado(empleadoId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('empleados')
      .update({ 
        eliminado: true,
        updated_at: new Date().toISOString()
      } as any)
      .eq('id', empleadoId)

    if (error) {
      console.error('Error eliminando empleado:', error)
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (error: any) {
    console.error('Error inesperado eliminando empleado:', error)
    return { success: false, error: error.message || 'Error desconocido' }
  }
}

// Crear empleado (email y teléfono opcionales)
export async function createEmpleado(datos: {
  nombre: string
  apellido: string
  rol: 'terapeuta' | 'esteticista' | 'recepcionista' | 'manager'
  sucursal_id: string
  email?: string | null
  telefono?: string | null
  horario_inicio?: string
  horario_fin?: string
  dias_trabajo?: number[]
  comision?: number
  especialidades?: string[]
  fecha_ingreso?: string | null
  fecha_contrato_hasta?: string | null
}): Promise<{ success: boolean; empleado?: EmpleadoRow; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('empleados')
      .insert({
        nombre: datos.nombre.trim(),
        apellido: datos.apellido.trim(),
        rol: datos.rol,
        sucursal_id: datos.sucursal_id,
        email: datos.email?.trim() || null,
        telefono: datos.telefono?.trim() || null,
        horario_inicio: datos.horario_inicio || '09:00',
        horario_fin: datos.horario_fin || '18:00',
        dias_trabajo: datos.dias_trabajo ?? [1, 2, 3, 4, 5],
        comision: datos.comision ?? 30,
        especialidades: datos.especialidades ?? [],
        fecha_ingreso: datos.fecha_ingreso?.trim() || null,
        fecha_contrato_hasta: datos.fecha_contrato_hasta?.trim() || null,
      })
      .select()
      .single()

    if (error) {
      console.error('Error creando empleado:', error)
      return { success: false, error: error.message }
    }
    return { success: true, empleado: data }
  } catch (error: any) {
    console.error('Error inesperado creando empleado:', error)
    return { success: false, error: error.message || 'Error desconocido' }
  }
}

// Restaurar empleado (marcar como activo)
export async function restaurarEmpleado(empleadoId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('empleados')
      .update({ 
        eliminado: false,
        activo: true,
        updated_at: new Date().toISOString()
      } as any)
      .eq('id', empleadoId)

    if (error) {
      console.error('Error restaurando empleado:', error)
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (error: any) {
    console.error('Error inesperado restaurando empleado:', error)
    return { success: false, error: error.message || 'Error desconocido' }
  }
}

// Actualizar empleado
export async function updateEmpleado(
  empleadoId: string,
  datos: {
    nombre?: string
    apellido?: string
    email?: string
    telefono?: string
    rol?: 'terapeuta' | 'esteticista' | 'recepcionista' | 'manager'
    sucursal_id?: string
    especialidades?: string[]
    horario_inicio?: string
    horario_fin?: string
    dias_trabajo?: number[]
    comida_inicio?: string | null
    comida_fin?: string | null
    comision?: number
    activo?: boolean
    fecha_ingreso?: string | null
    fecha_contrato_hasta?: string | null
  }
): Promise<{ success: boolean; empleado?: EmpleadoRow; error?: string }> {
  try {
    const updateData: any = {
      updated_at: new Date().toISOString()
    }

    if (datos.nombre) updateData.nombre = datos.nombre
    if (datos.apellido) updateData.apellido = datos.apellido
    if (datos.email) updateData.email = datos.email
    if (datos.telefono) updateData.telefono = datos.telefono
    if (datos.rol) updateData.rol = datos.rol
    if (datos.sucursal_id) updateData.sucursal_id = datos.sucursal_id
    if (datos.especialidades !== undefined) updateData.especialidades = datos.especialidades
    if (datos.horario_inicio) updateData.horario_inicio = datos.horario_inicio
    if (datos.horario_fin) updateData.horario_fin = datos.horario_fin
    if (datos.dias_trabajo !== undefined) updateData.dias_trabajo = datos.dias_trabajo
    if (datos.comida_inicio !== undefined) updateData.comida_inicio = datos.comida_inicio || null
    if (datos.comida_fin !== undefined) updateData.comida_fin = datos.comida_fin || null
    if (datos.comision !== undefined) updateData.comision = datos.comision
    if (datos.activo !== undefined) updateData.activo = datos.activo
    if (datos.fecha_ingreso !== undefined) updateData.fecha_ingreso = datos.fecha_ingreso
    if (datos.fecha_contrato_hasta !== undefined) updateData.fecha_contrato_hasta = datos.fecha_contrato_hasta

    const { data, error } = await supabase
      .from('empleados')
      .update(updateData)
      .eq('id', empleadoId)
      .select()
      .single()

    if (error) {
      console.error('Error actualizando empleado:', error)
      if (error.code === '23505' && error.message.includes('empleados_email_key')) {
        return { success: false, error: 'Este email ya está registrado en otra empleada.' }
      }
      return { success: false, error: error.message }
    }

    return { success: true, empleado: data }
  } catch (error: any) {
    console.error('Error inesperado actualizando empleado:', error)
    return { success: false, error: error.message || 'Error desconocido' }
  }
}

// Desactivar automáticamente empleadas cuyo contrato ya venció
export async function desactivarEmpleadasContratoVencido(): Promise<void> {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Monterrey' })

  await supabase
    .from('empleados')
    .update({ activo: false })
    .eq('activo', true)
    .eq('eliminado', false)
    .not('fecha_contrato_hasta', 'is', null)
    .lt('fecha_contrato_hasta', hoy)
}

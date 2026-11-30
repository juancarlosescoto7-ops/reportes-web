// Igual que en recomendaciones-borrador: sin tildes, en minúsculas y solo letras y números.
function normalizarTexto(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export type FiltroArbol = { texto: string; fuente: string; tipo: string };

export const FILTRO_VACIO: FiltroArbol = { texto: "", fuente: "", tipo: "" };

/** Nodo del árbol del borrador: niveles con hijos y renglones (nivel «Codigo») como hojas. */
export type NodoFiltrable<T> = {
  id: string;
  code: string;
  name: string;
  level: string;
  children: T[];
  /** En la copia filtrada: el nodo completo, con todos sus hijos (para borrar o contar ramas). */
  completo?: T;
};

/** Fuente y tipo de inversión de un renglón; null en los niveles. */
export type Clasificar<T> = (nodo: T) => { fuente: string; tipo: string } | null;

export function filtroActivo(filtro: FiltroArbol) {
  return Boolean(normalizarTexto(filtro.texto) || filtro.fuente || filtro.tipo);
}

// Cada palabra buscada debe aparecer en el código o el nombre («agua potable» encuentra
// «Agua y saneamiento potable»), sin importar tildes ni mayúsculas.
function coincideTexto(nodo: { code: string; name: string }, palabras: string[]) {
  if (!palabras.length) return true;
  const texto = normalizarTexto(`${nodo.code} ${nodo.name}`);
  return palabras.every((palabra) => texto.includes(palabra));
}

/**
 * Deja los renglones que cumplen el filtro y los niveles que los contienen. Si un nivel coincide
 * con el texto, se conserva todo lo que tiene dentro (solo acotado por fuente y tipo). Devuelve
 * copias (el árbol original no cambia) y los ids de los niveles que conviene abrir para ver lo que
 * coincide.
 */
export function filtrarArbol<T extends NodoFiltrable<T>>(nodos: T[], filtro: FiltroArbol, clasificar: Clasificar<T>) {
  const abiertos = new Set<string>();
  if (!filtroActivo(filtro)) return { nodos, abiertos };
  const palabras = normalizarTexto(filtro.texto).split(" ").filter(Boolean);
  const porClasificacion = Boolean(filtro.fuente || filtro.tipo);

  const visitar = (nodo: T, heredado: boolean): T | null => {
    const propio = heredado || coincideTexto(nodo, palabras);
    const clase = clasificar(nodo);
    if (clase) {
      if (!propio) return null;
      if (filtro.fuente && clase.fuente !== filtro.fuente) return null;
      if (filtro.tipo && clase.tipo !== filtro.tipo) return null;
      return { ...nodo, completo: nodo.completo ?? nodo };
    }
    const hijos = nodo.children.map((hijo) => visitar(hijo, propio)).filter((hijo): hijo is T => hijo !== null);
    // Un nivel que coincide por nombre se muestra aunque no tenga renglones, salvo que también se
    // filtre por fuente o tipo: ahí solo cuentan sus renglones.
    if (!hijos.length && !(propio && !porClasificacion)) return null;
    // Se abre para mostrar lo que coincide más adentro; si coincide él mismo, basta con verlo.
    if (hijos.length && (porClasificacion || !propio)) abiertos.add(nodo.id);
    return { ...nodo, children: hijos, completo: nodo.completo ?? nodo };
  };

  return {
    nodos: nodos.map((nodo) => visitar(nodo, false)).filter((nodo): nodo is T => nodo !== null),
    abiertos,
  };
}

/** Fuentes y tipos de inversión presentes en los renglones del árbol, ordenados. */
export function opcionesFiltro<T extends NodoFiltrable<T>>(nodos: T[], clasificar: Clasificar<T>) {
  const fuentes = new Set<string>();
  const tipos = new Set<string>();
  const visitar = (nodo: T) => {
    const clase = clasificar(nodo);
    if (clase) {
      if (clase.fuente) fuentes.add(clase.fuente);
      if (clase.tipo) tipos.add(clase.tipo);
      return;
    }
    nodo.children.forEach(visitar);
  };
  nodos.forEach(visitar);
  const ordenar = (valores: Set<string>) => [...valores].sort((a, b) => a.localeCompare(b, "es-HN", { numeric: true }));
  return { fuentes: ordenar(fuentes), tipos: ordenar(tipos) };
}

import { useEffect, useEffectEvent, useRef, type RefObject } from "react";
import { campoEditable } from "@/modules/app-shell/domain/acciones-pantalla";

const FILA = "[data-fila]";

// Teclado de la presentación. Funciona sin hacer clic antes y aunque el foco esté en la barra:
// continúa en la última fila elegida si sigue a la vista, o empieza en lo primero que se ve.
export function useTecladoPresentacion(contenedor: RefObject<HTMLElement | null>, atajos: Record<string, () => void>) {
  // Última fila elegida y las filas que la contienen por si se contrae.
  const ultimo = useRef<string[]>([]);

  const manejar = useEffectEvent((event: KeyboardEvent) => {
    const raiz = contenedor.current;
    if (!raiz || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    if (campoEditable(event.target) || (event.target instanceof Element && event.target.closest("[role=dialog]"))) return;
    const atajo = event.shiftKey && event.key !== "+" ? undefined : atajos[event.key.toLowerCase()];
    if (atajo) {
      if (!event.repeat) { event.preventDefault(); atajo(); }
      return;
    }
    if (event.shiftKey || !["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "PageDown", "PageUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    raiz.setAttribute("data-modo", "teclado");
    const foco = document.activeElement?.closest<HTMLElement>(FILA);
    const actual = foco && raiz.contains(foco) ? foco : null;
    const destino = event.key === "Home" ? raiz.querySelector<HTMLElement>(FILA)
      : event.key === "End" ? Array.from(raiz.querySelectorAll<HTMLElement>(FILA)).at(-1)
      : actual ? siguiente(raiz, actual, event.key) : retomar(raiz, ultimo.current);
    if (destino) enfocar(destino, event.repeat);
  });

  useEffect(() => {
    const raiz = contenedor.current;
    const teclear = (event: KeyboardEvent) => manejar(event);
    const recordar = (event: FocusEvent) => {
      const elemento = event.target instanceof Element ? event.target.closest<HTMLElement>(FILA) : null;
      if (elemento) ultimo.current = camino(elemento);
    };
    window.addEventListener("keydown", teclear);
    raiz?.addEventListener("focusin", recordar);
    return () => {
      window.removeEventListener("keydown", teclear);
      raiz?.removeEventListener("focusin", recordar);
    };
  }, [contenedor]);
}

/** Lleva el foco (y la vista) a una fila. */
function enfocar(elemento: HTMLElement, inmediato = false) {
  elemento.focus({ preventScroll: true });
  const quieto = inmediato || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  elemento.scrollIntoView({ block: "nearest", inline: "nearest", behavior: quieto ? "instant" : "smooth" });
}

const identificar = (elemento: HTMLElement) => elemento.dataset.fila ?? "";

function camino(elemento: HTMLElement) {
  const ids = [identificar(elemento)];
  for (let rama = elemento.closest("[data-rama]")?.parentElement?.closest("[data-rama]"); rama; rama = rama.parentElement?.closest("[data-rama]")) {
    const fila = rama.querySelector<HTMLElement>(FILA);
    if (fila) ids.push(identificar(fila));
  }
  return ids;
}

function aLaVista(elemento: HTMLElement) {
  const { top, bottom } = elemento.getBoundingClientRect();
  return bottom > 60 && top < window.innerHeight - 60;
}

function retomar(raiz: HTMLElement, ids: string[]) {
  const elementos = Array.from(raiz.querySelectorAll<HTMLElement>(FILA));
  const previo = ids.map((id) => elementos.find((elemento) => identificar(elemento) === id)).find(Boolean);
  // Si la fila se contrajo se sigue en la que la contenía; si solo quedó lejos, en lo que se ve.
  if (previo && (identificar(previo) !== ids[0] || aLaVista(previo))) return previo;
  return elementos.find(aLaVista) ?? elementos[0];
}

function siguiente(raiz: HTMLElement, actual: HTMLElement, tecla: string): HTMLElement | null | undefined {
  const filas = Array.from(raiz.querySelectorAll<HTMLElement>(FILA));
  const principales = filas.filter((fila) => fila.dataset.principal !== undefined);
  const indice = filas.indexOf(actual);
  if (tecla === "ArrowDown") return filas[indice + 1];
  if (tecla === "ArrowUp") return filas[indice - 1];
  // Avance por programas (o fuentes), también con control remoto.
  if (tecla === "PageDown") return principales.find((fila) => filas.indexOf(fila) > indice);
  if (tecla === "PageUp") return principales.findLast((fila) => filas.indexOf(fila) < indice) ?? filas[0];
  const abierta = actual.getAttribute("aria-expanded");
  if (tecla === "ArrowRight") {
    if (abierta === "true") return filas[indice + 1];
    if (abierta === "false") (actual as HTMLElement).click();
    return null;
  }
  if (abierta === "true") { (actual as HTMLElement).click(); return null; }
  return actual.closest("[data-rama]")?.parentElement?.closest("[data-rama]")?.querySelector<HTMLElement>(FILA);
}

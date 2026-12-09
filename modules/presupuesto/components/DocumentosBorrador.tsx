"use client";

import { FileDown, Printer } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { RespuestaBorrador } from "@/modules/presupuesto/services/borradorPresupuesto";
import { actaBorradorHtml, actaBorradorWord, construirDocumentoBorrador, informeBorradorHtml } from "@/modules/presupuesto/domain/documentos-borrador";
import { claseBotonFlotante } from "./BorradorPresupuestoLayout";

type Formato = "informe" | "acta";

const FORMATOS: { id: Formato; nombre: string; descripcion: string }[] = [
  { id: "informe", nombre: "Informe", descripcion: "Tablas en hoja carta para revisar impreso" },
  { id: "acta", nombre: "Acta", descripcion: "Texto corrido para la Secretaría Municipal" },
];

// Vista previa en hoja carta de los dos documentos imprimibles del borrador.
export default function DocumentosBorrador({ data }: { data: RespuestaBorrador }) {
  const [formato, setFormato] = useState<Formato>("informe");
  const [fecha] = useState(() => new Date());
  const [error, setError] = useState("");
  const marco = useRef<HTMLIFrameElement>(null);
  const documento = useMemo(() => construirDocumentoBorrador(data), [data]);
  const html = useMemo(() => formato === "informe" ? informeBorradorHtml(documento, fecha) : actaBorradorHtml(documento), [documento, fecha, formato]);

  // El marco crece con el documento para que se desplace como una sola hoja.
  useEffect(() => {
    const iframe = marco.current;
    if (!iframe) return;
    let observer: ResizeObserver | undefined;
    const ajustar = () => {
      observer?.disconnect();
      const articulo = iframe.contentDocument?.querySelector("article");
      if (!articulo) return;
      const medir = () => { iframe.style.height = `${Math.ceil(articulo.getBoundingClientRect().height) + 2}px`; };
      medir();
      observer = new ResizeObserver(medir);
      observer.observe(articulo);
    };
    iframe.addEventListener("load", ajustar);
    ajustar();
    return () => { iframe.removeEventListener("load", ajustar); observer?.disconnect(); };
  }, [html]);

  function imprimir() {
    setError("");
    try { marco.current?.contentWindow?.print(); }
    catch { setError("No se pudo abrir la impresión. Intenta nuevamente desde el navegador."); }
  }

  function descargarWord() {
    const url = URL.createObjectURL(new Blob(["﻿", actaBorradorWord(documento)], { type: "application/msword" }));
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = `Acta - Presupuesto ${documento.anio}.doc`;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  const omitidos = documento.renglonesEnCero + documento.ramasSinPadre;

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-slate-100">
      {error ? <p role="alert" className="shrink-0 bg-white px-4 py-2 text-xs text-rose-700 sm:px-10">{error}</p> : null}
      <div className="min-h-0 flex-1 overflow-auto px-3 pb-28 pt-6 sm:px-6">
        <p className="mx-auto mb-3 max-w-[8.5in] text-xs text-slate-500">
          {FORMATOS.find((item) => item.id === formato)?.descripcion}. Hoja carta; al imprimir, elige «Guardar como PDF» si lo necesitas en archivo.
          {omitidos ? ` No se incluyen ${documento.renglonesEnCero ? `${documento.renglonesEnCero} renglón(es) en cero` : ""}${documento.renglonesEnCero && documento.ramasSinPadre ? " ni " : ""}${documento.ramasSinPadre ? `${documento.ramasSinPadre} elemento(s) sin nivel superior` : ""}.` : ""}
        </p>
        <iframe ref={marco} title={formato === "informe" ? "Informe del presupuesto" : "Presupuesto para el acta"} srcDoc={html} className="mx-auto block min-h-[11in] w-full max-w-[8.5in] border-0 bg-white shadow-lg shadow-slate-900/10" />
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-30 flex justify-center px-4">
        <nav aria-label="Herramientas de los documentos" className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-slate-200/80 bg-white/90 p-1 shadow-lg shadow-slate-900/5 backdrop-blur">
          {FORMATOS.map((item) => (
            <button data-shortcut="502" key={item.id} type="button" aria-pressed={formato === item.id} onClick={() => setFormato(item.id)} title={item.descripcion}
              className="rounded-full px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-[#003331] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 aria-pressed:bg-[#003331] aria-pressed:text-white">
              {item.nombre}
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
          {formato === "acta" ? (
            <button data-shortcut="503" type="button" onClick={descargarWord} title="Descargar el acta para Word" aria-label="Descargar el acta para Word" className={claseBotonFlotante}>
              <FileDown className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
          <button data-shortcut="504" type="button" onClick={imprimir} title="Imprimir / guardar como PDF" aria-label="Imprimir / guardar como PDF" className={claseBotonFlotante}>
            <Printer className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      </div>
    </div>
  );
}

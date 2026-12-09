"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import {
  BarChart3,
  ClipboardList,
  Database,
  FileScan,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  HardHat,
  Home,
  Landmark,
  ListTodo,
  NotebookPen,
  Presentation,
  ShieldCheck,
  Store,
  WalletCards,
  type LucideIcon,
} from "lucide-react";

import { usePermisosSistema } from "@/modules/autenticacion/hooks/usePermisosSistema";
import { puedeEditarDatos } from "@/modules/editor-datos/domain/acceso-editor-datos.mjs";
import CerrarSesionButton from "@/modules/autenticacion/components/CerrarSesionButton";
import {
  PERMISO_ARQUEOS,
  ROLES_CON_ACCESO_ARQUEOS,
} from "@/modules/arqueos/domain/acceso-arqueos";
import { ROLES_CON_ACCESO_AUDITORIA } from "@/modules/auditoria/domain/acceso-auditoria";
import {
  puedeAccederReporteOficinaMujer,
  RUTA_REPORTE_OFICINA_MUJER,
} from "@/modules/oficina-mujer/domain/acceso-oficina-mujer";
import {
  ATAJOS_NAVEGACION,
  formatoAtajo,
} from "@/modules/app-shell/config/atajos";
import {
  PERMISO_EMITIR_PERMISOS_OPERACION,
  ROLES_CON_ACCESO_PERMISOS_OPERACION,
  RUTA_PERMISOS_OPERACION,
} from "@/modules/permisos-operacion/domain/permisos-operacion";

const menu: {
  category: string;
  items: {
    name: string;
    path: string;
    atajoId: keyof typeof ATAJOS_NAVEGACION;
    permisoCodigo?: string;
    rolesCodigo?: readonly string[];
    accesoAdicional?: (contexto: {
      rolCodigo: string | null;
      nombreUsuario: string | null;
      usuarioId: string | null;
    }) => boolean;
    icon: LucideIcon;
  }[];
}[] = [
  {
    category: "General",
    items: [
      {
        name: "Inicio",
        path: "/",
        atajoId: "inicio",
        permisoCodigo: "VER_DASHBOARD",
        icon: Home,
      },
      {
        name: "Pendientes",
        path: "/pendientes",
        atajoId: "pendientes",
        permisoCodigo: "VER_DASHBOARD",
        icon: ListTodo,
      },
    ],
  },
  {
    category: "Reportes",
    items: [
      {
        name: "Egresos",
        path: "/reportes/ordenes-de-pago",
        atajoId: "egresos",
        permisoCodigo: "VER_EGRESOS",
        icon: FileText,
      },
      {
        name: "Presupuesto",
        path: "/reportes/presupuesto",
        atajoId: "presupuesto",
        permisoCodigo: "VER_PRESUPUESTO",
        icon: BarChart3,
      },
      {
        name: "Borrador 2027",
        path: "/reportes/borrador-presupuesto",
        atajoId: "borrador-presupuesto",
        permisoCodigo: "VER_PRESUPUESTO",
        icon: NotebookPen,
      },
      {
        name: "Proyectos de construcción",
        path: "/reportes/proyectos-construccion",
        atajoId: "proyectos-construccion",
        permisoCodigo: "VER_PRESUPUESTO",
        icon: HardHat,
      },
      {
        name: "Cuentas por pagar",
        path: "/reportes/compromisos-presupuestarios",
        atajoId: "compromisos",
        permisoCodigo: "VER_COMPROMISOS",
        icon: ClipboardList,
      },
      {
        name: "Oficina de la Mujer",
        path: RUTA_REPORTE_OFICINA_MUJER,
        atajoId: "oficina-mujer",
        accesoAdicional: puedeAccederReporteOficinaMujer,
        icon: BarChart3,
      },
      {
        name: "Auditoría",
        path: "/auditoria",
        atajoId: "auditoria",
        rolesCodigo: ROLES_CON_ACCESO_AUDITORIA,
        icon: ShieldCheck,
      },
      {
        name: "Informes de auditoría",
        path: "/informes-auditoria",
        atajoId: "informes-auditoria",
        rolesCodigo: ROLES_CON_ACCESO_AUDITORIA,
        icon: FileText,
      },
    ],
  },
  {
    category: "Controles",
    items: [
      {
        name: "Editor de datos",
        path: "/editor-datos",
        atajoId: "editor-datos",
        accesoAdicional: ({ rolCodigo, usuarioId }) => puedeEditarDatos(rolCodigo, usuarioId),
        icon: Database,
      },
      {
        name: "Proyectos",
        path: "/controles/proyectos",
        atajoId: "proyectos",
        permisoCodigo: "VER_PROYECTOS",
        icon: FolderKanban,
      },
      {
        name: "Ordenes de pago",
        path: "/controles/ordenes-pago",
        atajoId: "ordenes-pago-documentos",
        permisoCodigo: "VER_ORDENES-PAGO",
        icon: FileScan,
      },
      {
        name: "Ingresos",
        path: "/ingresos",
        atajoId: "ingresos",
        permisoCodigo: "VER_INGRESOS",
        icon: WalletCards,
      },
      {
        name: "Arqueos",
        path: "/arqueos",
        atajoId: "arqueos",
        permisoCodigo: PERMISO_ARQUEOS,
        rolesCodigo: ROLES_CON_ACCESO_ARQUEOS,
        icon: Landmark,
      },
      {
        name: "Conversor SAFT–SAMI",
        path: "/conversor-sami-saft",
        atajoId: "conversor-saft-sami",
        permisoCodigo: PERMISO_ARQUEOS,
        rolesCodigo: ROLES_CON_ACCESO_ARQUEOS,
        icon: FileSpreadsheet,
      },
    ],
  },
  {
    category: "Tributación",
    items: [
      {
        name: "Permisos de operación",
        path: RUTA_PERMISOS_OPERACION,
        atajoId: "permisos-operacion",
        permisoCodigo: PERMISO_EMITIR_PERMISOS_OPERACION,
        rolesCodigo: ROLES_CON_ACCESO_PERMISOS_OPERACION,
        icon: Store,
      },
    ],
  },
];

type SidebarSide = "left" | "right";
type SidebarMode = "normal" | "auto-hide";

export default function Sidebar({
  open,
  setOpen,
  side = "left",
  mode = "auto-hide",
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  side?: SidebarSide;
  mode?: SidebarMode;
}) {
  const pathname = usePathname();
  const [hovered, setHovered] = useState(false);

  const { permisos, cargandoPermisos, rolCodigo, rolNombre, nombreUsuario, usuarioId } =
    usePermisosSistema();

  const isRight = side === "right";
  const isAutoHide = mode === "auto-hide";
  const expanded = open || hovered || !isAutoHide;

  const menuFiltrado = menu
    .map((section) => ({
      ...section,
      items: section.items.filter(
        (item) =>
          (item.permisoCodigo
            ? permisos.includes(item.permisoCodigo)
            : false) ||
          item.rolesCodigo?.includes(rolCodigo ?? "") ||
          item.accesoAdicional?.({ rolCodigo, nombreUsuario, usuarioId })
      ),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <>
      {expanded && (
        <div
          onClick={() => setOpen(false)}
          className={[
            "fixed inset-0 z-40 bg-slate-950/10 backdrop-blur-[2px] transition-opacity duration-200",
            open ? "md:hidden" : "pointer-events-none max-md:hidden",
          ].join(" ")}
        />
      )}

      <aside
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={`
          fixed top-3 z-50 flex h-[calc(100%-1.5rem)] w-64 flex-col overflow-hidden rounded-r-lg
          text-slate-700 shadow-sm
          transform transition-transform duration-300 ease-out
          ${isRight ? "right-0" : "left-0"}

          ${
            expanded
              ? "translate-x-0"
              : isRight
              ? "translate-x-[calc(100%-12px)]"
              : "-translate-x-[calc(100%-12px)]"
          }

          ${
            open
              ? "translate-x-0"
              : isRight
              ? "max-md:translate-x-full"
              : "max-md:-translate-x-full"
          }

          ${
            expanded
              ? "border border-slate-200 bg-white"
              : "border border-slate-200/80 bg-white/95"
          }
        `}
      >
        {isAutoHide && (
          <div
            className={`
              absolute top-0 h-full w-2 accent-rail opacity-80 transition-opacity duration-200
              ${hovered || open ? "opacity-0" : "opacity-70"}
              ${isRight ? "left-0" : "right-0"}
            `}
          />
        )}

        <div className="shrink-0 border-b border-slate-200 bg-white/70 px-4 py-5">
          <div className="mb-4 border-l-2 border-[#2fae68] pl-3">
            <div className="truncate text-[13px] font-semibold text-slate-950">
              Reportes Web
            </div>
            <div className="truncate text-[11px] text-slate-500">
              Panel operativo
            </div>
          </div>

          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            Usuario
          </div>

          <div className="mt-1 truncate text-[13px] font-semibold text-slate-800">
            {cargandoPermisos ? "Cargando..." : nombreUsuario ?? "Sin usuario"}
          </div>

          <div className="mt-0.5 truncate text-[11px] font-medium text-[#006b55]">
            {cargandoPermisos ? "Validando accesos" : rolNombre ?? "Sin rol"}
          </div>
        </div>

        <nav
          aria-label="Módulos del sistema"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3 text-[13px] [scrollbar-color:#cbd5e1_transparent] [scrollbar-width:thin]"
        >
          {cargandoPermisos ? (
            <div className="px-2 py-2 text-[12px] text-slate-500">
              Cargando accesos...
            </div>
          ) : menuFiltrado.length === 0 ? (
            <div className="px-2 py-2 text-[12px] text-slate-500">
              No tiene modulos asignados.
            </div>
          ) : (
            menuFiltrado.map((section) => (
              <div key={section.category} className="mb-5">
                <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                  <span>{section.category}</span>
                </div>

                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const active = pathname === item.path;
                    const Icon = item.icon;

                    return (
                      <Link
                        key={item.path}
                        href={item.path}
                        onClick={() => setOpen(false)}
                        className={[
                          "group grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center overflow-hidden",
                          "rounded-lg border px-1.5 py-1.5 text-[13px]",
                          "transition-all duration-150",
                          active
                            ? "border-slate-300 bg-slate-100 text-slate-950"
                            : "border-transparent text-slate-500 hover:border-slate-200 hover:bg-slate-50 hover:text-slate-900",
                        ].join(" ")}
                      >
                        <span
                          className={[
                            "grid h-7 w-7 place-items-center transition",
                            active
                              ? "rounded-md bg-[#003331] text-white shadow-sm"
                              : "rounded-md text-slate-400 group-hover:bg-white group-hover:text-[#003331]",
                          ].join(" ")}
                        >
                          <Icon className="h-4 w-4" />
                        </span>

                        <span className="truncate px-2 leading-none">
                          {item.name}
                        </span>

                        <kbd
                          title={formatoAtajo(ATAJOS_NAVEGACION[item.atajoId])}
                          className="mr-1 rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[9px] font-semibold text-slate-400 group-hover:text-emerald-700"
                        >
                          {ATAJOS_NAVEGACION[item.atajoId]
                            .toUpperCase()}
                        </kbd>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </nav>

        <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3">
          <Link href="/presentacion" onClick={() => setOpen(false)} className="mb-3 flex items-center gap-2 rounded-md px-2 py-2 text-xs font-medium text-[#003331] hover:bg-emerald-50">
            <Presentation className="h-4 w-4" aria-hidden="true" />
            Presentación del sistema
          </Link>
          <CerrarSesionButton />
        </div>
      </aside>
    </>
  );
}

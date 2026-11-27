import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

export const metadata: Metadata = {
  title: "Borrador del presupuesto | Reportes Web",
};

export { default } from "@/modules/presupuesto/pages/BorradorPresupuestoPage";

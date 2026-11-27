import BorradorPresupuestoExplorer from "@/modules/presupuesto/components/BorradorPresupuestoExplorer";

// Pantalla completa: el borrador se trabaja (y se presenta) sin la cabecera ni el menú de la app.
export default function BorradorPresupuestoPage() {
  return (
    <main className="h-dvh overflow-hidden bg-white">
      <BorradorPresupuestoExplorer anio={2027} ejercicioBase={2026} />
    </main>
  );
}

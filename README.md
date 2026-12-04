# UB CARS

Aplicación web progresiva en español para el control integral de vehículos, mantenimientos, reparaciones, inventario de repuestos, cargas de combustible, historial y métricas resumidas.

## Características principales

* **Resumen (Dashboard):**
  * Filtros por **Período** (*Mes en curso*, *Trimestre calendario*, *Año*, *Rango personalizado*), selección de **Vehículo** o **Todos los vehículos**, rango de fechas (**Desde** / **Hasta**), **Buscador** sincronizado por alias, placa, marca o modelo, y botón para limpiar filtros.
  * Tarjetas KPI de **Gasto total** (desglosado en mantenimiento y reparación), **Gasto en combustible** (con detalle informativo de repuestos en servicios), **Kilómetros recorridos** (individual o sumatoria de todos los vehículos registrados, con costo por distancia) y **Repuestos sin asociar** (indicando el vehículo de mayor gasto).
  * Gráficos interactivos con **Chart.js** (gasto mensual por tipo, distribución por categoría, rendimiento, costo por kilómetro y comparativa entre vehículos) y tabla de los **Últimos 5 registros**.
* **Vehículos:**
  * Registro, edición, archivo, eliminación en cascada y vista detallada de vehículos.
  * Validaciones de **alias** (máximo 20 caracteres), **placa** obligatoria con formato `XXX-XXX` y odómetro monotónico.
  * Búsqueda y filtrado por tipo, combustible, estado y texto.
* **Servicios:**
  * Gestión de mantenimientos y reparaciones (`Completado` / `Pendiente`), categorías, tareas, mano de obra y asociación de repuestos.
  * Filtros por vehículo, tipo, categoría, estado, fechas (`Desde` / `Hasta`) y **Buscador**.
* **Repuestos:**
  * Inventario con control de cantidades, costos y estados editables (`Disponible`, `Pendiente`, `Asociado`).
  * Indicadores de repuestos sin asociar frente a asociados, más filtros y **Buscador**.
* **Combustible:**
  * Registro de cargas con volumen, costo total, odómetro y rendimiento manual (`L/km` o `L/mi`), gráfico de evolución y filtros por vehículo y fechas.
* **Historial y Ajustes:**
  * Consulta cronológica unificada de actividad y configuración de preferencias locales, respaldo/restauración y modo claro/oscuro con efecto vidrio (*glassmorphism*) y fondos dinámicos por sección (`css/images/`).

## Arquitectura y requisitos técnicos

* **Renderizado 100 % DOM:** toda la interfaz se construye mediante APIs nativas del DOM (`document.createElement`, `appendChild`, `textContent` y utilidades en `js/components/common/dom.js`), sin plantillas HTML en cadenas de texto.
* **Almacenamiento y PWA:** persistencia local en **IndexedDB** (`js/data/db.js` y `js/data/storage.js`), manifiesto en `manifest.webmanifest` y Service Worker (`sw.js`) con estrategia *network-first* para código/estilos/documentos y caché de respaldo para recursos estáticos.

## Estructura del proyecto

```text
├── index.html
├── manifest.webmanifest
├── sw.js
├── assets/
│   └── vehicles/
├── css/
│   ├── tokens.css
│   ├── layout.css
│   ├── components.css
│   └── images/
├── js/
│   ├── main.js
│   ├── router.js
│   ├── data/
│   │   ├── catalog.js
│   │   ├── storage.js
│   │   └── db.js
│   ├── domain/
│   │   ├── formatters.js
│   │   ├── validators.js
│   │   ├── calculations.js
│   │   ├── backup.js
│   │   └── repository.js
│   └── components/
│       ├── common/
│       └── views/
└── vendor/
    └── chart.umd.min.js
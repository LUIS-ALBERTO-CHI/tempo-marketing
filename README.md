# Tempo · Horas extra de Marketing

Banco de horas del equipo. Astro + React en el cliente, API en `/api/entries` y Postgres en Neon.

Cada registro es una cantidad de horas en una fecha («obtuve 5 horas», «voy a tomar 2 el viernes»), sin hora
de inicio ni de fin, y es de uno de dos tipos: **horas extra**, que se abonan al saldo del integrante (por ejemplo,
un evento fuera de horario), u **horas usadas**, que se descuentan (salir temprano, entrar tarde). El saldo
disponible es la suma de todas las horas extra menos todas las usadas, sin importar el mes. No se pueden
usar más horas de las disponibles.

La pestaña **Equipo** muestra el historial completo (todos los meses) con el saldo después de cada registro,
y los **cambios recientes**: quién creó, editó o eliminó cada registro y cómo era antes. Lo eliminado se
conserva ahí. Como la app no tiene inicio de sesión, «quién» es el nombre que la persona elige en el
formulario (se recuerda en su navegador); sirve de referencia, no de prueba.

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:4321
```

Sin `DATABASE_URL`, el servidor de desarrollo usa un Postgres embebido (PGlite) guardado en `.data/`,
así que la app funciona sin configurar nada. Para trabajar contra Neon, copia `.env.example` a `.env`
y pega tu cadena de conexión.

## Publicar en Vercel con Neon

1. Sube el proyecto a un repositorio e impórtalo en Vercel (detecta Astro automáticamente).
2. En el proyecto de Vercel: **Storage → Create Database → Neon**. Eso crea la variable `DATABASE_URL`.
3. Vuelve a desplegar. La tabla `entries` se crea sola en la primera petición.

Para usar esa misma base en local: `vercel link` y luego `vercel env pull .env`.

## Dónde está cada cosa

| Archivo | Contenido |
| --- | --- |
| `src/components/Tempo.tsx` | Toda la interfaz |
| `src/components/controls.tsx` | Controles de la app (lista desplegable, calendario, selector de mes, control segmentado), montados sobre shadcn/ui |
| `src/components/lottie.tsx` | Reproductor de animaciones Lottie (se descarga aparte, solo cuando hace falta) |
| `src/assets/lottie/` | Las animaciones en formato Lottie: `sin-registros.json` (tablas vacías) y `guardado.json` (aviso al guardar). Se pueden sustituir por otras de LottieFiles con el mismo nombre |
| `src/components/ui/` | Componentes de [shadcn/ui](https://ui.shadcn.com) generados con su CLI (`npx shadcn@latest add …`); configuración en `components.json` |
| `src/styles/globals.css` | Tailwind y el tema de shadcn/ui con los colores de Tempo |
| `src/styles/tempo.css` | Estilos del resto de la app: encabezado, tarjetas, tablas, botones, etiquetas y skeletons |
| `src/lib/team.ts` | Integrantes del equipo y cálculo de duración y saldo |
| `src/lib/db.ts` | Conexión a Neon y esquema de las tablas; convierte sola las tablas del formato anterior (con hora de inicio y fin) |
| `src/lib/entries.ts` | Validación y consultas SQL |
| `src/pages/api/entries/` | Endpoints `GET`/`POST` y `PUT`/`DELETE` (las escrituras llevan `?author=`) |
| `src/pages/api/changes.ts` | Endpoint `GET` del registro de cambios |

Conviven dos hojas de estilo. `tempo.css` se inyecta dentro de la capa CSS `legacy` (ver `src/pages/index.astro`),
por debajo de las capas de Tailwind, para que sus reglas generales (`button`, `svg`, `table`…) no deformen los
componentes de shadcn/ui. Por lo mismo no se importa el reinicio de estilos de Tailwind (Preflight): `globals.css`
reinicia solo los elementos de shadcn.

La API no tiene autenticación: quien tenga la URL puede leer y modificar registros.

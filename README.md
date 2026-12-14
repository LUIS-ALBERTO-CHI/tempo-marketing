# Tempo · Horas extra de Marketing

Banco de horas del equipo. Astro + React en el cliente, API en `/api/entries` y Postgres en Neon.

Cada registro es de uno de dos tipos: **horas extra**, que se abonan al saldo del integrante (por ejemplo,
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
| `src/styles/tempo.css` | Estilos (los del diseño original, más la etiqueta de tipo) |
| `src/lib/team.ts` | Integrantes del equipo y cálculo de duración y saldo |
| `src/lib/db.ts` | Conexión a Neon y esquema de la tabla |
| `src/lib/entries.ts` | Validación y consultas SQL |
| `src/pages/api/entries/` | Endpoints `GET`/`POST` y `PUT`/`DELETE` (las escrituras llevan `?author=`) |
| `src/pages/api/changes.ts` | Endpoint `GET` del registro de cambios |

La API no tiene autenticación: quien tenga la URL puede leer y modificar registros.

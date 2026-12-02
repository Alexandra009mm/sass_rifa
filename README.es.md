# Sortia — Plataforma SaaS Multi-Tenant de Rifas Personalizables

Sortia es una plataforma SaaS multi-tenant diseñada con **Next.js 16 (App Router)**, **TypeScript en modo estricto**, **Tailwind CSS v4**, **Drizzle ORM** y **Supabase** (PostgreSQL, Auth, Storage y Realtime).

Centraliza la creación, personalización visual y operación de múltiples rifas digitales desde un único repositorio, una única aplicación y una base de datos PostgreSQL aislada mediante Row-Level Security (RLS).

> English documentation: [README.md](./README.md)

## Capacidades principales

- **Aislamiento multi-tenant real**: Esquema único aislado por `client_id`, llaves foráneas compuestas, verificación de membresías activas en servidor y políticas RLS en PostgreSQL (`rol app_executor` sin `BYPASSRLS` con `SET LOCAL ROLE`).
- **Control de acceso basado en roles**:
  - `SUPER_ADMIN` (con MFA TOTP `aal2` obligatorio): administra clientes, invita operadores, crea/configura rifas, diseña páginas públicas y piezas promocionales en el Estudio de Diseño y consulta la auditoría inmutable.
  - `CLIENT_OPERATOR`: panel operativo simple exclusivo para sus rifas asignadas (reservas, confirmación/rechazo de pagos, liberación de vencidas, descarga de promociones y enlace público).
  - `PUBLIC_BUYER`: participa sin registrarse en `/r/[slug]`, visualiza disponibilidad en tiempo real y realiza reservas atómicas protegidas contra concurrencia e idempotencia.
- **Concurrencia e idempotencia**: Bloqueos pesimistas ordenados por `sort_order`, índice único parcial en asignaciones activas, clave `Idempotency-Key` con verificación de hash y _rate limiting_ persistente en PostgreSQL.
- **Personalización segura y promociones reales**: Temas JSONB versionados (`DRAFT`/`PUBLISHED`) validados con Zod (sin HTML/CSS/JS arbitrario), vista previa móvil/escritorio y generación determinista de imágenes PNG (`1080×1080` y `1080×1920`) con código QR funcional almacenadas en Supabase Storage.
- **Configuración para Colombia**: Interfaz 100% en español, precios enteros en `COP`, formato `es-CO`, visualización en `America/Bogota` y persistencia en UTC.

## Puesta en marcha local

Consulta [docs/deployment/local-development.md](./docs/deployment/local-development.md) para la guía completa.

```bash
npm install
npx supabase start
cp .env.example .env.local # Copia las claves locales de `npx supabase status`
npx supabase db reset --yes
npm run db:seed
npm run dev
```

## Limitaciones conocidas

- La confirmación de pagos es manual por parte del operador (sin pasarela de pagos integrada).
- No automatiza la selección de ganadores.
- En planes gratuitos sin tareas cron frecuentes, el vencimiento de reservas opera mediante limpieza transaccional perezosa al consultar/reservar y liberación manual por el operador.
- Antes de operar rifas comerciales reales en Colombia se deben validar los permisos legales aplicables (Coljuegos / autoridades locales).

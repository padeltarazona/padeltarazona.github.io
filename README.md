# Pádel Tarazona · Automatización del club

Este repositorio contiene la aplicación completa para pruebas locales y la demostración pública de Tarazona de la Mancha, Albacete.

- [Portada](https://padeltarazona00-design.github.io/padeltarazona.github.io/) y [demo interactiva](https://padeltarazona00-design.github.io/padeltarazona.github.io/demo.html). GitHub Pages sirve los archivos estáticos de la raíz. La demo simula usuarios, reservas y pagos con datos ficticios guardados en el navegador.
- La aplicación con cuentas, sesiones, disponibilidad compartida y pagos usa React, Django y PostgreSQL. Requiere Docker Compose o un servidor propio. GitHub Pages no ejecuta Python.
- Las reservas son privadas por defecto. El titular puede abrirlas al reservar o desde Reservas, indicando un nivel mínimo y máximo. Pueden unirse hasta tres jugadores adicionales sin repetir el pago de la pista.

Este repositorio es público. Mantén las claves, las bases de datos y las fotos de clientes fuera de Git. La plantilla .env.example contiene únicamente valores de desarrollo y campos vacíos.

## Descargar el proyecto

```sh
git clone https://github.com/padeltarazona00-design/padeltarazona.github.io.git
cd padeltarazona.github.io
```

## Arranque local con Docker Compose

1. Copiar .env.example como .env. Asignar valores aleatorios distintos a SECRET_KEY y PGPASSWORD. Se puede generar cada valor con `python -c "import secrets;print(secrets.token_hex(40))"`. Mantener Stripe y SMTP sin configurar para pruebas gratuitas.
2. Ejecutar `docker compose up --build -d` y comprobar `docker compose ps`.
3. Ejecutar `docker compose exec api python manage.py createsuperuser`. Usar el mismo correo en minúsculas como usuario y correo.
4. Entrar en http://localhost:8080/admin/ y revisar las tres pistas de Tarazona de la Mancha, Albacete. Si no había pistas, la migración crea Pista 1, Pista 2 y Pista 3. Con DEBUG=1 se habilitan a coste cero para pruebas. Con DEBUG=0 quedan desactivadas hasta configurar sus precios y activarlas. Revisar las tarifas antes de reutilizar datos locales en producción. Las instalaciones con pistas existentes se conservan.
5. Abrir http://localhost:8080/ en otra sesión, registrarse y reservar. Comprobar la ocupación desde otro navegador. Para las pruebas automáticas usar `docker compose exec api python manage.py test` con una base de pruebas aislada.

## Desarrollo sin Docker

Con Python 3.12 y PostgreSQL 16, configurar en el entorno SECRET_KEY, PGHOST, PGUSER, PGDATABASE, PGPASSWORD y DEBUG=1. Usar ORIGIN=http://127.0.0.1:5173. Desde backend instalar requirements.txt en un entorno virtual y ejecutar python manage.py migrate, python manage.py createsuperuser y python manage.py runserver. En otra terminal, desde frontend con Node 24, ejecutar npm ci y npm run dev. Entrar por http://127.0.0.1:5173. Para compilar usar npm run build.

## Componentes y decisiones provisionales

- frontend contiene React, TypeScript, Tailwind y Vite. Caddy sirve el frontend compilado, recursos de administración y el proxy de Django en el mismo origen.
- backend/domain contiene la generación de horarios, solapamientos y nivel. backend/club gestiona el acceso, las operaciones, el panel Django y las migraciones. Los datos se guardan en PostgreSQL y las fotos en un volumen privado.
- Un cliente modifica su perfil y ve sus reservas. El grupo Profesor permite consultar la agenda completa sin datos personales. El superusuario gestiona pistas, campos adicionales de texto, usuarios, resultados y torneos. La lista administrativa de reservas es de consulta.
- Las reservas de 90 minutos comienzan cada media hora entre apertura y cierre de cada pista, en Europe/Madrid. Tres filas de ocupación con restricción única por pista y hora se crean en una transacción. El cuadrante se actualiza mediante SSE con comprobaciones cada dos segundos. El flujo ocupa un hilo por conexión. Medir carga antes de abrir al público.
- Solo los usuarios identificados ven perfiles deportivos. Los resultados los introduce el administrador en Match, con cuatro jugadores, marcador y pareja ganadora. El nivel inicial de 0 a 7 evoluciona con Elo por parejas y valoraciones de rivales de 1 a 5. Las valoraciones recalculan el historial. Inscripción individual a torneos. Sin cuadro automático.
- El administrador crea Tournament y se encola un aviso por jugador activo. El proceso jobs ejecuta syncclub cada minuto. Configurar EMAIL_HOST, EMAIL_USER, EMAIL_PASSWORD y FROM_EMAIL solo tras validar destinatarios y permisos en un entorno de ensayo. SMTP usa STARTTLS en el puerto 587. Mantener una única instancia de jobs.
- Para cobros de prueba, configurar STRIPE_SECRET de pruebas, STRIPE_WEBHOOK y ORIGIN sin barra final. Registrar /api/stripe para checkout.session.completed y checkout.session.expired. Pago íntegro por el titular. El bloqueo dura hasta el pago o la expiración verificada de la sesión de 35 minutos. Las reservas pendientes sin identificador que no se recuperen requieren revisión manual de los registros y de Stripe. No liberar una pista sin verificar el cobro.

## Antes de usar datos o dinero reales

Confirmar horarios, precios, socios, permisos docentes, cancelaciones y privacidad de jugadores. Completar verificación y recuperación por correo, límites de acceso, anulación y devoluciones, gestión de incidencias de pago y pruebas con Stripe y SMTP de ensayo. Verificar Docker y la restauración de copias de PostgreSQL y media.

Para VPS configurar DEBUG=0, HOSTS y ORIGIN con el dominio definitivo. Terminar HTTPS en un proxy externo hacia 127.0.0.1:8080, conservar Host, sanear X-Forwarded-Proto y configurar SECURE_PROXY_SSL_HEADER solo con un proxy de confianza. Mantener los puertos de PostgreSQL y Django privados. Revisar python manage.py check --deploy, copias, permisos del usuario PostgreSQL, monitorización y capacidad antes de abrir el servicio.

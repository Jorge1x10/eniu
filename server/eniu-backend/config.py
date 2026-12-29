import os
from datetime import timedelta

from dotenv import load_dotenv

load_dotenv()

class Config:
    SECRET_KEY = os.getenv("SECRET_KEY")
    
    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL")

    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # Sin esto SQLAlchemy usa su default de 5 conexiones + 10 de overflow
    # *por proceso*: con varios workers de gunicorn son decenas de conexiones
    # contra una Postgres pequeña, que tiene un tope bajo. El pool se
    # dimensiona a los threads de cada worker (ver gunicorn.conf.py), no al
    # servicio entero.
    #
    # `pool_pre_ping` es lo que evita el error intermitente clásico de un
    # Postgres administrado: la base cierra conexiones ociosas y el pool no
    # se entera hasta que una petición real falla con "server closed the
    # connection unexpectedly". Con el ping, la conexión muerta se descarta y
    # se reemplaza antes de usarla. `pool_recycle` la rota antes de que la
    # base decida cerrarla.
    #
    # Los argumentos de pool sólo aplican a Postgres: el pool que SQLAlchemy
    # usa para SQLite (el de las pruebas) no los acepta.
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
        "pool_recycle": int(os.getenv("DB_POOL_RECYCLE", "280")),
    }
    if (SQLALCHEMY_DATABASE_URI or "").startswith(("postgres://", "postgresql://", "postgresql+")):
        SQLALCHEMY_ENGINE_OPTIONS.update({
            "pool_size": int(os.getenv("DB_POOL_SIZE", "2")),
            "max_overflow": int(os.getenv("DB_MAX_OVERFLOW", "3")),
        })

    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")
    # Una sola duración para cada tipo de token, sin importar cómo se entró
    # (correo, Google, Apple o registro). Antes el login por correo daba un
    # refresh de 2 horas y los demás el default de 30 días: en la app móvil,
    # quien entraba con correo tenía que volver a iniciar sesión cada 2 horas.
    #
    # El refresh largo no deja una sesión robada viva para siempre: cada token
    # lleva `auth_version`, y cambiar la contraseña o "cerrar las demás
    # sesiones" lo sube e invalida todos los anteriores (ver jwt_security.py).
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(
        minutes=int(os.getenv("JWT_ACCESS_TOKEN_MINUTES", "60"))
    )
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(
        days=int(os.getenv("JWT_REFRESH_TOKEN_DAYS", "30"))
    )

    # Cuántos proxies hay entre el cliente y gunicorn. Render pone uno (su
    # balanceador) y añade la IP real del cliente al final de X-Forwarded-For.
    # Sin esto `request.remote_addr` es la IP del balanceador, y el rate
    # limiter —que cuenta por IP— metía a todos los usuarios en el mismo
    # contador: diez logins por minuto para el servicio entero.
    #
    # Si se pone un CDN delante (Cloudflare, por ejemplo) hay que subirlo a 2.
    # Con 0 no se confía en la cabecera, que es lo correcto sin proxy: de lo
    # contrario cualquiera podría inventarse la IP y saltarse los límites.
    TRUSTED_PROXY_COUNT = int(os.getenv("TRUSTED_PROXY_COUNT", "1"))

    # Avisos de pedidos nuevos al teléfono (app/modules/push). Sólo salen si
    # algún teléfono los activó. EXPO_ACCESS_TOKEN es opcional: hace falta
    # sólo si en expo.dev se activó "Enhanced push security".
    PUSH_NOTIFICATIONS_ENABLED = os.getenv("PUSH_NOTIFICATIONS_ENABLED", "true").lower() != "false"
    EXPO_ACCESS_TOKEN = os.getenv("EXPO_ACCESS_TOKEN", "")
    # Sólo para pruebas locales; vacío = el servicio de Expo.
    EXPO_PUSH_URL = os.getenv("EXPO_PUSH_URL", "")

    # Versiones de la app móvil (ver app/modules/system/client_version.py y
    # docs/API_VERSIONING.md). Vacías no bloquean ni sugieren nada.
    #
    # MOBILE_MIN_VERSION: por debajo de esta, la API responde 426 y la app
    # pide actualizar. Se puede afinar por plataforma con los *_IOS/*_ANDROID,
    # porque Apple y Google no aprueban las versiones el mismo día: subir la
    # mínima antes de que la nueva esté en una tienda deja a esa plataforma
    # sin app que funcione.
    #
    # MOBILE_LATEST_VERSION: la última publicada. Por debajo, la app sugiere
    # actualizar sin bloquear.
    MOBILE_MIN_VERSION = os.getenv("MOBILE_MIN_VERSION", "")
    MOBILE_MIN_VERSION_IOS = os.getenv("MOBILE_MIN_VERSION_IOS", "")
    MOBILE_MIN_VERSION_ANDROID = os.getenv("MOBILE_MIN_VERSION_ANDROID", "")
    MOBILE_LATEST_VERSION = os.getenv("MOBILE_LATEST_VERSION", "")
    MOBILE_LATEST_VERSION_IOS = os.getenv("MOBILE_LATEST_VERSION_IOS", "")
    MOBILE_LATEST_VERSION_ANDROID = os.getenv("MOBILE_LATEST_VERSION_ANDROID", "")
    MOBILE_STORE_URL_IOS = os.getenv(
        "MOBILE_STORE_URL_IOS", "https://apps.apple.com/app/id6806468732"
    )
    MOBILE_STORE_URL_ANDROID = os.getenv(
        "MOBILE_STORE_URL_ANDROID",
        "https://play.google.com/store/apps/details?id=com.eniu.app",
    )
    FRONTEND_URL = os.getenv("FRONTEND_URL", os.getenv("FRONT", "http://localhost:5173")).rstrip("/")
    CORS_ORIGINS = [
        origin.strip().rstrip("/")
        for origin in os.getenv(
            "CORS_ORIGINS",
            ",".join([
                "http://localhost:5173",
                "http://127.0.0.1:5173",
                "http://localhost:8081",
                "http://127.0.0.1:8081",
                "http://192.168.1.165:8081",
            ]),
        ).split(",")
        if origin.strip()
    ]
    PASSWORD_RESET_SECRET_KEY = os.getenv("PASSWORD_RESET_SECRET_KEY")
    PASSWORD_RESET_TOKEN_MINUTES = int(os.getenv("PASSWORD_RESET_TOKEN_MINUTES", "15"))
    MAIL_HOST = os.getenv("MAIL_HOST")
    MAIL_PORT = int(os.getenv("MAIL_PORT", "587"))
    MAIL_USERNAME = os.getenv("MAIL_USERNAME")
    MAIL_PASSWORD = os.getenv("MAIL_PASSWORD")
    MAIL_FROM = os.getenv("MAIL_FROM", "no-reply@eniu.app")
    MAIL_USE_TLS = os.getenv("MAIL_USE_TLS", "true").lower() in {"1", "true", "yes", "on"}
    MAIL_SUPPRESS_SEND = False
    # Keep this value stable: changing it invalidates opaque analytics keys.
    ANALYTICS_TOKEN_SECRET = os.getenv("ANALYTICS_TOKEN_SECRET") or SECRET_KEY

    # Set REDIS_URL (e.g. redis://...) once the API runs on more than one
    # instance: it upgrades both the rate limiter and the response cache
    # below from single-process, in-memory storage to a shared backend.
    # Without it everything still works for a single-instance deployment.
    REDIS_URL = os.getenv("REDIS_URL")
    RATELIMIT_STORAGE_URI = os.getenv("RATELIMIT_STORAGE_URI") or REDIS_URL or "memory://"
    RATELIMIT_HEADERS_ENABLED = True

    # Short-lived server-side cache for the public menu endpoint, which is
    # what QR scans hit. Cuts repeat DB work during traffic spikes at the
    # cost of edits taking up to this many seconds to show publicly.
    CACHE_TYPE = "RedisCache" if REDIS_URL else "SimpleCache"
    CACHE_REDIS_URL = REDIS_URL
    PUBLIC_MENU_CACHE_SECONDS = int(os.getenv("PUBLIC_MENU_CACHE_SECONDS", "20"))

    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")
    # Audiencias válidas del identity token de Apple: el bundle id en apps
    # nativas y el Services ID si algún día se agrega el flujo web. Lista
    # separada por comas.
    APPLE_CLIENT_IDS = [
        value.strip()
        for value in os.getenv("APPLE_CLIENT_IDS", "com.eniu.app").split(",")
        if value.strip()
    ]
    # Credenciales de la clave privada de Sign in with Apple (Keys, en el portal
    # de desarrollador). Apple obliga a revocar la sesión cuando el usuario
    # borra su cuenta, y su API de revocación exige firmar un client secret con
    # esta clave. Sin las tres, el borrado sigue funcionando pero no revoca.
    APPLE_TEAM_ID = os.getenv("APPLE_TEAM_ID")
    APPLE_KEY_ID = os.getenv("APPLE_KEY_ID")
    # El .p8 viaja en una variable de entorno, donde los saltos de línea suelen
    # llegar escapados; sin deshacerlos la clave no se puede leer.
    APPLE_PRIVATE_KEY = (os.getenv("APPLE_PRIVATE_KEY") or "").replace("\\n", "\n")
    # Prefer a restricted Stripe key (rk_) scoped to the resources used here.
    STRIPE_API_KEY = os.getenv("STRIPE_API_KEY")
    STRIPE_WEBHOOK_SECRET = os.getenv("STRIPE_WEBHOOK_SECRET")
    STRIPE_API_VERSION = os.getenv("STRIPE_API_VERSION", "2026-06-24.dahlia")
    STRIPE_ESSENTIAL_LOOKUP_KEY = os.getenv(
        "STRIPE_ESSENTIAL_LOOKUP_KEY",
        "eniu_essential_monthly",
    )
    # Pro: Esencial más pedidos y mesas. Mientras no exista un precio activo
    # con esta clave en Stripe, contratar Pro desde la web responde 503.
    STRIPE_PRO_LOOKUP_KEY = os.getenv("STRIPE_PRO_LOOKUP_KEY", "eniu_pro_monthly")
    # Vender una suscripción digital a un consumidor de la UE o del Reino Unido
    # obliga a cobrar el IVA de su país y a declararlo (OSS en la UE, HMRC en
    # el Reino Unido). Stripe Tax lo calcula, pero sólo si está activado en la
    # cuenta y con las jurisdicciones registradas: pedirlo aquí antes de eso
    # hace que Checkout responda un error y nadie pueda pagar.
    #
    # Por eso viene apagado y se enciende cuando la cuenta esté lista: Tax
    # activado, las jurisdicciones donde se declara dadas de alta, y el precio
    # del plan marcado con el código de impuesto de servicio digital.
    #
    # Mientras esté apagado se cobra sin IVA, que es correcto en México y una
    # infracción en Europa.
    STRIPE_AUTOMATIC_TAX = os.getenv("STRIPE_AUTOMATIC_TAX", "").lower() in {
        "1", "true", "yes", "on"
    }
    # Un consumidor europeo tiene catorce días para desistir de una compra a
    # distancia, salvo que renuncie a ese plazo a cambio de empezar a usar el
    # servicio de inmediato. La renuncia tiene que ser expresa, y la casilla de
    # Checkout es donde se recoge.
    #
    # Stripe exige una URL de términos configurada en Settings > Public
    # details para poder mostrarla; sin ella la petición falla, así que esto
    # también se enciende después de configurarlo.
    STRIPE_TERMS_CONSENT = os.getenv("STRIPE_TERMS_CONSENT", "").lower() in {
        "1", "true", "yes", "on"
    }
    # RevenueCat: las compras dentro de la app (App Store / Google Play). El
    # secreto es el valor que se escribe en el panel de RevenueCat como cabecera
    # `Authorization` del webhook; sin él el endpoint responde 503 en vez de
    # aceptar entregas sin verificar.
    REVENUECAT_WEBHOOK_AUTH = os.getenv("REVENUECAT_WEBHOOK_AUTH")
    # Las pruebas en sandbox llegan al mismo webhook que las compras reales.
    # Aceptarlas en producción dejaría regalar el plan de pago con una cuenta de
    # prueba de Apple, así que se ignoran salvo que se active a propósito.
    REVENUECAT_ALLOW_SANDBOX = (os.getenv("REVENUECAT_ALLOW_SANDBOX", "").lower()
                                in {"1", "true", "yes", "on"})
    # Base de los menús publicados: de aquí sale el `/m/<slug>` que la app mete
    # dentro del código QR. Dos condiciones que no son obvias y que ya rompieron
    # los menús una vez:
    #   - Tiene que apuntar a donde se sirve la ruta `/m/<slug>`, que es el
    #     despliegue del panel (hoy menu.eniu.app), no al sitio público.
    #   - Ese mismo origen tiene que estar en CORS_ORIGINS: el menú se dibuja en
    #     el navegador del comensal y pide sus datos a esta API.
    # Cambiarla invalida los códigos QR ya impresos, así que se decide una vez.
    PUBLIC_WEB_BASE_URL = os.getenv(
        "PUBLIC_WEB_BASE_URL",
        os.getenv("FRONT", "http://localhost:5173"),
    ).rstrip("/")

    # Local disk is fine for a single instance but doesn't survive a
    # redeploy and can't be shared across instances. Set STORAGE_BACKEND=s3
    # to store uploads in an S3-compatible bucket instead (AWS S3,
    # Cloudflare R2, Backblaze B2, DigitalOcean Spaces, ...).
    STORAGE_BACKEND = os.getenv("STORAGE_BACKEND", "local")
    S3_BUCKET = os.getenv("S3_BUCKET")
    S3_PREFIX = os.getenv("S3_PREFIX", "")
    S3_REGION = os.getenv("S3_REGION", "auto")
    S3_ENDPOINT_URL = os.getenv("S3_ENDPOINT_URL")
    S3_ACCESS_KEY_ID = os.getenv("S3_ACCESS_KEY_ID")
    S3_SECRET_ACCESS_KEY = os.getenv("S3_SECRET_ACCESS_KEY")
    # Whatever serves that bucket's objects publicly, e.g. a custom domain
    # on a public R2 bucket or a CloudFront distribution in front of S3.
    S3_PUBLIC_BASE_URL = os.getenv("S3_PUBLIC_BASE_URL")

    # Flask bufferea el cuerpo de la petición en memoria, así que este número
    # es también el pico de RAM que una sola subida puede reservar. En una
    # instancia de 512 MB, unas pocas subidas simultáneas al tope se comen el
    # margen entero. Se deja el valor histórico como default y se expone por
    # entorno para poder bajarlo sin desplegar código.
    MAX_CONTENT_LENGTH = int(os.getenv("MAX_UPLOAD_MB", "26")) * 1024 * 1024
    BUSINESS_UPLOAD_FOLDER = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "uploads",
        "businesses"
    )
    PRODUCT_UPLOAD_FOLDER = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "uploads",
        "products"
    )
    CATALOGUE_COVER_FOLDER = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "uploads",
        "catalogue-covers"
    )
    CATALOGUE_BACKGROUND_FOLDER = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "uploads",
        "catalogue-backgrounds"
    )
    CATALOGUE_SPLASH_FOLDER = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "uploads",
        "catalogue-splashes"
    )

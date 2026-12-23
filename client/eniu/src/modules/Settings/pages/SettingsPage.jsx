import { useEffect, useMemo, useState } from "react";
import { Building2, Languages, CreditCard, LogOut, Moon, ShieldCheck, Sun, UserRound } from "lucide-react";
import { Link, useNavigate } from "react-router";

import { useBusiness } from "../../Business/services/useBusiness";
import { useAuth } from "../../auth/hooks/useAuth";
import { useApi } from "../../auth/services/useApi";
import { usePlan } from "../../auth/hooks/usePlan";
import PasswordField from "../components/PasswordField";
import { getStoredTheme, saveTheme } from "../utils/theme";
import { PRIVACY_URL } from "../../../constants/legal";
import { useTranslation } from "react-i18next";

import { currentLocale, formatCurrency, formatDate } from "../../../i18n/formats";
import { currencyOptions, preferredCurrency, timezoneOptions } from "../../../i18n/regions";
import { useLanguage } from "../../../i18n/languageContext";

const LANGUAGE_OPTIONS = [
  { code: "es", label: "Español" },
  { code: "en", label: "English" },
];

const TABS = [
  { id: "profile", label: "Perfil", icon: UserRound },
  { id: "business", label: "Negocio", icon: Building2 },
  { id: "billing", label: "Plan y facturación", icon: CreditCard },
  { id: "security", label: "Seguridad", icon: ShieldCheck },
];

export default function SettingsPage() {
  const { t } = useTranslation();

  // Permite enlazar directo a una pestaña, por ejemplo desde el candado de una
  // función que el plan no incluye.
  const [activeTab, setActiveTab] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get("tab");
    return TABS.some((tab) => tab.id === requested) ? requested : "profile";
  });
  const { user, setUser, logout } = useAuth();
  const { selectedBusiness, updateBusiness, isLoadingBusinesses } = useBusiness();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  if (!user) return <div className="rounded-2xl bg-white p-6 text-[#666666]">{t("Cargando configuración...")}</div>;

  return (
    <section className="mx-auto w-full max-w-6xl space-y-6 pb-10">
      <header>
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#8A7420]">{t("Tu cuenta")}</p>
        <h1 className="mt-2 text-3xl font-bold text-[#111111] sm:text-4xl">{t("Configuración")}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#666666]">{t("Administra tus datos, el negocio seleccionado y la seguridad de tu cuenta.")}</p>
      </header>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <ThemeToggle />
        <LanguageToggle />
      </div>

      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div className="h-fit rounded-2xl border border-[#E9DDB7] bg-white p-2 shadow-sm" role="tablist" aria-label={t("Secciones de configuración")}>
          {/* El rótulo se traduce aquí: en TABS se congelaría al importar. */}
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" role="tab" aria-selected={activeTab === id} onClick={() => setActiveTab(id)} className={`flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-4 py-3 text-left font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#E8C93D] ${activeTab === id ? "bg-[#FFE05A] text-[#111111]" : "text-[#555555] hover:bg-[#FFF8DE]"}`}>
              <Icon size={18} /> {t(label)}
            </button>
          ))}
        </div>

        <div role="tabpanel">
          {activeTab === "profile" && <ProfileForm user={user} setUser={setUser} />}
          {activeTab === "business" && <BusinessSettings key={selectedBusiness?.id || "no-business"} business={selectedBusiness} isLoading={isLoadingBusinesses} updateBusiness={updateBusiness} />}
          {activeTab === "business" && selectedBusiness && !isLoadingBusinesses && <UsageModeSettings key={`mode-${selectedBusiness.id}`} business={selectedBusiness} updateBusiness={updateBusiness} onUpgrade={() => { navigate("/dashboard/settings?tab=billing&plan=pro"); setActiveTab("billing"); }} />}
          {activeTab === "billing" && <BillingSettings user={user} setUser={setUser} />}
          {activeTab === "security" && <SecuritySettings user={user} onLogout={handleLogout} />}
        </div>
      </div>

      <p className="text-center text-xs text-[#777777]">
        <a href={PRIVACY_URL} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-4 hover:text-[#111111]">{t("Aviso de privacidad")}</a>
      </p>
    </section>
  );
}

/**
 * Importe del plan en la moneda del país desde el que se mira.
 *
 * Quién paga en qué moneda lo decide Stripe al cobrar, según dónde esté el
 * cliente. Aquí sólo se elige qué enseñar, y por eso la pantalla añade que el
 * cobro se hace en la moneda local cuando existe.
 */
function formatPlanPrice(price) {
  const currency = preferredCurrency(price.currencies, price.currency);
  return formatCurrency(price.currencies?.[currency] ?? price.amount, currency.toUpperCase());
}

/**
 * Lo que trae cada plan. Pro es Esencial más todo lo de atender: por eso su
 * texto sólo nombra lo que añade y no repite la lista de Esencial.
 */
const PLAN_TIERS = [
  {
    key: "essential",
    name: "ENIU Esencial",
    description: "Productos ilimitados, hasta 5 menús por negocio y 3 negocios, todas las plantillas y tipografías, portada y fondo, estadísticas completas y tu menú sin la insignia de Eniu.",
    cta: "Contratar Plan Esencial",
  },
  {
    key: "pro",
    name: "ENIU Pro",
    description: "Todo lo de Esencial, más pedidos desde el menú, mesas con QR, comanda, caja y pedidos para llevar o a domicilio.",
    cta: "Contratar Plan Pro",
  },
];

function BillingSettings({ user, setUser }) {
  const { t } = useTranslation();

  const { get: getSubscription, loading: subscriptionLoading } = useApi("billing/subscription");
  const checkoutApi = useApi("billing/checkout");
  const portalApi = useApi("billing/portal");
  const [plan, setPlan] = useState(user.plan || null);
  const [prices, setPrices] = useState({});
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const params = new URLSearchParams(window.location.search);
  const checkoutResult = params.get("billing");
  // Quien llega desde un aviso de "Incluido en Pro" viene a ver ese plan.
  const requested = params.get("plan");

  useEffect(() => {
    let active = true;
    getSubscription().then((response) => {
      if (!active) return;
      if (response.ok) {
        setPlan(response.data.plan);
        setPrices(response.data.prices || { essential: response.data.price || null });
        setUser((current) => current ? { ...current, plan: response.data.plan } : current);
      } else {
        setError(response.data?.message || t("No fue posible consultar tu suscripción."));
      }
    });
    return () => { active = false; };
  }, [getSubscription, setUser]);

  async function redirectTo(endpoint, body = {}) {
    setError("");
    const response = await endpoint.post(body);
    if (!response.ok || !response.data?.url) {
      setError(response.data?.message || t("No fue posible abrir Stripe."));
      return;
    }
    window.location.assign(response.data.url);
  }

  async function subscribe(planKey) {
    setPending(planKey);
    try {
      await redirectTo(checkoutApi, { plan: planKey });
    } finally {
      setPending(null);
    }
  }

  const active = Boolean(plan?.has_access);
  const currentKey = active ? plan?.key : null;
  const highlighted = currentKey || (requested === "essential" || requested === "pro" ? requested : "pro");
  const statusLabels = {
    active: t("Activa"),
    trialing: t("En prueba"),
    past_due: t("Pago pendiente"),
    unpaid: t("Sin pagar"),
    canceled: t("Cancelada"),
    incomplete: t("Pago incompleto"),
    inactive: t("Sin suscripción"),
  };
  const renewal = plan?.current_period_end
    ? formatDate(new Date(plan.current_period_end), { dateStyle: "long" })
    : null;
  const anyPrice = prices.essential || prices.pro;
  const multiCurrency = anyPrice?.currencies && Object.keys(anyPrice.currencies).length > 1;
  const buttonClass = "min-h-11 cursor-pointer rounded-xl px-5 py-3 font-bold disabled:cursor-not-allowed disabled:opacity-60";

  return <Card title={t("Plan y facturación")} description={t("Contrata y administra tu suscripción recurrente de ENIU mediante Stripe.")}>
    <div className="space-y-5">
      {checkoutResult === "success" && <p role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{t("Pago recibido. Estamos confirmando el estado de tu suscripción.")}</p>}
      {checkoutResult === "cancelled" && <p role="status" className="rounded-xl border border-[#E9DDB7] bg-[#FFF8DE] p-3 text-sm text-[#66540E]">{t("La contratación se canceló y no se realizó ningún cargo.")}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-[#555555]">{t("Estado")}:</span>
        <span className={`w-fit rounded-full px-3 py-1 text-xs font-bold ${active ? "bg-green-100 text-green-800" : "bg-[#F3F3F3] text-[#555555]"}`}>{subscriptionLoading ? t("Consultando...") : statusLabels[plan?.status] || plan?.status || t("Sin suscripción")}</span>
        {renewal && <span className="text-sm text-[#555555]">{plan.cancel_at_period_end ? t("Acceso disponible hasta") : t("Próxima renovación")}: <strong>{renewal}</strong></span>}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {PLAN_TIERS.map((tier) => {
          const price = prices[tier.key];
          const isCurrent = currentKey === tier.key;
          const isHighlighted = highlighted === tier.key;
          return (
            <div key={tier.key} className={`flex flex-col rounded-2xl border p-5 ${isHighlighted ? "border-[#E8C93D] bg-[#FFF8DE]" : "border-[#E9DDB7] bg-white"}`}>
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-bold uppercase tracking-[0.16em] text-[#8A7420]">{t(tier.name)}</p>
                {isCurrent && <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800">{t("Tu plan")}</span>}
              </div>
              {/* El importe viene de Stripe y no escrito aquí: con más de una
                  moneda una cifra fija sería incorrecta para media audiencia, y
                  además quedaría atrás en cuanto cambie. */}
              {price
                ? <p className="mt-2 text-3xl font-black text-[#111111]">{formatPlanPrice(price)} <span className="text-base font-semibold text-[#666666]">{t("al mes")}</span></p>
                : <p className="mt-2 text-sm text-[#777777]">{subscriptionLoading ? t("Consultando...") : t("Precio no disponible por ahora")}</p>}
              <p className="mt-3 flex-1 text-sm leading-6 text-[#555555]">{t(tier.description)}</p>
              {!active && (
                <button type="button" disabled={Boolean(pending) || subscriptionLoading || !price} onClick={() => subscribe(tier.key)} className={`mt-5 ${buttonClass} ${isHighlighted ? "bg-[#FFE05A] text-[#111111] hover:bg-[#E8C93D]" : "border border-[#D9D9D9] bg-white text-[#111111] hover:bg-[#F7F3E4]"}`}>
                  {pending === tier.key ? t("Preparando...") : t(tier.cta)}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {multiCurrency && <p className="text-xs text-[#777777]">{t("Se cobra en tu moneda local cuando está disponible.")}</p>}
      <Feedback error={error} />
      {active && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button type="button" disabled={portalApi.loading} onClick={() => redirectTo(portalApi)} className={`${buttonClass} bg-[#FFE05A] text-[#111111] hover:bg-[#E8C93D]`}>{portalApi.loading ? t("Abriendo...") : t("Administrar suscripción")}</button>
          {/* Cambiar de plan con una suscripción viva se hace en el portal: un
              segundo checkout crearía otra suscripción y cobraría dos veces. */}
          {currentKey === "essential" && <p className="text-sm text-[#555555]">{t("Para pasar a Pro, cambia de plan desde Administrar suscripción.")}</p>}
        </div>
      )}
      <p className="text-xs leading-5 text-[#777777]">{t("El cobro es recurrente mensual. Stripe procesa el pago y permite actualizar el método de pago o cancelar desde su portal seguro.")}</p>
    </div>
  </Card>;
}

function ThemeToggle() {
  const { t } = useTranslation();

  const [isDark, setIsDark] = useState(() => getStoredTheme() === "dark");

  function toggleTheme() {
    const nextIsDark = !isDark;
    saveTheme(nextIsDark ? "dark" : "light");
    setIsDark(nextIsDark);
  }

  return (
    <div className="flex min-h-16 items-center justify-between gap-4 rounded-2xl border border-[#E9DDB7] bg-white px-4 py-3 shadow-sm sm:max-w-sm">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F8E8AE] text-[#111111]">
          {isDark ? <Moon size={19} /> : <Sun size={19} />}
        </span>
        <span>
          <span className="block text-sm font-bold text-[#111111]">{t("Modo oscuro")}</span>
          <span className="block text-xs text-[#777777]">{t("Apariencia del panel")}</span>
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={t("Modo oscuro")}
        onClick={toggleTheme}
        className={`relative h-7 w-13 shrink-0 cursor-pointer rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#E8C93D] focus:ring-offset-2 ${isDark ? "bg-[#FFE05A]" : "bg-[#B8B8B8]"}`}
      >
        <span className={`theme-toggle-thumb absolute left-0 top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${isDark ? "translate-x-7" : "translate-x-1"}`} />
      </button>
    </div>
  );
}

/**
 * Elige el idioma de Eniu.
 *
 * La preferencia se guarda en la cuenta y no sólo en este navegador: es lo que
 * hace que el idioma siga al usuario a la app móvil y que los correos salgan
 * en el que eligió.
 */
function LanguageToggle() {
  const { t } = useTranslation();
  const { language, changeLanguage, isSaving } = useLanguage();
  const [error, setError] = useState("");

  async function choose(value) {
    setError("");
    const response = await changeLanguage(value);
    if (response && !response.success) {
      setError(response.message || t("No pudimos guardar los cambios."));
    }
  }

  return (
    <div className="flex min-h-16 flex-col justify-center gap-3 rounded-2xl border border-[#E9DDB7] bg-white px-4 py-3 shadow-sm sm:max-w-sm">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F8E8AE] text-[#111111]">
            <Languages size={19} />
          </span>
          <span>
            <span className="block text-sm font-bold text-[#111111]">{t("Idioma")}</span>
            <span className="block text-xs text-[#777777]">{t("En toda la app y en los correos")}</span>
          </span>
        </div>
        <div className="flex shrink-0 gap-1 rounded-xl bg-[#F7F3E4] p-1" role="group" aria-label={t("Idioma")}>
          {LANGUAGE_OPTIONS.map(({ code, label }) => (
            <button
              key={code}
              type="button"
              onClick={() => choose(code)}
              disabled={isSaving}
              aria-pressed={language === code}
              className={`min-h-9 cursor-pointer rounded-lg px-3 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                language === code ? "bg-[#FFE05A] text-[#111111]" : "text-[#666666] hover:bg-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {error && <p role="alert" className="text-xs font-semibold text-red-700">{error}</p>}
    </div>
  );
}

function Card({ title, description, children }) {
  return <div className="rounded-2xl border border-[#E9DDB7] bg-white p-5 shadow-sm sm:p-7"><h2 className="text-2xl font-bold text-[#111111]">{title}</h2>{description && <p className="mt-2 text-sm leading-6 text-[#666666]">{description}</p>}<div className="mt-6">{children}</div></div>;
}

function Field({ label, error, help, readOnly = false, ...props }) {
  const descriptionId = `${props.id}-description`;
  return <div><label htmlFor={props.id} className="mb-2 block text-sm font-semibold text-[#2A2A2A]">{label}</label><input {...props} readOnly={readOnly} aria-invalid={Boolean(error)} aria-describedby={(error || help) ? descriptionId : undefined} className={`min-h-11 w-full rounded-xl border border-[#D9D9D9] px-4 py-3 outline-none transition focus:border-[#E8C93D] focus:ring-2 focus:ring-[#FFE05A]/50 ${readOnly ? "cursor-not-allowed bg-[#F3F3F3] text-[#777777]" : "bg-white"}`} />{(error || help) && <span id={descriptionId} role={error ? "alert" : undefined} className={`mt-1 block text-xs ${error ? "text-red-700" : "text-[#777777]"}`}>{error || help}</span>}</div>;
}

function SelectField({ label, help, options, ...props }) {
  const descriptionId = `${props.id}-description`;
  return <div><label htmlFor={props.id} className="mb-2 block text-sm font-semibold text-[#2A2A2A]">{label}</label><select {...props} aria-describedby={help ? descriptionId : undefined} className="min-h-11 w-full rounded-xl border border-[#D9D9D9] bg-white px-4 py-3 outline-none transition focus:border-[#E8C93D] focus:ring-2 focus:ring-[#FFE05A]/50">{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>{help && <span id={descriptionId} className="mt-1 block text-xs text-[#777777]">{help}</span>}</div>;
}

function Feedback({ error, success }) {
  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>;
  if (success) return <p role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{success}</p>;
  return null;
}

function PrimaryButton({ loading, children }) {
  const { t } = useTranslation();
  return <button type="submit" disabled={loading} className="min-h-11 cursor-pointer rounded-xl bg-[#FFE05A] px-5 py-3 font-bold text-[#111111] transition hover:bg-[#E8C93D] disabled:cursor-not-allowed disabled:opacity-60">{loading ? t("Guardando...") : children}</button>;
}

function DeleteAccountCard({ user, onLogout }) {
  const { t } = useTranslation();

  const { request, loading } = useApi("users/me");
  const hasPassword = Boolean((user.auth_methods || {}).password);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  // Con contraseña se pide la contraseña; quien entró con Google o Apple no
  // tiene ninguna, y exigírsela lo dejaría sin poder borrar su cuenta.
  const ready = hasPassword ? value.length > 0 : value.trim().toUpperCase() === "ELIMINAR";

  async function submit(event) {
    event.preventDefault();
    if (loading || !ready) return;
    setError("");
    const response = await request({
      method: "DELETE",
      data: hasPassword ? { password: value } : { confirmation: value },
    });
    if (!response.ok) {
      setError(response.data?.message || t("No fue posible eliminar la cuenta."));
      return;
    }
    onLogout();
  }

  return (
    <div className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm sm:p-7">
      <h2 className="text-2xl font-bold text-red-800">{t("Eliminar cuenta")}</h2>
      <p className="mt-2 text-sm leading-6 text-[#666666]">
       {t("Se eliminan tus negocios, menús, productos y fotos, y tus menús publicados dejan de estar disponibles. Si tienes una suscripción activa se cancela antes de borrar nada.")} <strong>{t("No se puede deshacer.")}</strong>
      </p>
      <form onSubmit={submit} className="mt-6 space-y-5" noValidate>
        {hasPassword
          ? <PasswordField id="delete-account-password" label={t("Confirma con tu contraseña")} autoComplete="current-password" value={value} onChange={(event) => { setValue(event.target.value); setError(""); }} />
          : <Field id="delete-account-confirmation" label={t("Escribe ELIMINAR para confirmar")} value={value} autoComplete="off" onChange={(event) => { setValue(event.target.value); setError(""); }} help={t("Tu cuenta usa Google o Apple, así que no tiene contraseña.")} />}
        <Feedback error={error} />
        <button type="submit" disabled={loading || !ready} className="min-h-11 cursor-pointer rounded-xl border border-red-700 bg-red-600 px-5 py-3 font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">
          {loading ? "Eliminando..." : t("Eliminar mi cuenta")}
        </button>
      </form>
    </div>
  );
}

function ProfileForm({ user, setUser }) {
  const { t } = useTranslation();

  const { patch, loading } = useApi("users/me");
  const [form, setForm] = useState({ name: user.name || "", username: user.username || "", phone_number: user.phone_number || "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function update(event) { setForm((current) => ({ ...current, [event.target.name]: event.target.value })); setError(""); setSuccess(""); }
  async function submit(event) {
    event.preventDefault(); if (loading) return;
    const username = form.username.trim();
    if (username && (username.length < 4 || username.length > 50)) { setError(t("El nombre de usuario debe tener entre 4 y 50 caracteres")); return; }
    const response = await patch({ name: form.name.trim(), username, phone_number: form.phone_number.trim() });
    if (!response.ok) { setError(response.status === 409 ? t("Ese nombre de usuario o teléfono ya está en uso.") : response.data?.message || t("No fue posible guardar el perfil.")); return; }
    setUser(response.data.user);
    setForm({ name: response.data.user.name || "", username: response.data.user.username || "", phone_number: response.data.user.phone_number || "" });
    setError("");
    setSuccess(t("Tu perfil se actualizó correctamente."));
  }

  const displayName = user.name || user.username || user.email;
  return <Card title={t("Mi perfil")} description={t("El correo no puede modificarse hasta contar con un proceso de verificación seguro.")}>
    <div className="mb-6 flex items-center gap-4 rounded-2xl bg-[#FFF8DE] p-4">{user.profile_picture ? <img src={user.profile_picture} alt={t("Foto de {{name}}", { name: displayName })} referrerPolicy="no-referrer" className="h-14 w-14 rounded-full object-cover" /> : <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#FFE05A] text-xl font-bold">{displayName.charAt(0).toUpperCase()}</div>}<div><p className="font-bold text-[#111111]">{displayName}</p><p className="mt-1 text-xs text-[#777777]">{t("La foto se administra mediante tu proveedor de acceso.")}</p></div></div>
    <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2" noValidate>
      <Field id="profile-name" name="name" label={t("Nombre visible")} autoComplete="name" maxLength={50} value={form.name} onChange={update} />
      <Field id="profile-username" name="username" label={t("Nombre de usuario")} autoComplete="username" maxLength={50} value={form.username} onChange={update} help={t("Letras, números, puntos y guion bajo.")} />
      <Field id="profile-phone" name="phone_number" label={t("Teléfono")} type="tel" autoComplete="tel" maxLength={20} value={form.phone_number} onChange={update} />
      <Field id="profile-email" label={t("Correo electrónico")} type="email" autoComplete="email" value={user.email} readOnly help={t("Solo lectura por seguridad.")} />
      <div className="space-y-4 sm:col-span-2"><Feedback error={error} success={success} /><PrimaryButton loading={loading}>{t("Guardar perfil")}</PrimaryButton></div>
    </form>
  </Card>;
}

function BusinessSettings({ business, isLoading, updateBusiness }) {
  const { t } = useTranslation();

  const { patch, loading } = useApi(business ? `businesses/${business.id}` : "");
  const [form, setForm] = useState(() => business ? { name: business.name || "", description: business.description || "", phone: business.phone || "", whatsapp: business.whatsapp || "", address: business.address || "", currency: business.currency || "MXN", timezone: business.timezone || "America/Mexico_City" } : null);
  const [error, setError] = useState(""); const [success, setSuccess] = useState("");
  // Trescientas monedas y cuatrocientas zonas: construirlas en cada tecleo
  // del formulario se nota, y no cambian mientras no cambie el idioma.
  const locale = currentLocale();
  const currencies = useMemo(() => currencyOptions(locale).map((item) => ({ value: item.code, label: item.label })), [locale]);
  const timezones = useMemo(() => timezoneOptions().map((zone) => ({ value: zone, label: zone })), []);

  if (isLoading) return <Card title={t("Mi negocio")}><p className="text-[#666666]">{t("Cargando negocio seleccionado...")}</p></Card>;
  if (!business || !form) return <Card title={t("Mi negocio")} description={t("Selecciona o crea un negocio desde el selector del dashboard para configurar sus datos.")}><Link to="/dashboard" className="inline-flex min-h-11 items-center rounded-xl bg-[#FFE05A] px-5 font-bold text-[#111111]">{t("Ir al inicio")}</Link></Card>;

  function update(event) { setForm((current) => ({ ...current, [event.target.name]: event.target.value })); setError(""); setSuccess(""); }
  async function submit(event) {
    event.preventDefault(); if (loading) return;
    if (!form.name.trim()) { setError(t("El nombre del negocio es obligatorio.")); return; }
    const payload = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()])); payload.currency = payload.currency.toUpperCase();
    const response = await patch(payload);
    if (!response.ok) { setError(response.data?.message || t("No fue posible guardar el negocio.")); return; }
    updateBusiness(response.data.business); setError(""); setSuccess(t("Los datos del negocio se actualizaron correctamente."));
  }

  return <Card title={t("Mi negocio")} description={t("Editando la información esencial de {{name}}.", { name: business.name })}><form onSubmit={submit} className="grid gap-5 sm:grid-cols-2" noValidate>
    <Field id="business-name" name="name" label={t("Nombre del negocio")} maxLength={64} required value={form.name} onChange={update} />
    <SelectField id="business-currency" name="currency" label={t("Moneda")} value={form.currency} onChange={update} options={currencies} help={t("En esta moneda ven los precios tus clientes.")} />
    <Field id="business-phone" name="phone" label={t("Teléfono")} type="tel" autoComplete="tel" maxLength={20} value={form.phone} onChange={update} />
    <Field id="business-whatsapp" name="whatsapp" label={t("WhatsApp")} type="tel" autoComplete="tel" maxLength={20} value={form.whatsapp} onChange={update} />
    <Field id="business-address" name="address" label={t("Dirección")} maxLength={500} value={form.address} onChange={update} />
    <SelectField id="business-timezone" name="timezone" label={t("Zona horaria")} value={form.timezone} onChange={update} options={timezones} help={t("Decide dónde empieza y termina el día en tus analíticas.")} />
    <label className="block sm:col-span-2"><span className="mb-2 block text-sm font-semibold text-[#2A2A2A]">{t("Descripción")}</span><textarea id="business-description" name="description" rows={4} maxLength={2000} value={form.description} onChange={update} className="w-full resize-y rounded-xl border border-[#D9D9D9] bg-white px-4 py-3 outline-none focus:border-[#E8C93D] focus:ring-2 focus:ring-[#FFE05A]/50" /></label>
    <div className="space-y-4 sm:col-span-2"><Feedback error={error} success={success} /><PrimaryButton loading={loading}>{t("Guardar negocio")}</PrimaryButton></div>
  </form></Card>;
}

/**
 * Elige si el negocio usa Eniu sólo como menú o también para recibir pedidos.
 *
 * Es una decisión del negocio, aparte del plan: con Pro se puede preferir el
 * menú solo, y entonces Pedidos, Mesas y Caja dejan de estorbar en el panel.
 * Sin Pro, "Menú y pedidos" lleva a contratarlo en vez de guardarse.
 */
function UsageModeSettings({ business, updateBusiness, onUpgrade }) {
  const { t } = useTranslation();
  const { limits } = usePlan();
  const { patch, loading } = useApi(`businesses/${business.id}`);
  const [error, setError] = useState("");
  const planHasOrders = Boolean(limits.allow_orders);
  const current = business.menu_only || !planHasOrders ? "menu" : "orders";

  async function choose(mode) {
    if (loading || mode === current) return;
    setError("");
    if (mode === "orders" && !planHasOrders) {
      onUpgrade();
      return;
    }
    if (mode === "menu" && !window.confirm(t("Tus clientes ya no podrán pedir desde la mesa, para llevar ni a domicilio. Tus mesas y ajustes se guardan por si vuelves."))) return;
    const response = await patch({ menu_only: mode === "menu" });
    if (!response.ok) {
      setError(response.data?.message || t("No pudimos guardar el cambio. Revisa tu conexión e inténtalo de nuevo."));
      return;
    }
    updateBusiness(response.data.business);
  }

  const options = [
    { mode: "menu", title: t("Solo menú"), body: t("Tus clientes ven tu menú y tus precios desde el QR o el enlace. No piden desde el celular.") },
    { mode: "orders", title: t("Menú y pedidos"), body: t("Pedidos desde la mesa, para llevar y a domicilio, con mesas y QR, comanda y caja."), badge: planHasOrders ? null : t("Con Pro") },
  ];

  return <Card title={t("Cómo usas Eniu")} description={t("Puedes cambiarlo cuando quieras. No se borra nada.")}>
    <div role="radiogroup" aria-label={t("Cómo usas Eniu")} className="grid gap-4 sm:grid-cols-2">
      {options.map((option) => {
        const selected = current === option.mode;
        return (
          <button
            key={option.mode}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={loading}
            onClick={() => choose(option.mode)}
            className={`flex cursor-pointer flex-col items-start rounded-2xl border p-5 text-left transition disabled:cursor-wait disabled:opacity-70 ${selected ? "border-[#E8C93D] bg-[#FFF8DE] ring-2 ring-[#FFE05A]/60" : "border-[#E9DDB7] bg-white hover:bg-[#FFFCF0]"}`}
          >
            <span className="flex w-full items-center justify-between gap-3">
              <span className="text-base font-bold text-[#111111]">{option.title}</span>
              {option.badge && <span className="rounded-full bg-[#111111] px-2.5 py-0.5 text-xs font-bold text-[#FFE05A]">{option.badge}</span>}
            </span>
            <span className="mt-2 text-sm leading-6 text-[#555555]">{option.body}</span>
          </button>
        );
      })}
    </div>
    {error && <div className="mt-4"><Feedback error={error} /></div>}
  </Card>;
}

function SecuritySettings({ user, onLogout }) {
  const { t } = useTranslation();

  const passwordApi = useApi("auth/password"); const sessionsApi = useApi("auth/sessions/revoke");
  const [form, setForm] = useState({ current: "", next: "", confirmation: "" });
  const [error, setError] = useState(""); const [success, setSuccess] = useState("");
  const methods = user.auth_methods || { password: true, google: Boolean(user.profile_picture) };
  function keepCurrentSession(data) { localStorage.setItem("access_token", data.access_token); localStorage.setItem("refresh_token", data.refresh_token); }
  async function submit(event) {
    event.preventDefault(); if (passwordApi.loading) return;
    if (form.next.length < 8 || form.next.length > 128 || !form.next.trim()) { setError(t("La nueva contraseña debe tener entre 8 y 128 caracteres.")); return; }
    if (form.next !== form.confirmation) { setError(t("Las contraseñas no coinciden.")); return; }
    const response = await passwordApi.patch({ current_password: form.current, new_password: form.next });
    if (!response.ok) { setError(response.data?.message || t("No fue posible cambiar la contraseña.")); return; }
    keepCurrentSession(response.data); setForm({ current: "", next: "", confirmation: "" }); setError(""); setSuccess(t("Contraseña actualizada. Las sesiones anteriores fueron cerradas."));
  }
  async function revoke() {
    if (sessionsApi.loading) return; setError(""); setSuccess("");
    const response = await sessionsApi.post({});
    if (!response.ok) { setError(response.data?.message || t("No fue posible cerrar las sesiones.")); return; }
    keepCurrentSession(response.data); setSuccess(t("Las demás sesiones fueron cerradas."));
  }
  return <div className="space-y-6">
    <Card title={t("Contraseña y acceso")} description={t("Métodos activos: {{methods}}.", { methods: [methods.password && t("contraseña"), methods.google && "Google"].filter(Boolean).join(t(" y ")) || t("sin identificar") })}>
      {methods.password ? <form onSubmit={submit} className="space-y-5" noValidate>
        <PasswordField id="current-password" label={t("Contraseña actual")} autoComplete="current-password" value={form.current} onChange={(event) => { setForm({ ...form, current: event.target.value }); setError(""); setSuccess(""); }} />
        <div className="grid gap-5 sm:grid-cols-2"><PasswordField id="settings-new-password" label={t("Nueva contraseña")} autoComplete="new-password" value={form.next} onChange={(event) => { setForm({ ...form, next: event.target.value }); setError(""); setSuccess(""); }} help={t("Entre 8 y 128 caracteres.")} /><PasswordField id="settings-confirm-password" label={t("Confirmar contraseña")} autoComplete="new-password" value={form.confirmation} onChange={(event) => { setForm({ ...form, confirmation: event.target.value }); setError(""); setSuccess(""); }} /></div>
        <Feedback error={error} success={success} /><PrimaryButton loading={passwordApi.loading}>{t("Cambiar contraseña")}</PrimaryButton>
      </form> : <div className="rounded-xl bg-[#FFF8DE] p-4 text-sm leading-6 text-[#2A2A2A]">{t("Tu cuenta usa Google. Para establecer una contraseña local, verifica tu correo mediante")} <Link to="/forgot-password" className="font-bold underline underline-offset-4">{t("recuperación de contraseña")}</Link>.</div>}
    </Card>
    <Card title={t("Sesiones")} description={t("Puedes cerrar el acceso en otros dispositivos sin salir de este.")}>
      {!methods.password && <Feedback error={error} success={success} />}
      <div className="flex flex-col gap-3 sm:flex-row"><button type="button" onClick={revoke} disabled={sessionsApi.loading} className="min-h-11 cursor-pointer rounded-xl border border-[#111111] px-5 py-3 font-bold text-[#111111] hover:bg-[#F8E8AE] disabled:cursor-not-allowed disabled:opacity-60">{sessionsApi.loading ? "Cerrando..." : t("Cerrar las demás sesiones")}</button><button type="button" onClick={onLogout} className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-700 bg-red-600 px-5 py-3 font-bold text-white transition hover:bg-red-700"><LogOut size={18} /> {t("Cerrar sesión")}</button></div>
    </Card>
    <DeleteAccountCard user={user} onLogout={onLogout} />
  </div>;
}

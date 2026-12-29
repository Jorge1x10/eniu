import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SettingsPage from "./SettingsPage";
import { LanguageProvider } from "../../../i18n/LanguageProvider";

const mocks = vi.hoisted(() => ({
  auth: {}, business: {}, handlers: {}, navigate: vi.fn(),
}));

vi.mock("../../auth/hooks/useAuth", () => ({ useAuth: () => mocks.auth }));
vi.mock("../../Business/services/useBusiness", () => ({ useBusiness: () => mocks.business }));
vi.mock("../../auth/services/useApi", () => ({
  useApi: (route) => ({
    loading: false,
    get: () => mocks.handlers[`${route}:get`]?.() ?? Promise.resolve({ ok: false, data: {} }),
    patch: (data) => mocks.handlers[route]?.(data),
    post: (data) => mocks.handlers[route]?.(data),
  }),
}));
vi.mock("react-router", async (importOriginal) => ({ ...(await importOriginal()), useNavigate: () => mocks.navigate }));

const userData = { id: "user-1", name: "Jorge", username: "jorge", phone_number: "3312345678", email: "jorge@example.com", profile_picture: null, auth_methods: { password: true, google: false } };
const businessData = { id: "business-1", name: "Café ENIU", description: "Café local", phone: "", whatsapp: "", address: "Centro", currency: "MXN", timezone: "America/Mexico_City" };

// Con el proveedor de idioma, igual que en `main.jsx`: el selector de idioma
// de esta pantalla lo necesita para saber cuál está activo.
function renderPage() {
  return render(
    <MemoryRouter>
      <LanguageProvider>
        <SettingsPage />
      </LanguageProvider>
    </MemoryRouter>,
  );
}

describe("SettingsPage", () => {
  beforeEach(() => {
    mocks.navigate.mockReset();
    mocks.auth = { user: userData, setUser: vi.fn(), logout: vi.fn() };
    mocks.business = { selectedBusiness: businessData, updateBusiness: vi.fn(), isLoadingBusinesses: false };
    mocks.handlers = {};
    localStorage.clear();
    document.documentElement.dataset.theme = "light";
  });

  it("activa y conserva el modo oscuro desde el slider", async () => {
    const interaction = userEvent.setup();
    renderPage();
    const themeSwitch = screen.getByRole("switch", { name: "Modo oscuro" });
    expect(themeSwitch).toHaveAttribute("aria-checked", "false");

    await interaction.click(themeSwitch);

    expect(themeSwitch).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem("eniu_theme")).toBe("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  });

  it("renderiza Perfil, Negocio y Seguridad con los datos iniciales", async () => {
    const interaction = userEvent.setup(); renderPage();
    expect(screen.getByRole("tab", { name: "Perfil" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Correo electrónico")).toHaveValue("jorge@example.com");
    await interaction.click(screen.getByRole("tab", { name: "Negocio" }));
    expect(screen.getByLabelText("Nombre del negocio")).toHaveValue("Café ENIU");
    await interaction.click(screen.getByRole("tab", { name: "Seguridad" }));
    expect(screen.getByText(/Métodos activos: contraseña/)).toBeInTheDocument();
  });

  it("guarda el perfil y muestra conflicto de nombre de usuario", async () => {
    const interaction = userEvent.setup();
    mocks.handlers["users/me"] = vi.fn().mockResolvedValueOnce({ ok: false, status: 409, data: {} }).mockResolvedValueOnce({ ok: true, data: { user: { ...userData, username: "nuevo.usuario" } } });
    renderPage();
    await interaction.clear(screen.getByLabelText("Nombre de usuario")); await interaction.type(screen.getByLabelText("Nombre de usuario"), "nuevo.usuario");
    await interaction.click(screen.getByRole("button", { name: "Guardar perfil" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ya está en uso");
    await interaction.click(screen.getByRole("button", { name: "Guardar perfil" }));
    expect(await screen.findByRole("status")).toHaveTextContent("actualizó correctamente");
    expect(mocks.auth.setUser).toHaveBeenCalled();
  });

  it("actualiza solo el negocio seleccionado", async () => {
    const interaction = userEvent.setup();
    mocks.handlers["businesses/business-1"] = vi.fn().mockResolvedValue({ ok: true, data: { business: { ...businessData, phone: "3399999999" } } });
    renderPage(); await interaction.click(screen.getByRole("tab", { name: "Negocio" }));
    await interaction.type(screen.getByLabelText("Teléfono"), "3399999999");
    await interaction.click(screen.getByRole("button", { name: "Guardar negocio" }));
    expect(mocks.handlers["businesses/business-1"]).toHaveBeenCalledWith(expect.objectContaining({ name: "Café ENIU", phone: "3399999999" }));
    expect(mocks.business.updateBusiness).toHaveBeenCalled();
  });

  it("con Pro deja usar Eniu solo como menú", async () => {
    const interaction = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mocks.auth.user = { ...userData, plan: { key: "pro", has_access: true, limits: { allow_orders: true } } };
    mocks.handlers["businesses/business-1"] = vi.fn().mockResolvedValue({ ok: true, data: { business: { ...businessData, menu_only: true } } });
    renderPage(); await interaction.click(screen.getByRole("tab", { name: "Negocio" }));
    expect(screen.getByRole("radio", { name: /Menú y pedidos/ })).toHaveAttribute("aria-checked", "true");
    await interaction.click(screen.getByRole("radio", { name: /Solo menú/ }));
    expect(mocks.handlers["businesses/business-1"]).toHaveBeenCalledWith({ menu_only: true });
    expect(mocks.business.updateBusiness).toHaveBeenCalledWith(expect.objectContaining({ menu_only: true }));
  });

  it("sin Pro, elegir pedidos lleva a contratar Pro", async () => {
    const interaction = userEvent.setup();
    const prices = { essential: { amount: 99, currency: "mxn" }, pro: { amount: 299, currency: "mxn" } };
    mocks.handlers["billing/subscription:get"] = () => Promise.resolve({ ok: true, data: { plan: { key: "free", has_access: false, status: "inactive" }, prices } });
    mocks.handlers["billing/checkout"] = vi.fn().mockResolvedValue({ ok: false, data: { message: "Stripe no responde" } });
    renderPage(); await interaction.click(screen.getByRole("tab", { name: "Negocio" }));
    expect(screen.getByRole("radio", { name: /Solo menú/ })).toHaveAttribute("aria-checked", "true");
    await interaction.click(screen.getByRole("radio", { name: /Menú y pedidos/ }));
    expect(mocks.navigate).toHaveBeenCalledWith("/dashboard/settings?tab=billing&plan=pro");
    const button = await screen.findByRole("button", { name: "Contratar Plan Pro" });
    await waitFor(() => expect(button).toBeEnabled());
    await interaction.click(button);
    expect(mocks.handlers["billing/checkout"]).toHaveBeenCalledWith({ plan: "pro" });
    expect(await screen.findByText("Stripe no responde")).toBeInTheDocument();
  });

  it("valida, cambia la contraseña y reemplaza la sesión", async () => {
    const interaction = userEvent.setup();
    mocks.handlers["auth/password"] = vi.fn().mockResolvedValue({ ok: true, data: { access_token: "new-access", refresh_token: "new-refresh" } });
    renderPage(); await interaction.click(screen.getByRole("tab", { name: "Seguridad" }));
    await interaction.type(screen.getByLabelText("Contraseña actual"), "CurrentPass1");
    await interaction.type(screen.getByLabelText("Nueva contraseña"), "short");
    await interaction.type(screen.getByLabelText("Confirmar contraseña"), "short");
    await interaction.click(screen.getByRole("button", { name: "Cambiar contraseña" }));
    expect(screen.getByRole("alert")).toHaveTextContent("8 y 128");
    await interaction.clear(screen.getByLabelText("Nueva contraseña")); await interaction.type(screen.getByLabelText("Nueva contraseña"), "NewPassword1");
    await interaction.clear(screen.getByLabelText("Confirmar contraseña")); await interaction.type(screen.getByLabelText("Confirmar contraseña"), "NewPassword1");
    await interaction.click(screen.getByRole("button", { name: "Cambiar contraseña" }));
    expect(await screen.findByRole("status")).toHaveTextContent("sesiones anteriores");
    expect(localStorage.getItem("access_token")).toBe("new-access");
  });

  it("muestra un estado claro cuando no hay negocio", async () => {
    mocks.business = { selectedBusiness: null, updateBusiness: vi.fn(), isLoadingBusinesses: false };
    const interaction = userEvent.setup(); renderPage(); await interaction.click(screen.getByRole("tab", { name: "Negocio" }));
    expect(screen.getByText(/Selecciona o crea un negocio/)).toBeInTheDocument();
  });
});

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProductsPage from "./ProductsPage";

const mocks = vi.hoisted(() => ({ products: {}, categories: {}, catalogue: {} }));

vi.mock("../../Business/services/useBusiness", () => ({
  useBusiness: () => ({ businesses: [{ id: "b-1" }], selectedBusiness: { id: "b-1" }, selectBusiness: vi.fn() }),
}));
vi.mock("../../auth/hooks/usePlan", () => ({
  usePlan: () => ({ limits: { max_products_per_catalogue: null }, isWithin: () => true }),
}));
vi.mock("../services/productService", async (importOriginal) => ({
  ...(await importOriginal()),
  useProductService: () => mocks.products,
}));
vi.mock("../services/categoryService", () => ({ useCategoryService: () => mocks.categories }));
vi.mock("../services/catalogueService", () => ({ useCatalogueService: () => mocks.catalogue }));

const latte = { id: "p-1", name: "Latte", price: "55.00", is_available: true, category_id: null, pictures: [] };
const pan = { id: "p-2", name: "Pan de elote", price: "40.00", is_available: false, category_id: null, pictures: [] };

function renderPage(path = "/dashboard/businesses/b-1/catalogues/c-1/products") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/dashboard/businesses/:businessId/catalogues/:catalogueId/products" element={<ProductsPage />} /></Routes>
    </MemoryRouter>,
  );
}

describe("ProductsPage · disponibilidad", () => {
  beforeEach(() => {
    mocks.products = {
      list: vi.fn(async () => ({ ok: true, data: { products: [latte, pan] } })),
      update: vi.fn(async (id, data) => ({ ok: true, data: { product: { ...(id === latte.id ? latte : pan), ...data } } })),
      create: vi.fn(),
      remove: vi.fn(),
    };
    mocks.categories = { list: vi.fn(async () => ({ ok: true, data: { categories: [] } })) };
    mocks.catalogue = { getOne: vi.fn(async () => ({ ok: true, data: { catalogue: { name: "Carta" } } })) };
  });

  it("filtra por agotados con cuántos hay en cada opción", async () => {
    renderPage();
    const filter = await screen.findByRole("group", { name: "Filtrar por disponibilidad" });
    expect(within(filter).getAllByRole("button").map((button) => button.textContent)).toEqual(["Todos 2", "Disponibles 1", "Agotados 1"]);
    await userEvent.click(within(filter).getByRole("button", { name: /Agotados/ }));
    expect(screen.getByRole("heading", { name: "Pan de elote" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Latte" })).not.toBeInTheDocument();
  });

  it("abre ya filtrado desde la URL", async () => {
    renderPage("/dashboard/businesses/b-1/catalogues/c-1/products?estado=agotados");
    expect(await screen.findByRole("heading", { name: "Pan de elote" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Latte" })).not.toBeInTheDocument();
  });

  it("marca agotado sin abrir el editor", async () => {
    renderPage();
    const card = (await screen.findByRole("heading", { name: "Latte" })).closest("article");
    await userEvent.click(within(card).getByRole("button", { name: "Marcar agotado" }));
    expect(mocks.products.update).toHaveBeenCalledWith("p-1", { is_available: false });
    expect(within(card).getByText("Agotado")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Marcar disponible" })).toBeInTheDocument();
  });

  it("dice cuando no hay agotados y deja volver a todos", async () => {
    mocks.products.list = vi.fn(async () => ({ ok: true, data: { products: [latte] } }));
    renderPage("/dashboard/businesses/b-1/catalogues/c-1/products?estado=agotados");
    expect(await screen.findByRole("heading", { name: "No hay productos agotados." })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ver todos" }));
    expect(screen.getByRole("heading", { name: "Latte" })).toBeInTheDocument();
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import OpenStatus from "./OpenStatus";

describe("estado abierto/cerrado del menú", () => {
  it("sin horario no dice nada", () => {
    const { container } = render(<OpenStatus status={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("dice hasta qué hora está abierto o cuándo abre", () => {
    const { rerender } = render(<OpenStatus status={{ is_open: true, closes_at: "23:00" }} />);
    expect(screen.getByText("Abierto · Cierra a las 23:00")).toBeInTheDocument();
    rerender(<OpenStatus status={{ is_open: false, opens_at: "09:00", opens_in_days: 0, opens_day: "mon" }} />);
    expect(screen.getByText("Cerrado · Abre hoy a las 09:00")).toBeInTheDocument();
    rerender(<OpenStatus status={{ is_open: false, opens_at: "09:00", opens_in_days: 1, opens_day: "tue" }} />);
    expect(screen.getByText("Cerrado · Abre mañana a las 09:00")).toBeInTheDocument();
    rerender(<OpenStatus status={{ is_open: false, opens_at: "19:00", opens_in_days: 4, opens_day: "sat" }} />);
    expect(screen.getByText("Cerrado · Abre el sábado a las 19:00")).toBeInTheDocument();
    rerender(<OpenStatus status={{ is_open: false, opens_at: null, opens_in_days: null, opens_day: null }} />);
    expect(screen.getByText("Cerrado")).toBeInTheDocument();
  });
});

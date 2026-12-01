import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NumberedPagination } from "./NumberedPagination";

it("jumps to a valid custom page", () => {
  const onPageChange = vi.fn();
  render(<NumberedPagination page={599} totalPages={606} onPageChange={onPageChange} showPageJump />);
  const input = screen.getByRole("spinbutton", { name: "Go to page number" });
  fireEvent.change(input, { target: { value: "450" } });
  fireEvent.click(screen.getByRole("button", { name: "Go" }));
  expect(onPageChange).toHaveBeenCalledWith(450);
  fireEvent.change(input, { target: { value: "607" } });
  fireEvent.submit(screen.getByRole("button", { name: "Go" }).closest("form")!);
  expect(onPageChange).toHaveBeenCalledTimes(1);
});

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ImageUploadField } from "./ImageUploadField";

vi.mock("@/integrations/backend/client", () => ({
  backendClient: { storage: { from: () => ({
    list: async () => ({ data: [{ name: "transparent.webp" }], error: null }),
    getPublicUrl: (path: string) => ({ data: { publicUrl: `https://media.example/${path}` } }),
  }) } },
}));
vi.mock("./ImageQualityControls", () => ({
  ImageQualityControls: () => null,
  useImageQuality: () => ({ quality: { hd: false, maxDim: 1920 }, setQuality: vi.fn() }),
}));
afterEach(cleanup);

it("shows transparency in library and selected previews without changing the media URL", async () => {
  const url = "https://media.example/media-library/transparent.webp";
  const onChange = vi.fn();
  const { container } = render(<ImageUploadField value={url} onChange={onChange} folder="media-library" />);
  expect(container.querySelector(`img[src="${url}"]`)).toHaveClass("media-transparency-preview");
  fireEvent.click(screen.getByRole("button", { name: "Library", exact: true }));
  const item = await screen.findByTitle("media-library/transparent.webp");
  expect(item).toHaveClass("media-transparency-preview");
  expect(item.querySelector("img")).toHaveClass("object-contain");
  fireEvent.click(item);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith(url));
});

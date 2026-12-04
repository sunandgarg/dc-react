import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UploadOrUrlField } from "./UploadOrUrlField";

const { upload } = vi.hoisted(() => ({ upload: vi.fn(async () => ({ error: null })) }));
vi.mock("@/integrations/backend/client", () => ({ backendClient: { storage: { from: () => ({ upload, getPublicUrl: (path: string) => ({ data: { publicUrl: `https://example.test/${path}` } }) }) } } }));

describe("brochure upload", () => {
  it("accepts a valid PDF even when the browser reports a generic MIME type", async () => {
    const onChange = vi.fn();
    const { container } = render(<UploadOrUrlField label="Brochure (PDF)" value="" onChange={onChange} kind="file" folder="college-brochures" accept="application/pdf" maxSizeMb={20} />);
    const file = new File(["%PDF-1.7\n1 0 obj\n"], "brochure.PDF", { type: "application/octet-stream" });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await waitFor(() => expect(upload).toHaveBeenCalledWith(expect.stringMatching(/^college-brochures\//), file, expect.objectContaining({ contentType: "application/pdf" })));
    expect(onChange).toHaveBeenCalledWith(expect.stringContaining("/college-brochures/"));
    expect(screen.getByText(/PDF, up to 20 MB/)).toBeInTheDocument();
  });

  it("rejects a non-PDF dropped into the brochure field", async () => {
    upload.mockClear();
    const { container } = render(<UploadOrUrlField label="Brochure (PDF)" value="" onChange={vi.fn()} kind="file" folder="college-brochures" accept="application/pdf" />);
    const file = new File(["<html>not a PDF</html>"], "brochure.html", { type: "text/html" });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Upload" })).toBeEnabled());
    expect(upload).not.toHaveBeenCalled();
  });
});

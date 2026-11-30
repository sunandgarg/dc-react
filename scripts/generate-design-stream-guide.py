"""Add the UCEED paper-style DekhoCampus cover and page branding to the design workbook."""

from pathlib import Path

import pymupdf as fitz


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "scripts/assets/design-stream-workbook.pdf"
OUT = ROOT / "public/assets/design-stream-guide.pdf"
LOGO = ROOT / "public/brand/dekhocampus-blog-logo.png"
NAVY = (0.06, 0.10, 0.20)
ORANGE = (0.96, 0.38, 0.13)
MUTED = (0.30, 0.35, 0.43)
WHITE = (1, 1, 1)


def cover(page):
    page.draw_rect(fitz.Rect(0, 0, 456, 8), color=NAVY, fill=NAVY)
    page.insert_image(fitz.Rect(27, 38, 191, 77), filename=str(LOGO), keep_proportion=True)
    page.draw_line((27, 131), (91, 131), color=ORANGE, width=3)
    page.insert_text((27, 193), "Bachelor of Design", fontsize=31, fontname="hebo", color=NAVY)
    page.insert_text((27, 259), "Stream Guide", fontsize=46, fontname="hebo", color=ORANGE)
    page.insert_text((27, 302), "A student workbook for after Class 12", fontsize=15, color=NAVY)
    page.draw_rect(fitz.Rect(27, 350, 429, 430), color=(0.87, 0.90, 0.94), fill=(0.96, 0.97, 0.98))
    page.insert_text((42, 381), "5 design streams  |  5 short projects", fontsize=13, fontname="hebo", color=NAVY)
    page.insert_text((42, 406), "2 editable worksheets to compare your choices", fontsize=11, color=NAVY)
    page.insert_textbox(
        fitz.Rect(27, 480, 429, 560),
        "Try the projects on paper. Ask someone to test what you make, then use the worksheets to shortlist a stream and compare institutes.",
        fontsize=12, lineheight=1.45, color=NAVY,
    )
    page.insert_text((27, 694), "Prepared by DekhoCampus for independent student guidance.", fontsize=10, color=MUTED)
    page.draw_rect(fitz.Rect(0, 792, 456, 842), color=NAVY, fill=NAVY)
    page.insert_text((27, 822), "dekhocampus.com", fontsize=10, fontname="hebo", color=WHITE)


def brand_page(page):
    width, height = page.rect.width, page.rect.height
    # Expanding the MediaBox keeps the original links and editable worksheet fields intact.
    page.set_mediabox(fitz.Rect(0, -50, width, height + 68))
    height = page.rect.height
    page.draw_rect(fitz.Rect(0, 0, width, 8), color=NAVY, fill=NAVY)
    page.insert_image(fitz.Rect(27, 20, 164, 53), filename=str(LOGO), keep_proportion=True)
    page.insert_textbox(fitz.Rect(width - 170, 28, width - 27, 45), "B.DES WORKBOOK", fontsize=9, fontname="hebo", color=NAVY, align=fitz.TEXT_ALIGN_RIGHT)
    page.draw_line((27, 61), (width - 27, 61), color=(0.86, 0.89, 0.93), width=0.7)
    page.draw_rect(fitz.Rect(0, height - 50, width, height), color=NAVY, fill=NAVY)
    page.insert_text((27, height - 19), "dekhocampus.com  |  Design stream guide", fontsize=9, color=WHITE)


def main():
    doc = fitz.open(SOURCE)
    assert len(doc) == 8, "Expected the eight-page design workbook"
    original_widgets = sum(len(list(page.widgets() or [])) for page in doc)
    original_links = sum(len(page.get_links()) for page in doc)
    for page in doc:
        brand_page(page)
    cover(doc.new_page(pno=0, width=456, height=842))
    doc.set_metadata({**doc.metadata, "title": "Bachelor of Design Stream Guide | DekhoCampus", "author": "DekhoCampus"})
    doc.save(OUT, garbage=4, deflate=True)
    with fitz.open(OUT) as check:
        assert len(check) == 9
        assert sum(len(list(page.widgets() or [])) for page in check) == original_widgets
        assert sum(len(page.get_links()) for page in check) == original_links
        assert "Bachelor of Design" in check[0].get_text()
    print(OUT)


if __name__ == "__main__":
    main()

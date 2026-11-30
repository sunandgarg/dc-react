"""Prepare attributed UCEED study copies from IIT Bombay's official downloads.

Requires PyMuPDF. Publish the generated PDFs only after confirming reuse rights.
"""

import argparse
import hashlib
import re
import urllib.request
import zipfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse

import fitz


SOURCE = "https://www.uceed.iitb.ac.in/2026/downloads.html"
LOGO = Path(__file__).resolve().parents[1] / "public/brand/dekhocampus-blog-logo.png"
YEARS = range(2015, 2027)
NAVY = (0.06, 0.10, 0.20)
ORANGE = (0.96, 0.38, 0.13)


class DownloadLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.href = ""
        self.label = ""
        self.links = {}

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.href = dict(attrs).get("href", "")
            self.label = ""

    def handle_data(self, data):
        if self.href:
            self.label += data

    def handle_endtag(self, tag):
        if tag != "a" or not self.href:
            return
        label = " ".join(self.label.split())
        match = re.search(r"UCEED (20\d{2})", label)
        kind = "paper" if "Question Paper" in label else "key" if "answer key" in label.lower() else ""
        if match and kind and int(match[1]) in YEARS:
            url = urljoin(SOURCE, self.href).split("#", 1)[0]
            parsed = urlparse(url)
            if parsed.hostname != "www.uceed.iitb.ac.in" or not parsed.path.startswith("/2026/assets/downloads/qps/") or not parsed.path.endswith(".pdf"):
                raise ValueError(f"Unexpected download URL: {url}")
            if (int(match[1]), kind) in self.links:
                raise ValueError(f"Duplicate {match[1]} {kind}")
            self.links[int(match[1]), kind] = url
        self.href = ""


def get(url, path):
    if path.exists():
        data = path.read_bytes()
    else:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "DekhoCampus-resource-verifier/1.0"}), timeout=30) as response:
            if response.headers.get_content_type() != "application/pdf" or int(response.headers.get("Content-Length", "0")) > 30_000_000:
                raise ValueError(f"Unexpected PDF response: {url}")
            data = response.read(30_000_001)
        if len(data) > 30_000_000:
            raise ValueError(f"Oversized PDF: {url}")
        path.write_bytes(data)
    if not data.startswith(b"%PDF"):
        raise ValueError(f"Not a PDF: {url}")
    return fitz.open(stream=data, filetype="pdf")


def cover(doc, year, paper_pages, key_pages):
    page = doc.new_page(width=595, height=842)
    page.draw_rect(fitz.Rect(0, 0, 595, 9), color=NAVY, fill=NAVY)
    page.insert_image(fitz.Rect(38, 39, 235, 85), filename=str(LOGO), keep_proportion=True)
    page.draw_line(fitz.Point(39, 130), fitz.Point(104, 130), color=ORANGE, width=3)
    page.insert_text((39, 185), "UCEED", fontsize=36, fontname="hebo", color=NAVY)
    page.insert_text((39, 255), str(year), fontsize=66, fontname="hebo", color=ORANGE)
    page.insert_text((39, 303), "Question paper + final answer key", fontsize=18, fontname="hebo", color=NAVY)
    page.draw_rect(fitz.Rect(39, 342, 556, 410), color=(0.87, 0.90, 0.94), fill=(0.96, 0.97, 0.98))
    page.insert_text((54, 370), f"{paper_pages} paper pages", fontsize=12, fontname="hebo", color=NAVY)
    page.insert_text((54, 392), f"{key_pages} answer-key pages", fontsize=12, fontname="hebo", color=NAVY)
    page.insert_textbox(fitz.Rect(39, 445, 550, 540), "Attempt the paper first. Check the final answer key after you finish. Drawing and design responses are evaluated subjectively.", fontsize=12, lineheight=1.45, color=NAVY)
    page.insert_textbox(fitz.Rect(39, 592, 550, 657), "Official question paper and answer key published by IIT Bombay. This study copy is arranged by DekhoCampus. IIT Bombay has not endorsed or partnered with DekhoCampus.", fontsize=10, lineheight=1.35, color=(0.30, 0.35, 0.43))
    page.insert_text((39, 716), "Official source", fontsize=10, fontname="hebo", color=NAVY)
    page.insert_text((39, 735), SOURCE, fontsize=9, color=(0.12, 0.27, 0.70))
    page.insert_link({"kind": fitz.LINK_URI, "from": fitz.Rect(39, 721, 475, 743), "uri": SOURCE})
    page.draw_rect(fitz.Rect(0, 792, 595, 842), color=NAVY, fill=NAVY)
    page.insert_text((39, 822), "dekhocampus.com", fontsize=10, fontname="hebo", color=(1, 1, 1))


def add_section(doc, original, year, kind):
    for number in range(len(original)):
        source_page = original[number]
        width, height = source_page.rect.width, source_page.rect.height
        page = doc.new_page(width=width, height=height + 68)
        page.insert_image(fitz.Rect(25, 8, 148, 37), filename=str(LOGO), keep_proportion=True)
        page.insert_text((width - 153, 27), f"UCEED {year} | {kind}", fontsize=8, fontname="hebo", color=NAVY)
        page.draw_line(fitz.Point(25, 43), fitz.Point(width - 25, 43), color=(0.86, 0.89, 0.93), width=0.7)
        page.show_pdf_page(fitz.Rect(0, 45, width, height + 45), original, number)
        page.draw_line(fitz.Point(25, height + 52), fitz.Point(width - 25, height + 52), color=(0.86, 0.89, 0.93), width=0.7)
        page.insert_text((25, height + 64), "Source: IIT Bombay  |  dekhocampus.com", fontsize=7, color=(0.33, 0.37, 0.45))
        page.insert_text((width - 67, height + 64), f"{number + 1} / {len(original)}", fontsize=7, color=(0.33, 0.37, 0.45))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output_dir", type=Path)
    args = parser.parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    originals = args.output_dir / "originals"
    originals.mkdir(exist_ok=True)
    with urllib.request.urlopen(SOURCE, timeout=30) as response:
        links = DownloadLinks()
        links.feed(response.read().decode("utf-8"))
    if set(links.links) != {(year, kind) for year in YEARS for kind in ("paper", "key")}:
        raise ValueError("Official downloads page does not contain all 12 papers and keys")

    outputs = []
    for year in reversed(YEARS):
        sources = {}
        for kind in ("paper", "key"):
            url = links.links[year, kind]
            sources[kind] = get(url, originals / url.rsplit("/", 1)[1])
        result = fitz.open()
        cover(result, year, len(sources["paper"]), len(sources["key"]))
        add_section(result, sources["paper"], year, "QUESTION PAPER")
        add_section(result, sources["key"], year, "FINAL ANSWER KEY")
        out = args.output_dir / f"DekhoCampus_UCEED_{year}_Paper_and_Answer_Key.pdf"
        result.save(out, garbage=4, deflate=True)
        with fitz.open(out) as check:
            assert len(check) == 1 + sum(len(source) for source in sources.values())
            assert f"UCEED\n{year}" in check[0].get_text()
        outputs.append(out)
        print(year, "pages", len(result), "bytes", out.stat().st_size, "sha256", hashlib.sha256(out.read_bytes()).hexdigest())

    bundle = args.output_dir / "DekhoCampus_UCEED_2015_2026_All_Papers_and_Keys.zip"
    with zipfile.ZipFile(bundle, "w", compression=zipfile.ZIP_STORED) as archive:
        for out in outputs:
            archive.write(out, out.name)
        archive.writestr("SOURCE_AND_RIGHTS.txt", f"Official UCEED question papers and answer keys: {SOURCE}\nCopyright and original material: IIT Bombay. DekhoCampus study compilation; no IIT Bombay endorsement.\n")
    with zipfile.ZipFile(bundle) as check:
        assert check.testzip() is None and len(check.namelist()) == 13
    print("bundle", bundle.stat().st_size, "bytes")


if __name__ == "__main__":
    main()

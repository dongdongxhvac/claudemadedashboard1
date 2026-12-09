"""Render an HTML doc to PDF (landscape letter, CSS @page) + page count + PNG previews.
usage: python3 render.py docs_v2/x.html [out_prefix]"""
import sys, os, subprocess
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
src = os.path.abspath(sys.argv[1])
pre = sys.argv[2] if len(sys.argv) > 2 else os.path.splitext(os.path.basename(src))[0]
os.makedirs('/home/claude/v2/out', exist_ok=True)
pdf = f'/home/claude/v2/out/{pre}.pdf'
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.goto('file://' + src)
    pg.wait_for_timeout(600)
    pg.pdf(path=pdf, landscape=True, prefer_css_page_size=True, print_background=True)
    b.close()
n = len(PdfReader(pdf).pages)
subprocess.run(['pdftoppm', '-png', '-r', '70', pdf, f'/home/claude/v2/out/{pre}'], check=True)
print(pre, 'pages:', n)

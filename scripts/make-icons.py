"""Genera los PNG de los iconos a partir de public/icon.svg (necesita playwright)."""
import asyncio, pathlib
from playwright.async_api import async_playwright

root = pathlib.Path(__file__).resolve().parent.parent / "public"
svg = (root / "icon.svg").read_text()
# versión "maskable": fondo a sangre y dibujo más pequeño (zona segura)
maskable = svg.replace('rx="112"', 'rx="0"').replace("<path", '<g transform="translate(77 77) scale(0.7)"><path').replace("</svg>", "</g></svg>")
jobs = [("icon-192.png", svg, 192), ("icon-512.png", svg, 512), ("icon-maskable.png", maskable, 512),
        ("apple-touch-icon.png", svg.replace('rx="112"', 'rx="0"'), 180)]

# Recursos para la app Android (los usa @capacitor/assets en el workflow)
assets = root.parent / "assets"
assets.mkdir(exist_ok=True)
inner = svg[svg.index("<path"):svg.index("</svg>")]
fg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g transform="translate(102 102) scale(0.6)">{inner}</g></svg>'
bg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#14130f"/></svg>'
splash = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#14130f"/><g transform="translate(192 192) scale(0.25)">{inner}</g></svg>'
jobs += [("../assets/icon-only.png", svg.replace('rx="112"', 'rx="0"'), 1024), ("../assets/icon-foreground.png", fg, 1024),
         ("../assets/icon-background.png", bg, 1024), ("../assets/splash.png", splash, 2732), ("../assets/splash-dark.png", splash, 2732)]

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome")
        for name, src, size in jobs:
            page = await b.new_page(viewport={"width": size, "height": size})
            await page.set_content(f'<style>*{{margin:0}}svg{{display:block;width:{size}px;height:{size}px}}</style>{src}')
            await page.screenshot(path=str(root / name), omit_background=True)
            await page.close()
        await b.close()
asyncio.run(main())

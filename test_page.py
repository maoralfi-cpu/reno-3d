#!/usr/bin/env python3
"""Playwright gate: chrome, 412×915. Usage: test_page.py [url] [out_dir]"""
import asyncio, os, sys
from pathlib import Path
from playwright.async_api import async_playwright

HERE = Path(__file__).resolve().parent
URL = sys.argv[1] if len(sys.argv) > 1 else 'file://' + str(HERE / 'index.html')
OUT = sys.argv[2] if len(sys.argv) > 2 else str(HERE / 'shots')
os.makedirs(OUT, exist_ok=True)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_function('window.__reno && window.__reno.ready', timeout=30000)
        ver = await pg.locator('#intro .v').inner_text()
        print('intro version:', ver)
        await pg.screenshot(path=f'{OUT}/00_intro.png')
        await pg.click('#go'); await pg.wait_for_timeout(1400)
        await pg.screenshot(path=f'{OUT}/01_site.png')
        await pg.click('#bToilet'); await pg.wait_for_timeout(900)
        await pg.screenshot(path=f'{OUT}/02_toilet.png')
        await pg.click('#bLaundry'); await pg.wait_for_timeout(900)
        await pg.screenshot(path=f'{OUT}/03_laundry.png')
        await pg.click('#bSite'); await pg.wait_for_timeout(800)
        await pg.click('#bDim'); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f'{OUT}/04_site_dims.png')
        await pg.click('#bLaundry'); await pg.wait_for_timeout(700)
        await pg.screenshot(path=f'{OUT}/04b_laundry_dims.png')
        await pg.click('#bDim')
        await pg.click('#bWalk'); await pg.wait_for_timeout(800)
        await pg.screenshot(path=f'{OUT}/05_first_person.png')
        await pg.evaluate('Object.assign(window.__reno.fp,{x:1.05,y:4.10,yaw:0.0,pitch:-0.12})')
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=f'{OUT}/06_laundry_inside.png')
        before = await pg.evaluate('[window.__reno.fp.x, window.__reno.fp.y]')
        box = await pg.locator('#joy').bounding_box(); cx, cy = box['x'] + 60, box['y'] + 60
        await pg.mouse.move(cx, cy); await pg.mouse.down(); await pg.mouse.move(cx, cy - 40); await pg.wait_for_timeout(700); await pg.mouse.up()
        after = await pg.evaluate('[window.__reno.fp.x, window.__reno.fp.y]')
        print('joystick moved:', before, '->', after)
        print('console errors:', errs or 'none'); await b.close()
        if not errs and before == after:
            print('WARNING: joystick did not move the camera')
        import json
        expect = 'v' + json.load(open(HERE / 'room_spec.json'))['version']
        if expect not in ver:
            errs.append('expected ' + expect + ' on intro, got ' + ver)
        sys.exit(1 if errs else 0)
asyncio.run(main())

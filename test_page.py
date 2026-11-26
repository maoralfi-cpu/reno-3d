"""Playwright check: mobile viewport 412x915, no console errors, screenshots of dollhouse + first-person."""
import sys, asyncio
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'file:///home/box/factory/code/reno-3d/index.html'
OUT = '/home/box/factory/code/reno-3d/shots'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_function('window.__reno && window.__reno.ready', timeout=30000)
        await pg.screenshot(path=f'{OUT}/00_intro.png')
        await pg.click('#go'); await pg.wait_for_timeout(1200)
        await pg.screenshot(path=f'{OUT}/01_dollhouse.png')
        await pg.click('#bDim'); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f'{OUT}/02_dollhouse_dims.png')
        await pg.click('#bDim'); await pg.click('#bWalk'); await pg.wait_for_timeout(800)
        await pg.screenshot(path=f'{OUT}/03_first_person.png')
        await pg.evaluate('Object.assign(window.__reno.fp,{x:1.3,y:2.0,yaw:2.3,pitch:-0.25})'); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f'{OUT}/04_first_person_sink.png')
        # joystick walk test
        before = await pg.evaluate('[window.__reno.fp.x, window.__reno.fp.y]')
        box = await pg.locator('#joy').bounding_box(); cx, cy = box['x'] + 60, box['y'] + 60
        await pg.mouse.move(cx, cy); await pg.mouse.down(); await pg.mouse.move(cx, cy - 40); await pg.wait_for_timeout(700); await pg.mouse.up()
        after = await pg.evaluate('[window.__reno.fp.x, window.__reno.fp.y]')
        print('joystick moved:', before, '->', after)
        print('console errors:', errs or 'none'); await b.close()
        sys.exit(1 if errs else 0)
asyncio.run(main())

"""Run after pnpm run gallery. Check rendered geometry, focus and material without external requests."""
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

gallery = Path(__file__).resolve().parents[2] / "resource-monitor/dist/gallery.html"
panels = {
    "资源监控": "resource-monitor", "机器监控": "machines", "外设中心": "device-center",
    "Docker": "docker", "社交聚合": "social-hub", "验证码": "twofa",
}


def inspect(page, label, panel, mode, width):
    def choose(value):
        page.get_by_role("button", name=value, exact=True).click()

    choose(label)
    choose(mode)
    choose(width)
    frame = page.frame_locator(".stage iframe")
    expect(page.locator(".stage iframe")).to_have_attribute("src", (gallery.parent / (panel + ".html")).as_uri() + "?mode=" + ("dark" if mode == "深色" else "light"))
    expect(frame.locator("html")).to_have_attribute("data-theme", "dark" if mode == "深色" else "light")
    field = frame.locator("input[placeholder]:visible").first
    expect(field).to_be_visible()
    field.focus()
    page.keyboard.press("Tab")
    page.keyboard.press("Meta+k" if mode == "深色" else "Control+k")
    expect(field).to_be_focused()
    field.fill("flowhub-fixture")
    field.press("Escape")
    expect(field).to_have_value("")
    expect(field).to_be_focused()
    # Search tint can be identical in both themes. Inspect the material-bearing panel.
    surface = frame.locator({
        "machines": ".fleet__split", "resource-monitor": ".monitor-toolbar",
        "device-center": ".dc-header", "docker": ".docker-header",
        "twofa": ".account-row", "social-hub": ".social-hub__connector-strip",
    }[panel]).first
    fills = []
    for material in ("普通", "玻璃"):
        choose(material)
        expect(frame.locator("html[data-fh-glass-detail]")).to_have_count(int(material == "玻璃"))
        field.evaluate("el => { el.blur(); window.scrollTo(0, 0); }")
        page.mouse.move(1, 1)
        field.evaluate("async el => {getComputedStyle(el).backgroundColor; await Promise.all(el.getAnimations().map(a=>a.finished))}")
        fills.append(surface.evaluate("""el => {
            const ctx=document.createElement('canvas').getContext('2d');
            ctx.fillStyle=getComputedStyle(el).backgroundColor;
            ctx.fillRect(0,0,1,1);
            return ctx.getImageData(0,0,1,1).data[3];
        }"""))
        assert frame.locator("html").evaluate("""el => el.scrollWidth <= el.clientWidth+1 &&
          [...el.querySelectorAll('table')].filter(t=>t.getClientRects().length).every(t=>t.querySelector('thead th'))"""), (panel, mode, width, material)
        if panel == "machines":
            assert frame.locator(".fleet__collect").evaluate("""el => {
                const r=document.createRange(); r.selectNodeContents(el.firstChild);
                return r.getClientRects().length===1 && el.scrollWidth<=el.clientWidth+1;
            }"""), "采集所选不应换行"
        if panel == "social-hub" and width == "窄窗":
            assert frame.locator(".social-hub__inbox").evaluate("el=>el.clientWidth+4 >= el.parentElement.clientWidth")
        if os.getenv("FLOWHUB_GALLERY_SHOTS"):
            path = Path(os.environ["FLOWHUB_GALLERY_SHOTS"]) / "panels"
            path.mkdir(exist_ok=True, parents=True)
            page.locator(".stage iframe").screenshot(path=path / f"{panel}-{mode}-{width}-{material}.png")
    assert fills[0] > fills[1], (panel, mode, width, fills)
    if panel == "machines" and width == "窄窗":
        row = frame.locator('[data-inspect-host="build"]')
        row.click()
        back = frame.get_by_role("button", name="返回机器列表", exact=True)
        expect(back).to_be_focused()
        back.press("Escape")
        expect(row).to_be_focused()
    print(panel, mode, width, "普通和玻璃通过", flush=True)


with sync_playwright() as driver:
    browser = driver.chromium.launch(executable_path=os.getenv("CHROME_PATH"), args=["--use-mock-keychain"])
    page = browser.new_page(viewport={"width": 1152, "height": 790})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda request: errors.append("外部请求") if request.url.startswith(("https:", "http:")) else None)
    page.goto(gallery.as_uri())
    for mode in ("浅色", "深色"):
        for width in ("窄窗", "宽窗"):
            for label, panel in panels.items():
                inspect(page, label, panel, mode, width)
    page.emulate_media(reduced_motion="reduce")
    assert page.locator(".fh-segments button").first.evaluate("""button => {
        const css = getComputedStyle(button);
        return css.transitionDuration === '0s' && css.animationName === 'none';
    }""")
    assert not errors, errors
    browser.close()

"""Run after pnpm run gallery. Only the local gallery and its mock data are used."""
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def button(container, name):
    return container.get_by_role("button", name=name, exact=True)


def check_fill(locator, glass):
    # Resolve color-mix and the platform's serialized CSS color syntax in Chromium.
    alpha = locator.evaluate("""element => {
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.fillStyle = getComputedStyle(element).backgroundColor;
        ctx.fillRect(0,0,1,1);
        return ctx.getImageData(0,0,1,1).data[3];
    }""")
    assert (0 < alpha < 255 if glass else alpha == 255), (locator, alpha)


def check_panel(page, width, theme, material, reduced=False):
    page.goto((Path(__file__).resolve().parents[1] / "dist/gallery.html").as_uri())
    for name in (width, theme, material):
        button(page, name).click()
    sample = page.frame_locator(".stage iframe")
    root = sample.locator("html")
    expect(root).to_have_attribute("data-theme", "dark" if theme == "深色" else "light")
    glass = material == "玻璃" and not reduced
    expect(sample.locator("html[data-fh-glass-detail]")).to_have_count(int(glass))
    search = sample.get_by_label("搜索应用", exact=True)
    search.fill("FlowHub")
    search.press("Escape")
    expect(search).to_have_value("")
    expect(search).to_be_focused()
    search.fill("NoMatch" * 30)
    expect(sample.get_by_text("没有匹配的应用", exact=True)).to_be_visible()
    expect(sample.locator("thead").first).to_be_visible()
    button(sample, "重置筛选").click()
    expect(search).to_have_value("")
    expect(search).to_be_focused()
    button(sample, "对话框").click()
    dialog = sample.locator("dialog[open]")
    field = dialog.locator("#list-heading")
    expect(field).to_be_focused()
    check_fill(field, glass)
    check_fill(button(dialog, "取消"), glass)
    check_fill(button(dialog, "保存"), False)
    preset = button(dialog, "标题预设")
    preset.press("ArrowDown")
    first = dialog.get_by_role("menuitem", name="应用与进程")
    expect(first).to_be_focused()
    check_fill(dialog.get_by_role("menu"), glass)
    first.press("Escape")
    expect(preset).to_be_focused()
    expect(dialog.get_by_role("menu")).to_have_count(0)
    preset.click()
    dialog.get_by_role("menuitem", name="资源用量").click()
    expect(field).to_have_value("资源用量")
    expect(preset).to_be_focused()
    page.keyboard.press("Escape")
    confirm = sample.get_by_role("dialog", name="放弃这次修改？")
    expect(button(confirm, "继续编辑")).to_be_focused()
    check_fill(confirm, glass)
    button(confirm, "继续编辑").click()
    expect(field).to_have_value("资源用量")
    button(dialog, "取消").click()
    button(confirm, "放弃修改").click()
    expect(dialog).to_have_count(0)
    expect(button(sample, "对话框")).to_be_focused()
    button(sample, "对话框").press("Enter")
    expect(field).to_be_focused()
    expect(field).to_have_value("应用与进程")
    button(dialog, "取消").click()
    expect(dialog).to_have_count(0)
    expect(button(sample, "对话框")).to_be_focused()

    button(sample, "显示设置").click()
    combo = sample.locator("#preview-app")
    combo.focus()
    combo.press("ArrowDown")
    menu = sample.locator(".fh-combobox__menu")
    expect(menu.locator("[data-highlighted=true]")).to_have_text("FlowHub")
    expect(menu.locator("[aria-selected=true] svg")).to_have_count(1)
    check_fill(menu, glass)
    assert menu.evaluate("e => getComputedStyle(e).backdropFilter !== 'none'") == glass
    combo.press("Escape")
    expect(menu).to_have_count(0)
    expect(combo).to_be_visible()
    page.keyboard.press("Escape")
    expect(combo).to_be_hidden()

    button(sample, "反馈与详情").click()
    expect(sample.locator('.fh-notice[data-tone="warning"] [role="status"]')).to_contain_text("读取失败（仍显示上次成功读取的结果）")
    button(sample, "模拟保存失败").click()
    failure = sample.locator('.fh-notice[data-tone="error"]')
    expect(failure.get_by_role("alert")).to_contain_text("设置未保存")
    check_fill(failure, glass)
    # Stress real text layout with an unbroken path, independently of the locale.
    assert failure.evaluate("""panel => {
        const message=panel.querySelector('[role=alert]'), action=panel.querySelector('button');
        const original=message.textContent;
        message.textContent=original+' /Volumes/'+'LongPath'.repeat(18);
        const style=getComputedStyle(message), rect=action.getBoundingClientRect();
        const ok=panel.scrollWidth<=panel.clientWidth+1 && message.scrollWidth<=message.clientWidth+1 &&
          rect.width>=24 && rect.height>=24 && rect.right<=innerWidth+1 &&
          parseFloat(style.fontSize)===12 && parseFloat(style.lineHeight)>=16;
        message.textContent=original;
        return ok;
    }""")
    if os.getenv("FLOWHUB_GALLERY_SHOTS"):
        path = Path(os.environ["FLOWHUB_GALLERY_SHOTS"])
        path.mkdir(exist_ok=True, parents=True)
        page.locator(".stage iframe").screenshot(path=path/f"{width}-{theme}-{material}-{int(reduced)}.png")
    button(failure, "重试").click()
    success = sample.locator('.fh-notice[data-tone="success"]')
    expect(success).to_contain_text("设置已保存")
    button(success, "关闭通知").click()
    expect(success).to_have_count(0)
    button(sample, "重新读取").click()
    expect(sample.locator('.fh-notice [role="status"]')).to_have_text("已获取最新数据")
    expect(sample.get_by_text("1.3 MB/s", exact=True)).to_be_visible()
    button(sample, "加载中").click()
    expect(sample.locator('.fh-notice[data-tone="progress"]')).to_be_visible()
    assert root.evaluate("e => e.scrollWidth <= innerWidth + 1")

    button(page, "列表与详情").click()
    nav = sample.get_by_role("navigation", name="应用范围")
    active = nav.get_by_role("button", name="CPU ≥ 2%")
    active.click()
    expect(active).to_have_attribute("aria-current", "page")
    rows = sample.locator("#apps button")
    expect(rows).to_have_count(2)
    rows.last.press("Enter")
    expect(rows.last).to_have_attribute("aria-pressed", "true")
    expect(sample.get_by_role("region", name="应用详情")).to_contain_text("Safari")
    assert rows.last.evaluate("""e => {
        const s = getComputedStyle(e);
        return s.outlineStyle !== 'none' && s.backgroundColor !== 'rgba(0, 0, 0, 0)'
            && s.backgroundColor !== getComputedStyle(e.previousElementSibling).backgroundColor;
    }""")
    toggle = button(sample, "运行中的应用")
    toggle.press("Space")
    expect(rows.last).to_be_hidden()
    toggle.press("Space")
    expect(rows.last).to_be_visible()
    actions = sample.get_by_role("group", name="应用操作")
    expect(button(actions, "清空关注")).to_be_disabled()
    button(actions, "关注应用").click()
    button(actions, "清空关注").click()
    expect(button(actions, "关注应用")).to_be_visible()
    assert root.evaluate("e => e.scrollWidth <= innerWidth + 1")

    button(page, "控件与浮层").click()
    icons_switch = sample.get_by_role("switch", name="显示图标")
    values_switch = sample.get_by_role("switch", name="显示读数")
    expect(sample.locator(".sample-reading svg")).to_have_count(7)
    for control in (icons_switch, values_switch):
        expect(control).to_have_class(re.compile(r"\bfh-switch\b"))
        expect(control).to_be_checked()
        control.press("Space")
        expect(control).not_to_be_checked()
        control.press("Space")
        expect(control).to_be_checked()
    def track(control):
        return control.evaluate("""e => {
            const {width, height, backgroundColor} = getComputedStyle(e);
            return [width, height, backgroundColor];
        }""")
    assert track(icons_switch)[:2] == ["32px","18px"], track(icons_switch)
    expect(values_switch).to_have_css("background-color", track(icons_switch)[2])
    assert track(icons_switch) == track(values_switch), (track(icons_switch), track(values_switch))
    for trigger in [button(sample, "更多设置"), button(sample, "指标说明"),
                    sample.locator(".fh-select__trigger"), sample.get_by_role("combobox", name="查找指标")]:
        trigger.press("ArrowDown" if trigger.get_attribute("role") == "combobox" else "Enter")
        surface = sample.locator(".fh-floating-surface")
        expect(surface).to_be_visible()
        check_fill(surface, glass)
        assert surface.evaluate("""e => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.left >= -1 && r.top >= -1 &&
              r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
        }""")
        page.keyboard.press("Escape")
        expect(surface).to_have_count(0)
    assert root.evaluate("e => e.scrollWidth <= innerWidth + 1")
    button(page, "采样曲线").click()
    graph = sample.get_by_role("img", name="网络速率")
    graph.focus()
    graph.press("End")
    tip = sample.locator(".fh-history-chart__readout")
    expect(tip.locator("b")).to_have_count(2)
    check_fill(tip, glass)
    assert tip.evaluate("""e => {
        const r = e.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth + 1 && e.scrollWidth <= e.clientWidth + 1;
    }""")
    assert graph.evaluate("""svg => {
        const box = svg.getBoundingClientRect();
        const ticks = [...svg.querySelectorAll('text')].map(t => t.getBoundingClientRect());
        return ticks.length > 2 && ticks.every((t,i) =>
            t.left >= box.left - 1 && t.right <= box.right + 1 &&
            !ticks.some((a,j) => i !== j && a.left < t.right && a.right > t.left &&
                a.top < t.bottom - 1 && a.bottom > t.top + 1));
    }""")
    print(width, theme, material, "减少透明度" if reduced else "", "通过", flush=True)


with sync_playwright() as driver:
    browser = driver.chromium.launch(executable_path=os.getenv("CHROME_PATH"), args=["--use-mock-keychain"])
    page = browser.new_page(viewport={"width": 1152, "height": 790})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    for width in ("宽窗", "窄窗"):
        for theme in ("浅色", "深色"):
            for material in ("普通", "玻璃"):
                check_panel(page, width, theme, material)
    session = page.context.new_cdp_session(page)
    session.send("Emulation.setEmulatedMedia", {"features": [
        {"name": "prefers-reduced-transparency", "value": "reduce"}
    ]})
    check_panel(page, "窄窗", "浅色", "玻璃", reduced=True)
    assert not errors, errors
    browser.close()

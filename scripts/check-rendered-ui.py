"""Run against built packages and the host's real injected styles, with no backend."""

import json
import os
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

HOST = Path(os.environ["FLOWHUB_HOST_ROOT"]) / "app/ui"
PLUGINS = Path(__file__).resolve().parents[1] / "plugins"
IDS = "device-center docker machines resource-monitor social-hub twofa".split()
ASSETS = {
    "__flowhub_palette.css": ["shared/palette.css", "plugin/hosted.css"],
    "__flowhub_widget_lifecycle.js": ["plugin/widget-lifecycle.js"],
    "__flowhub_widget_glass.css": ["shared/canvas-glass.css"],
}
PACKAGES = {name: PLUGINS / name / "build" for name in IDS}
MANIFESTS = {
    name: json.loads((root / "flowhub-plugin.json").read_text())
    for name, root in PACKAGES.items()
}


def serve(route):
    url = urlparse(route.request.url)
    name = url.hostname
    path = url.path.lstrip("/")
    if name == "localhost" and path == "frame":
        return route.fulfill(
            body='<body style="margin:0;background:linear-gradient(135deg,#89b3cd,#e3c0a8)"><iframe style="border:0" sandbox="allow-scripts"></iframe>',
            content_type="text/html",
        )
    if name not in PACKAGES:
        return route.abort()
    if path in ASSETS:
        return route.fulfill(
            body="\n".join((HOST / item).read_text() for item in ASSETS[path]),
            content_type="text/css" if path.endswith(".css") else "text/javascript",
        )
    root = (PACKAGES[name] / MANIFESTS[name]["ui"]).parent.resolve()
    file = (root / path).resolve()
    if not file.is_relative_to(root) or not file.is_file():
        return route.fulfill(status=404, body="")
    if file.suffix == ".html":
        page = (
            file.read_text()
            .replace(
                "<head>", '<head><script src="/__flowhub_widget_lifecycle.js"></script>'
            )
            .replace(
                "</head>",
                '<link rel="stylesheet" href="/__flowhub_palette.css"></head>',
            )
        )
        return route.fulfill(body=page, content_type="text/html")
    route.fulfill(path=file, headers={"Access-Control-Allow-Origin": "*"})


def post(page, kind, **props):
    page.evaluate(
        "message=>document.querySelector('iframe').contentWindow.postMessage(message,'*')",
        {"type": "flowhub:" + kind, "token": "fixture", **props},
    )


def open_frame(page, name, mode, width, context=None):
    meta = MANIFESTS[name]
    entry = Path(meta["ui"]).name if mode == "panel" else meta["widget"][mode]
    url = f"http://{name}/{entry}?embedded=1"
    if not context:
        url += "&preview=1"
    if mode != "panel":
        suffix = "Lifecycle" if mode == "card" else mode.title()
        url += f"#flowhubWidgetToken=fixture&flowhubWidget{suffix}=1"
    page.eval_on_selector(
        "iframe",
        "(e,[url,w,h])=>{e.width=w;e.height=h;e.src=url}",
        [url, width, 240 if mode == "card" else 590],
    )
    frame = page.frames[-1]
    frame.wait_for_url(url)
    frame.wait_for_load_state("load")
    if mode != "panel":
        post(
            page,
            "widget-init",
            context=context
            or dict(
                preview=True,
                canSaveConfig=True,
                title="Preview",
                config={"row": "a", "powerIntervalSeconds": 30},
                snapshot={"rows": []},
            ),
        )
    frame.locator(
        {
            "panel": ".fh-workspace",
            "editor": ".fh-widget-editor,.fh-widget-editor-layout",
            "card": ".fh-widget-card",
            "detail": "body > *:not(script)",
        }[mode]
    ).first.wait_for(state="attached")
    return frame


MEASURE = """() => {
  const result = {};
  for (const [name,selector] of Object.entries({
    title:".fh-page-header h1,.fh-page-title",
    search:".fh-workspace .fh-search-input > input",
    refresh:".fh-page-header button[data-fh-variant=secondary]",
    field:".fh-widget-editor .fh-select__trigger,.fh-widget-editor-layout .fh-combobox__control",
    tool:".fh-widget-card-head button[data-fh-card-control]",

  })) {
    const item=[...document.querySelectorAll(selector)].find(e=>e.getBoundingClientRect().width);
    if (!item) continue;
    const s=getComputedStyle(item);
    result[name]=[Math.round(item.getBoundingClientRect().height),s.fontSize,s.borderRadius,s.backgroundColor];
  }
  return {metrics:result,overflow:document.documentElement.scrollWidth-innerWidth};
}"""


def check_surfaces(page):
    counts = {}
    for name in IDS:
        for mode in (
            ["panel", "editor", "card", "detail"]
            if MANIFESTS[name].get("widget")
            else ["panel"]
        ):
            frame = open_frame(page, name, mode, 340 if mode == "card" else 820)
            for theme in ["light", "dark"]:
                frame.evaluate(
                    "theme=>{document.documentElement.dataset.theme=theme;window.dispatchEvent(new Event('flowhub-theme-change'))}",
                    theme,
                )
                for glass in [False, True]:
                    post(
                        page,
                        "panel-glass" if mode == "panel" else "widget-glass",
                        enabled=glass,
                        transparency=30,
                    )
                    frame.wait_for_function(
                        "([mode,on])=>document.documentElement.hasAttribute('data-fh-glass-'+mode)===on",
                        arg=[mode, glass],
                    )
                    report = frame.evaluate(MEASURE)
                    state = (name, mode, theme, glass)
                    assert report["overflow"] <= 1, (state, report)
                    for key, reading in report["metrics"].items():
                        counts[key] = counts.get(key, 0) + 1
                        if key == "title":
                            assert reading[1] == "17px", (state, key, reading)
                            continue
                        expected = (
                            [36, "13px", "9px"]
                            if key == "field"
                            else [32, "12px", "9px"]
                        )
                        assert reading[:3] == expected, (state, key, reading)
                        if glass:
                            assert "/" in reading[3] or reading[3].startswith("rgba"), (
                                state,
                                key,
                                reading,
                            )
    # The machine fleet filter needs the standalone simulator in layout-audit.mjs.
    for key, minimum in {
        "title": 32,
        "search": 32,
        "refresh": 36,
        "field": 16,
        "tool": 16,
    }.items():
        assert counts.get(key, 0) >= minimum, (key, counts)
    print("Hosted control samples", counts)


def check_editor(page):
    frame = open_frame(page, "device-center", "editor", 380)
    field = frame.locator(".fh-select__trigger")
    field.wait_for()

    def compare(on):
        post(page, "widget-glass", enabled=on, transparency=30)
        frame.wait_for_function(
            "on=>document.documentElement.hasAttribute('data-fh-glass-editor')===on",
            arg=on,
        )
        return page.locator("iframe").screenshot(animations="disabled")

    original = compare(False)
    assert original != compare(True)
    assert original == compare(False)
    field.press("Enter")
    frame.wait_for_function("document.activeElement.matches('[role=listbox]')")
    option = frame.locator("[role=option]").first
    assert option.evaluate(
        "e=>[e.getBoundingClientRect().height,getComputedStyle(e).fontSize]"
    ) == [32, "13px"]
    page.keyboard.press("End")
    page.keyboard.press("Enter")
    frame.wait_for_function(
        "document.querySelector('.fh-select__trigger').textContent.includes('60')"
    )
    handle = frame.locator("[data-order-handle=power]")
    handle.press("End")
    assert frame.locator(".fh-sortable-row").last.get_attribute("data-key") == "power"
    assert handle.evaluate("e=>e===document.activeElement")
    frame.locator("[data-order-item=devices] label").click()
    assert frame.locator("[data-order-item=power] input").is_disabled()
    post(page, "widget-save", id="test")
    page.wait_for_function(
        "window.saved?.powerIntervalSeconds===60 && window.saved.cards.at(-1).id==='power'"
    )
    post(page, "widget-editor-change", change={"reset": True})
    frame.wait_for_function(
        "document.querySelector('.fh-sortable-row').dataset.key==='power'"
    )
    assert "5 秒" in field.inner_text()


def check_dialog(page):
    data = json.loads((PACKAGES["docker"] / "ui/widget-preview.json").read_text())[
        "snapshot"
    ]
    page.evaluate(
        """snapshot=>window.addEventListener('message',e=>{
      if(e.data?.type!=='flowhub:widget-rpc')return;
      let {params,id,token}=e.data;
      if(!['snapshot','stop_preview'].includes(params.action))throw Error('unexpected action');
      e.source.postMessage({type:'flowhub:widget-result',id,token,result:params.action==='snapshot'?snapshot:
        {context:snapshot.context,targets:snapshot.rows.slice(0,1)}},'*');
    })""",
        data,
    )
    frame = open_frame(
        page, "docker", "card", 380, dict(config={"project": "*"}, snapshot=data)
    )
    trigger = frame.locator("[data-stop]").first
    frame.evaluate("document.documentElement.dataset.theme='light'")
    trigger.click()
    frame.locator("dialog.docker-card-confirm").wait_for(state="visible")
    assert (
        frame.locator("dialog.docker-card-confirm").evaluate(
            "e=>getComputedStyle(e).borderRadius"
        )
        == "16px"
    )
    frame.wait_for_function("document.activeElement.textContent==='取消'")
    for key, expected in [
        ("Shift+Tab", "关闭"),
        ("Shift+Tab", "确认停止"),
        ("Tab", "关闭"),
        ("Tab", "取消"),
    ]:
        page.keyboard.press(key)
        assert (
            frame.evaluate(
                "document.activeElement.getAttribute('aria-label') || document.activeElement.textContent"
            )
            == expected
        )
    page.keyboard.press("Escape")
    frame.locator("dialog.docker-card-confirm").wait_for(state="hidden")
    frame.wait_for_function("document.activeElement.matches('[data-stop]')")
    assert trigger.evaluate("e=>e===document.activeElement")
    assert trigger.evaluate("e=>parseFloat(getComputedStyle(e).outlineOffset)<=0")
    trigger.click()
    frame.locator("dialog.docker-card-confirm").wait_for(state="visible")
    post(
        page,
        "widget-init",
        context=dict(
            config={"project": "*"},
            snapshot=dict(data, context="different-context"),
            preview=True,
        ),
    )
    frame.locator("dialog.docker-card-confirm").wait_for(state="hidden")
    assert trigger.is_disabled()


def check_card_title(page):
    title = "<script>demo</script>"
    frame = open_frame(
        page,
        "device-center",
        "card",
        280,
        dict(preview=True, title=title, config={}, snapshot={"rows": []}),
    )
    assert frame.locator(".fh-widget-card-head strong").inner_text() == title


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
    page = browser.new_page(
        viewport={"width": 910, "height": 690}, reduced_motion="reduce"
    )
    page.set_default_timeout(5500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:220]))
    page.route("**/*", serve)
    page.goto("http://localhost/frame")
    page.evaluate(
        "window.addEventListener('message',e=>{if(e.data.type==='flowhub:widget-config')window.saved=e.data.config})"
    )
    check_editor(page)
    check_surfaces(page)
    check_card_title(page)
    check_dialog(page)
    assert not errors, errors
    browser.close()
    print("Hosted surfaces, glass round trip, keyboard sorting and dialog focus passed")

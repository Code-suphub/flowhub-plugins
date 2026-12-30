"""Run against built packages and the host's real injected styles, with no backend."""

import json
import os
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

HOST = Path(os.environ["FLOWHUB_HOST_ROOT"]) / "app/ui"
PLUGINS = Path(__file__).resolve().parents[1] / "plugins"
IDS = "android-bridge device-center docker machines resource-monitor social-hub twofa".split()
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
    if name == "localhost":
        asset = (HOST / path).resolve()
        if asset.is_relative_to(HOST.resolve()) and asset.is_file():
            return route.fulfill(path=asset)
        return route.abort()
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
  const result = [];
  for (const [name,selector] of Object.entries({
    title:".fh-page-header h1,.fh-page-title",
    search:".fh-workspace .fh-search-input > input",
    refresh:".fh-page-header button[data-fh-variant=secondary]",
    field:".fh-widget-editor .fh-select__trigger,.fh-widget-editor-layout .fh-combobox__control",
    tool:".fh-widget-card-head button[data-fh-card-control]",

  })) {
    for(const item of document.querySelectorAll(selector)) {
      const box=item.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const s=getComputedStyle(item);
      result.push([name,[Math.round(box.height),s.fontSize,s.borderRadius,s.backgroundColor]]);
    }
  }
  return {metrics:result,overflow:document.documentElement.scrollWidth-innerWidth};
}"""


def check_surfaces(page):
    counts = {}
    assert set(IDS)=={p.parent.name for p in PLUGINS.glob("*/flowhub-plugin.json")}
    surfaces=0
    for name in IDS:
        for mode in (
            ["panel", "editor", "card", "detail"]
            if MANIFESTS[name].get("widget")
            else ["panel"]
        ):
            surfaces+=1
            frame = open_frame(page, name, mode, 340 if mode == "card" else 820)
            page.locator("iframe").evaluate("(e,w)=>e.width=w",320 if mode=="card" else 375)
            frame.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))")
            assert frame.evaluate("document.documentElement.scrollWidth<=innerWidth+1"), (name,mode,"narrow")
            page.locator("iframe").evaluate("(e,w)=>e.width=w",340 if mode=="card" else 820)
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
                    assert frame.evaluate(
                        "document.documentElement.style.getPropertyValue('--fh-card-transparency')"
                    ) == ("30%" if glass else ""), (name, mode, theme, glass)
                    report = frame.evaluate(MEASURE)
                    state = (name, mode, theme, glass)
                    assert report["overflow"] <= 1, (state, report)
                    for key, reading in report["metrics"]:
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
    print(f"{surfaces} hosted surfaces, all visible matching controls", counts)


def check_navigation(page):
    for width in [390, 820]:
        baselines = {}
        for name in ["device-center", "machines", "twofa", "resource-monitor"]:
            frame = open_frame(page, name, "panel", width)
            for theme in ["light", "dark"]:
                frame.evaluate(
                    "theme=>{document.documentElement.dataset.theme=theme;window.dispatchEvent(new Event('flowhub-theme-change'))}",
                    theme,
                )
                for glass in [True, False]:
                    post(page, "panel-glass", enabled=glass, transparency=65)
                    frame.wait_for_function(
                        "v=>document.documentElement.style.getPropertyValue('--fh-card-transparency')===v",
                        arg="65%" if glass else "",
                    )
                    state = (name, width, theme, glass)
                    assert frame.evaluate(
                        "document.documentElement.scrollWidth<=innerWidth+1"
                    ), state
                    if name == "resource-monitor":
                        switch = frame.locator("[role=switch]:visible").first
                        assert switch.evaluate("e=>[e.offsetWidth,e.offsetHeight]") == [
                            32,
                            18,
                        ], state
                        continue
                    tab = frame.locator(
                        "[data-fh-tabs] > [role=tab][aria-selected=true]:visible"
                    ).first
                    metrics = tab.evaluate("""e=>{
                      const s=getComputedStyle(e);
                      return [e.offsetHeight,s.fontSize,s.borderRadius,s.borderBottomWidth,s.backgroundColor,s.color,s.borderBottomColor];
                    }""")
                    assert (
                        metrics[:5] == [34, "13px", "0px", "2px", "rgba(0, 0, 0, 0)"]
                        and metrics[5] == metrics[6]
                    ), (state, metrics)
                    assert metrics == baselines.setdefault((theme, glass), metrics), (
                        state,
                        metrics,
                        baselines,
                    )
    print("Navigation, switch geometry and live material updates passed")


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
    box = page.locator("iframe").bounding_box()
    page.mouse.click(box["x"] + 2, box["y"] + 2)
    assert frame.locator("dialog.docker-card-confirm").is_visible()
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
    # An old timestamp deliberately makes a Docker snapshot read-only.
    midnight = page.evaluate("new Date(2026,0,2,0,3,4).getTime()")
    post(page, "widget-init", context=dict(preview=True, config={},
         snapshot=dict(data, context="clock", at=midnight)))
    frame.locator("footer").get_by_text("00:03:04 更新").wait_for()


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


def check_menu_keys(frame, trigger):
    for key, index in [("ArrowUp", -1), ("ArrowDown", 0)]:
        trigger.press(key)
        frame.wait_for_function(
            """i=>{
            const items=document.querySelectorAll('[role=menu] [role=menuitem]:not(:disabled)');
            return items.length>1 && document.activeElement===[...items].at(i)
        }""",
            arg=index,
        )
        frame.page.keyboard.press("Escape")
        frame.wait_for_function(
            "el=>document.activeElement===el", arg=trigger.element_handle()
        )


    for key in ("Tab","Shift+Tab"):
        trigger.press("ArrowDown")
        frame.locator("[role=menu]").first.wait_for()
        frame.page.keyboard.press(key)
        frame.locator("[role=menu]").first.wait_for(state="hidden")
        assert frame.evaluate("!document.activeElement?.closest('[role=menu]')")


def check_resource_controls(page):
    frame = open_frame(page, "resource-monitor", "detail", 820)
    check_menu_keys(frame, frame.locator("[aria-haspopup=menu]").first)
    frame = open_frame(
        page,
        "resource-monitor",
        "detail",
        390,
        dict(preview=True, config={"selection": {"groupId": "system:startup-disk"}}),
    )
    options = frame.locator(".fh-segments--radio input")
    options.first.wait_for(state="attached")
    frame.wait_for_function(
        "document.querySelector('.fh-segments--radio input')?.matches(':enabled')"
    )
    assert options.count() == 4
    options.first.press("ArrowRight")
    assert options.nth(1).is_checked()
    assert options.nth(2).is_disabled()
    options.nth(1).press("ArrowRight")
    assert options.last.is_checked()
    selected = [
        el.evaluate("""e=>{
        const s=getComputedStyle(e);
        return [s.backgroundColor,s.color,s.fontWeight,s.boxShadow];
    }""")
        for el in (
            frame.locator(".fh-segments--tabs [aria-selected=true]").first,
            frame.locator(".fh-segments--radio input:checked + span"),
        )
    ]
    assert selected[0] == selected[1] and selected[0][0] != "rgba(0, 0, 0, 0)", selected
    assert frame.evaluate("document.documentElement.scrollWidth<=innerWidth+1")


def check_tables(page):
    # Standalone preview feeds the same seven fixture rows to both entry points.
    # The iframe suite separately exercises the material messaging path.
    samples = {}
    for mode, entry in [("panel", "index.html"), ("detail", "widget-detail.html")]:
        page.goto("http://resource-monitor/" + entry + "?preview=1")
        page.locator(".ant-table-row").first.wait_for()
        for width in [390, 820]:
            page.set_viewport_size({"width": width, "height": 690})
            for theme in ["light", "dark"]:
                page.evaluate(
                    """theme=>{document.documentElement.dataset.theme=theme;
                    window.dispatchEvent(new Event('flowhub-theme-change'))}""",
                    theme,
                )
                for glass in [True, False]:
                    page.evaluate(
                        """async ([mode,on])=>{
                        document.documentElement.toggleAttribute('data-fh-glass-'+mode,on);
                        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
                        for(const a of document.querySelector('.ranking-table').getAnimations({subtree:true}))
                          if(a instanceof CSSTransition) a.finish();
                    }""",
                        [mode, glass],
                    )
                    result = page.evaluate("""()=>{
                      const table=document.querySelector('.ranking-table .ant-table');
                      const row=table.querySelector('.ant-table-row');
                      const bg=el=>getComputedStyle(el).backgroundColor;
                      let blocked=false;
                      for(let node=row;node;node=node.parentElement){
                        const style=getComputedStyle(node);
                        if(bg(node)!=='rgba(0, 0, 0, 0)'||style.backgroundImage!=='none') blocked=true;
                      }
                      return {blocked,table:bg(table),head:bg(table.querySelector('th')),
                        cells:[...row.cells].map(bg),width:document.documentElement.scrollWidth,
                        count:table.querySelectorAll('.ant-table-row').length};
                    }""")
                    state = (width, theme, glass)
                    assert (
                        result["width"] <= width + 1
                        and result["count"] == 7
                        and len(result["cells"]) == 5
                    ), (mode, state, result)
                    transparent = "rgba(0, 0, 0, 0)"
                    if glass:
                        assert not result["blocked"], (mode, state, result)
                        assert result["table"] == transparent and set(
                            result["cells"]
                        ) == {transparent}, (mode, state, result)
                        assert samples.setdefault(state, result) == result, (
                            mode,
                            state,
                            result,
                            samples[state],
                        )
                    else:
                        assert result["table"] != transparent, (mode, state, result)
                    if width == 390:
                        scroll = page.locator(".ranking-table .ant-table-content").first
                        assert scroll.evaluate("e=>e.scrollWidth>e.clientWidth")
                        scroll.evaluate("e=>e.scrollLeft=e.scrollWidth")
                        page.wait_for_function(
                            "document.querySelector('.ranking-table .ant-table-content').scrollLeft>0"
                        )
                        if glass:
                            page.wait_for_function("""()=>{
                              const fixed=document.querySelector('.ranking-table .ant-table-row td:first-child');
                              const s=getComputedStyle(fixed);
                              return s.position==='sticky' && (s.backdropFilter!=='none'||s.backgroundColor!=='rgba(0, 0, 0, 0)');
                            }""")
                        scroll.evaluate("e=>e.scrollLeft=0")
    print("Resource tables, pinned columns, menu keys and history ranges passed")


def check_active_search(page):
    page.goto("http://resource-monitor/index.html?preview=1")
    page.locator(".ranking-table .name-link").first.click()
    search = page.locator('input[aria-label="搜索详情进程"]')
    search.wait_for()
    ranking = page.locator('input[aria-label^="搜索应用"]').first
    trigger = page.locator(".detail-close-button")
    trigger.focus()
    # WebKit may report keyCode 229 without isComposing on the last IME key.
    for flag in [{"keyCode": 229}, {"isComposing": True}]:
        trigger.dispatch_event("keydown", {"key":"k", "metaKey":True, **flag})
        assert trigger.evaluate("e=>e===document.activeElement")
    for key in ("Meta+k", "Control+k"):
        trigger.focus()
        page.keyboard.press(key)
        assert search.evaluate("e=>e===document.activeElement"), key
    page.keyboard.type("123")
    assert search.input_value()=="123" and not ranking.input_value()
    trigger.click()
    page.locator(".process-detail-modal").wait_for(state="hidden")
    page.keyboard.press("Meta+k")
    assert ranking.evaluate("e=>e===document.activeElement")
    page.get_by_role("button", name="系统管理").first.click()
    page.get_by_text("后台服务", exact=True).first.click()
    services = page.locator('input[aria-label="搜索后台服务"]')
    services.wait_for()
    page.keyboard.press("Meta+k")
    assert services.evaluate("e=>e===document.activeElement")
    page.keyboard.type("fixture")
    assert services.input_value()=="fixture" and not ranking.input_value()
    page.keyboard.press("Escape")
    assert services.input_value()=="" and services.is_visible()
    print("Search stays inside the active layer and ignores IME commits")


def check_help(page):
    for host in [True, False]:
        if host:
            page.goto("http://localhost/settings.html?preview=demo")
            page.get_by_text("搜索",exact=True).first.click()
        else:
            page.goto("http://resource-monitor/index.html?preview=1")
        button = page.locator(".fh-help button:visible").first
        def expanded(value):
            page.wait_for_function("(e)=>e.getAttribute('aria-expanded')==='" + value + "'", arg=button.element_handle())
        button.hover()
        expanded("true")
        page.mouse.move(1, 1)
        expanded("false")
        button.focus()
        expanded("true")
        page.keyboard.press("Escape")
        expanded("false")
        assert button.evaluate("e=>e===document.activeElement")
        button.hover()
        expanded("true")
        button.click()
        page.mouse.move(1, 1)
        page.wait_for_timeout(240)
        assert button.get_attribute("aria-expanded")=="true"
        button.click()
        expanded("false")
    print("Help previews on hover and focus, pins on click and dismisses on Escape")


def check_overview_order(page):
    page.route("**/widget-preview.json", lambda route: route.fulfill(json={
        "id":"builtin:local-overview", "builtin":"local-overview", "title":"本机概览"}))
    page.goto("http://localhost/plugin-canvas.html?preview=http://localhost/overview/")
    page.get_by_role("button", name="添加组件").click()
    page.get_by_role("combobox", name="组件来源").click()
    page.get_by_role("option", name="本机概览").click()
    def order(expected):
        page.wait_for_function("""expected=>Array.from(document.querySelectorAll(
            '.overview-options [data-source]'),x=>x.dataset.source).join(',')===expected""", arg=expected)
    grip = page.get_by_role("button", name="调整整机 CPU顺序")
    grip.focus()
    grip.dispatch_event("keydown", {"key":"End","keyCode":229})
    order("cpu,memory,disk")
    grip.press("End")
    order("memory,disk,cpu")
    assert grip.evaluate("e=>e===document.activeElement")
    grip.press("Alt+ArrowUp")
    order("memory,cpu,disk")
    grip.press("Home")
    order("cpu,memory,disk")
    for cancel in [True,False]:
        start = grip.bounding_box()
        end = page.locator('.overview-options [data-source="disk"]').bounding_box()
        page.mouse.move(start["x"]+8, start["y"]+8)
        page.mouse.down()
        page.mouse.move(start["x"]+8, end["y"]+end["height"]-7, steps=8)
        if cancel:
            page.keyboard.press("Escape")
        page.mouse.up()
        order("cpu,memory,disk" if cancel else "memory,disk,cpu")
    page.unroute("**/widget-preview.json")
    print("Overview keyboard order, pointer drop and Escape cancellation passed")


def check_editor_bridge(page):
    page.evaluate("""() => {
      window.addEventListener('message', e=>{
        if (e.source!==document.querySelector('iframe').contentWindow || e.data?.token!=='fixture') return;
        if (e.data.type==='flowhub:widget-draft') window.draft=e.data.config;
        if (e.data.type==='flowhub:widget-editor-close') window.closeRequests++;
      });
    }""")
    for name in ("device-center", "docker", "machines", "resource-monitor"):
        page.evaluate("window.draft=null; window.closeRequests=0")
        frame = open_frame(page, name, "editor", 820)
        page.wait_for_function("window.draft !== null")
        original = page.evaluate("window.draft")
        if name == "resource-monitor":
            title = frame.locator("#card-title")
            title.fill("编辑中")
            page.wait_for_function("window.draft.title==='编辑中'")
            title.fill(original["title"])
        elif name == "machines":
            frame.get_by_text("精简", exact=True).first.click()
            page.wait_for_function("window.draft.showExpiry===false")
            post(page, "widget-editor-change", change={"reset": True})
        elif name == "docker":
            frame.get_by_text("Compose", exact=True).first.click()
            page.wait_for_function("window.draft.type==='compose'")
            frame.get_by_text("全部", exact=True).first.click()
        else:
            row = frame.locator("[data-order-item=devices] label")
            row.click()
            page.wait_for_function("window.draft.cards[1].visible===false")
            row.click()
        page.wait_for_function("v=>JSON.stringify(window.draft)===JSON.stringify(v)", arg=original)
        frame.evaluate("""() => {
          for (const attrs of [{isComposing:true},{repeat:true},{ctrlKey:true},{cancel:true},{}]) {
            const e=new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true,...attrs});
            if (attrs.cancel) e.preventDefault();
            document.body.dispatchEvent(e);
          }
        }""")
        page.wait_for_function("window.closeRequests>0")
        assert page.evaluate("window.closeRequests") == 1, name
    print("Four widget editors report normalized edits and reversions; only unhandled Escape requests close")


def check_editor_safety(page):
    page.set_viewport_size({"width": 940, "height": 770})
    page.route("**/widget-preview.json", lambda route: route.fulfill(json={
        "id":"builtin:local-overview", "builtin":"local-overview", "title":"本机概览"}))
    page.goto("http://localhost/plugin-canvas.html?preview=http://localhost/overview/")
    page.get_by_role("button", name="添加组件").click()
    page.get_by_role("combobox", name="组件来源").click()
    page.get_by_role("option", name="本机概览").click()
    move = page.get_by_role("button", name="上移物理内存")
    move.press("Enter")
    page.wait_for_function("document.querySelector('.overview-options [data-source]')?.dataset.source==='memory'")
    page.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))")
    assert move.evaluate("e=>document.activeElement===e && e.getAttribute('aria-disabled')==='true'")
    page.keyboard.press("Escape")
    keep = page.get_by_role("button",name="继续编辑")
    keep.wait_for()
    assert keep.evaluate("e=>e===document.activeElement")
    keep.click()
    page.locator(".canvas-editor-actions").get_by_text("取消",exact=True).click()
    keep.click()
    page.locator(".canvas-editor-dialog .fh-dialog-close").click()
    page.keyboard.press("Escape")
    keep.wait_for(state="hidden")
    page.locator("#widgetForm").wait_for()
    # Failure is isolated to this disposable preview. Retrying must add only one card.
    page.evaluate("""() => {
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){
        if (k==='flowhub-canvas-preview') {
          Storage.prototype.setItem=write;
          throw new DOMException('Simulated write failure','QuotaExceededError');
        }
        return write.call(this,k,v);
      };
    }""")
    submit = page.locator('button[form=widgetForm]')
    submit.click()
    page.locator(".canvas-editor-dialog [role=alert]").wait_for()
    assert not page.locator(".canvas-card").count()
    assert page.locator(".overview-options [data-source]").first.get_attribute("data-source")=="memory"
    submit.click()
    page.locator("#widgetForm").wait_for(state="detached")
    page.reload()
    page.locator(".canvas-card").first.wait_for()
    assert page.locator(".canvas-card").count()==1
    assert page.evaluate("JSON.parse(localStorage.getItem('flowhub-canvas-preview')).boards[0].cards[0].config.metricOrder[0]")=="memory"
    page.evaluate("localStorage.removeItem('flowhub-canvas-preview')")
    page.unroute("**/widget-preview.json")
    print("Boundary focus, draft confirmation and retry after failed canvas write passed")


def check_help_search(page):
    page.goto("http://resource-monitor/index.html?preview=1")
    search = page.locator('input[aria-label^="搜索应用"]').first
    search.fill("Arc")
    help_button = page.get_by_role("button", name="统计口径与监控范围")
    help_button.hover()
    page.locator(".fh-help__content").first.wait_for()
    page.keyboard.press("Escape")
    page.keyboard.type("123")
    assert search.input_value()=="Arc123" and search.evaluate("e=>e===document.activeElement")
    print("Hover help preserves search focus and input")


def check_embedded_discard(page):
    page.route("**/widget-preview.json", lambda route: route.fulfill(json={
        "id":"resource-monitor", "title":"资源监控", "widget":MANIFESTS["resource-monitor"]["widget"]}))
    page.goto("http://localhost/plugin-canvas.html?preview=http://resource-monitor/")
    def start():
        page.get_by_role("button", name="添加组件").click()
        page.get_by_role("combobox", name="组件来源").click()
        page.get_by_role("option", name="资源监控").click()
        title = page.frame_locator("#widgetEditor").locator("#card-title")
        title.wait_for()
        # 等待编辑器完成就绪握手并投递初始规范化草稿，避免首次输入抢在 initialDraft 记录之前
        page.locator("button.fh-widget-save:enabled").wait_for()
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        return title
    title = start()
    title.fill("临时标题")
    title.press("Escape")
    page.get_by_role("button", name="继续编辑").click()
    assert title.input_value()=="临时标题"
    title.press("Escape")
    page.get_by_role("button", name="放弃修改").click()
    page.locator("#widgetForm").wait_for(state="detached")
    assert not page.locator(".canvas-card").count()
    title = start()
    title.fill("新标题")
    title.fill("")
    title.press("Escape")
    page.locator("#widgetForm").wait_for(state="detached")
    assert not page.locator(".canvas-card").count()
    page.unroute("**/widget-preview.json")
    print("Embedded editor Escape protects unsaved changes, discards on request and accepts reverted drafts")


def check_source_switch(page):
    # Isolate the native API stub to this canvas fixture. No disk writes.
    page.add_init_script("""if(location.search==='?source-test'){
      window.__TAURI__={core:{invoke:async(command,args)=>{
        if(command!=='plugin_canvas_api')return null;
        if(args.action==='get')return {
          layout:{active:'a',boards:[{id:'a',title:'测试',cards:[]}],pinned:false},
          sources:['来源一','来源二'].map((title,i)=>({title,id:'overview-'+i,builtin:'local-overview'}))
        };
        if(args.action==='save')throw Error('unexpected save');
        return {};
      }}};
    }""")
    page.goto("http://localhost/plugin-canvas.html?source-test")
    page.get_by_role("button", name="添加第一个组件").click()
    source = page.get_by_role("combobox", name="组件来源")
    source.click()
    page.get_by_role("option", name="来源一").click()
    page.get_by_role("button", name="上移物理内存").click()
    page.locator('[aria-controls="cardFields"]').click()
    for discard in [False, True]:
        source.click()
        page.get_by_role("option", name="来源二").click()
        page.get_by_role("button", name="放弃修改" if discard else "继续编辑").click()
        expected = "cpu" if discard else "memory"
        page.wait_for_function("v=>document.querySelector('.overview-options [data-source]')?.dataset.source===v",arg=expected)
        assert ("来源二" if discard else "来源一") in source.inner_text()
    page.keyboard.press("Escape")
    page.locator("#widgetForm").wait_for(state="detached")
    print("Source switching waits for a discard decision")


def check_host_entries(page):
    # The redirect-only index is not an application surface. New pages must
    # mount, paint and respond to live theme changes in both viewport sizes.
    entries = sorted(p.stem for p in HOST.glob("*.html") if p.name != "index.html")
    assert entries
    for name in entries:
        page.goto(f"http://localhost/{name}.html?preview=demo")
        page.wait_for_function("document.body.innerText.trim().length > 0")
        for width in (375, 980):
            page.set_viewport_size({"width":width, "height":720})
            for theme in ("dark","light"):
                error = page.evaluate("""async theme=>{
                    window.FlowHubTheme.set(theme);
                    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
                    if(document.documentElement.dataset.theme!==theme)return 'theme';
                    if(document.documentElement.scrollWidth>innerWidth+1)return 'overflow';
                    return '';
                }""", theme)
                assert not error, (name,width,theme,error)
    page.evaluate("window.FlowHubTheme.set('system')")
    print(f"{len(entries)} host pages mounted at two widths with live theme transitions")


def check_board_transactions(page):
    page.goto("http://localhost/plugin-canvas.html")
    more = page.locator("#canvasMore")
    def choose(action):
        more.click()
        page.locator("#"+action).click()
    def failed_write():
        page.evaluate("""() => {
          const write=Storage.prototype.setItem;
          Storage.prototype.setItem=function(k,v){
            if (k==='flowhub-canvas-preview') {
              Storage.prototype.setItem=write;
              throw new DOMException('Simulated write failure','QuotaExceededError');
            }
            return write.call(this,k,v);
          };
        }""")
    def titles():
        return page.evaluate("JSON.parse(localStorage.getItem('flowhub-canvas-preview'))?.boards.map(b=>b.title) ?? []")
    def discard():
        keep=page.get_by_role("button",name="继续编辑")
        keep.wait_for()
        assert keep.evaluate("e=>e===document.activeElement")
        page.get_by_role("button",name="放弃修改").click()
        page.locator("#nameForm").wait_for(state="detached")
    choose("newBoard")
    field=page.locator("#boardName")
    save=page.locator("#nameForm button[type=submit]")
    error=page.locator(".canvas-board-dialog [role=alert]")
    field.fill("不应写入")
    failed_write()
    save.click()
    error.wait_for()
    assert field.input_value()=="不应写入" and titles()==[]
    page.keyboard.press("Escape")
    discard()
    choose("newBoard")
    field.fill("第二个布局")
    save.click()
    field.wait_for(state="detached")
    assert titles()==["默认布局","第二个布局"]
    choose("rename")
    field.fill("改名")
    failed_write()
    save.click()
    error.wait_for()
    assert titles()==["默认布局","第二个布局"] and field.input_value()=="改名"
    save.click()
    field.wait_for(state="detached")
    choose("removeBoard")
    failed_write()
    page.locator("#confirmDelete").click()
    error.wait_for()
    assert titles()==["默认布局","改名"]
    page.locator("#confirmDelete").click()
    error.wait_for(state="detached")
    page.reload()
    assert titles()==["默认布局"]
    page.evaluate("localStorage.removeItem('flowhub-canvas-preview')")
    more.click()
    page.get_by_role("menuitem",name="紧凑状态条").click()
    enabled=page.get_by_role("switch",name="启用紧凑入口")
    enabled.click()
    page.keyboard.press("Escape")
    page.get_by_role("button",name="继续编辑").click()
    assert enabled.get_attribute("aria-checked")=="true"
    enabled.click()
    page.keyboard.press("Escape")
    enabled.wait_for(state="detached")
    print("Board writes stay isolated after failure and compact preferences survive cancel")


def check_import_draft(page):
    page.goto("http://localhost/frame")
    frame=open_frame(page,"twofa","panel",375)
    frame.get_by_role("button",name="导入账户").click()
    field=frame.locator("#twofa-import-uri")
    field.fill("fixture-unsaved")
    field.press("Escape")
    keep=frame.get_by_role("button",name="继续编辑")
    keep.wait_for()
    assert keep.evaluate("e=>document.activeElement===e")
    keep.click()
    assert field.input_value()=="fixture-unsaved"
    field.press("Escape")
    frame.get_by_role("button",name="放弃修改").click()
    field.wait_for(state="detached")
    print("Import editor keeps typed changes until explicit discard")


def check_single_action(page):
    # Stub native reads only. No native picker or installation should be attempted.
    page.add_init_script("""if(location.pathname==='/plugin-market.html'){
      window.__TAURI__={core:{invoke:async(command,args)=>{
        if(command!=='plugin_api')throw Error(command);
        if(args.action==='sources'||args.action==='list') return [];
        throw Error(args.action);
      }}};
    }""")
    page.goto("http://localhost/plugin-market.html")
    page.get_by_role("button", name="安装本地插件", exact=True).wait_for()
    assert not page.get_by_role("button", name="插件市场更多操作").count()
    for width in (320, 375, 600):
        page.set_viewport_size({"width":width,"height":620})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_role("button",name="来源设置").first.click()
    field=page.locator("#source-name")
    field.fill("测试来源")
    field.press("Escape")
    page.get_by_role("button",name="继续编辑").click()
    assert field.input_value()=="测试来源"
    page.locator(".market-sources-dialog").get_by_role("button",name="取消").click()
    page.get_by_role("button",name="放弃修改").click()
    field.wait_for(state="detached")
    assert page.locator(".market-sources-dialog").is_visible()
    page.keyboard.press("Escape")
    page.locator(".market-sources-dialog").wait_for(state="detached")
    print("Single market action and source editor discard passed")


def check_host_menu(page):
    if not (HOST / "react/host.js").is_file():
        raise RuntimeError("Build the host first with pnpm --dir app run build:ui")
    page.set_viewport_size({"width": 930, "height": 720})
    page.goto("http://localhost/plugin-canvas.html")
    trigger = page.locator("#canvasMore")
    trigger.wait_for()
    page.wait_for_function("document.querySelector('#canvasMore')?.matches(':enabled')")
    check_menu_keys(page.main_frame, trigger)
    print("Host toolbar and plugin menus agree on ArrowUp, ArrowDown and Escape")


def check_machine_return(page):
    # A removed machine should still offer a way back to the previous chart range.
    page.set_viewport_size({"width": 390, "height": 700})
    page.goto(
        "http://machines/machines.html?widgetSettings=1&row=missing&returnRange=7d"
    )
    back = page.get_by_role("button", name="返回监控曲线")
    back.wait_for()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    back.press("Enter")
    page.wait_for_url("**/widget-detail.html?range=7d")


def check_order(page):
    rows = [
        dict(
            id=chr(97 + i) * 64,
            name=f"Service {i}",
            image="test",
            state="running",
            status="running",
            project=project,
            ports="",
            service="task",
        )
        for i, project in enumerate(["a", "a", "b", "c", ""])
    ]
    page.evaluate(
        """rows=>{
      window.mockList = e=>{
        if(e.data?.type!=='flowhub:widget-rpc')return;
        const {params,id,token}=e.data;
        if(params.action!=='management'||!['list','images','image_pull_status'].includes(params.method))throw Error('unexpected Docker request');
        const result=params.method==='list'?{context:'fixture',containers:rows}:params.method==='images'?{images:[]}:{job:null};
        e.source.postMessage({type:'flowhub:widget-result',id,token,result},'*');
      };window.addEventListener('message',window.mockList);
    }""",
        rows,
    )
    frame = open_frame(page, "docker", "detail", 800, dict(config=dict(type="compose")))
    handle = frame.locator('[data-order-handle="a"]')
    handle.wait_for()

    def order(expected):
        frame.wait_for_function(
            "s=>[...document.querySelectorAll('[data-docker-project]')].map(e=>e.dataset.dockerProject).join()===s",
            arg=expected,
        )

    order("a,b,c")
    for key, expected in [
        ("End", "b,c,a"),
        ("Home", "a,b,c"),
        ("ArrowDown", "b,a,c"),
        ("ArrowUp", "a,b,c"),
        ("Alt+ArrowDown", "b,a,c"),
        ("Alt+ArrowUp", "a,b,c"),
    ]:
        handle.press(key)
        order(expected)
        frame.wait_for_function("document.activeElement?.dataset.orderHandle==='a'")
    for cancel in (True, False):
        src = handle.bounding_box()
        dst = frame.locator('[data-order-item="b"]').bounding_box()
        page.mouse.move(src["x"] + 10, src["y"] + 10)
        page.mouse.down()
        page.mouse.move(dst["x"] + 30, dst["y"] + dst["height"] - 7, steps=5)
        frame.locator(".widget-drag-ghost").wait_for()
        if cancel:
            page.keyboard.press("Escape")
        page.mouse.up()
        frame.locator(".widget-drag-ghost").wait_for(state="detached")
        order("a,b,c" if cancel else "b,a,c")
    page.evaluate("window.removeEventListener('message',window.mockList)")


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
    check_editor_bridge(page)
    check_surfaces(page)
    check_card_title(page)
    check_navigation(page)
    check_resource_controls(page)
    check_order(page)
    check_dialog(page)
    check_machine_return(page)
    check_tables(page)
    check_host_menu(page)
    check_active_search(page)
    check_help(page)
    check_overview_order(page)
    check_help_search(page)
    check_editor_safety(page)
    check_embedded_discard(page)
    check_source_switch(page)
    check_board_transactions(page)
    check_import_draft(page)
    check_host_entries(page)
    check_single_action(page)
    assert not errors, errors
    browser.close()
    print("Hosted surfaces, glass round trip, keyboard sorting and dialog focus passed")

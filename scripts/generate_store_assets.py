from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
STORE = ROOT / "store-assets"
ICONS = ROOT / "extension" / "icons"


def font(size, bold=False):
    candidates = [
        "/System/Library/Fonts/PingFang.ttc",
        "/System/Library/Fonts/STHeiti Light.ttc",
        "/Library/Fonts/Arial Unicode.ttf",
        "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
    ]
    for path in candidates:
        if path and Path(path).exists():
            return ImageFont.truetype(path, size=size, index=0)
    return ImageFont.load_default()


FONT_18 = font(18)
FONT_20 = font(20)
FONT_24 = font(24)
FONT_28 = font(28)
FONT_32 = font(32)
FONT_40 = font(40)
FONT_54 = font(54)
FONT_70 = font(70)


def gradient(size, start, end, vertical=True):
    width, height = size
    image = Image.new("RGB", size, start)
    draw = ImageDraw.Draw(image)
    steps = height if vertical else width
    for index in range(steps):
        ratio = index / max(1, steps - 1)
        color = tuple(round(start[i] * (1 - ratio) + end[i] * ratio) for i in range(3))
        if vertical:
            draw.line([(0, index), (width, index)], fill=color)
        else:
            draw.line([(index, 0), (index, height)], fill=color)
    return image


def centered_text(draw, box, text, fnt, fill):
    left, top, right, bottom = box
    text_box = draw.textbbox((0, 0), text, font=fnt)
    width = text_box[2] - text_box[0]
    height = text_box[3] - text_box[1]
    draw.text(
        (left + (right - left - width) / 2, top + (bottom - top - height) / 2 - 2),
        text,
        font=fnt,
        fill=fill,
    )


def draw_icon(size):
    base_size = 128
    scale = 4
    canvas = Image.new("RGBA", (base_size * scale, base_size * scale), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    s = scale

    draw.rounded_rectangle(
        [4 * s, 4 * s, (base_size - 4) * s, (base_size - 4) * s],
        radius=26 * s,
        fill=(31, 111, 235, 255),
    )
    draw.rounded_rectangle(
        [10 * s, 10 * s, (base_size - 10) * s, (base_size - 10) * s],
        radius=20 * s,
        outline=(125, 211, 252, 255),
        width=2 * s,
    )
    draw.rounded_rectangle(
        [30 * s, 20 * s, 90 * s, 108 * s],
        radius=9 * s,
        fill=(248, 250, 252, 255),
    )
    draw.polygon([(73 * s, 20 * s), (90 * s, 37 * s), (73 * s, 37 * s)], fill=(219, 234, 254, 255))
    draw.line([(43 * s, 49 * s), (77 * s, 49 * s)], fill=(59, 130, 246, 255), width=5 * s)
    draw.line([(43 * s, 65 * s), (77 * s, 65 * s)], fill=(148, 163, 184, 255), width=4 * s)
    draw.line([(43 * s, 80 * s), (70 * s, 80 * s)], fill=(148, 163, 184, 255), width=4 * s)
    draw.rounded_rectangle([47 * s, 43 * s, 84 * s, 57 * s], radius=4 * s, outline=(34, 197, 94, 255), width=3 * s)
    draw.polygon(
        [(72 * s, 78 * s), (111 * s, 98 * s), (94 * s, 105 * s), (86 * s, 121 * s)],
        fill=(15, 23, 42, 255),
    )
    draw.line([(94 * s, 102 * s), (105 * s, 119 * s)], fill=(248, 250, 252, 255), width=4 * s)

    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def save_icons():
    STORE.mkdir(exist_ok=True)
    ICONS.mkdir(exist_ok=True)
    for size in [16, 32, 48, 128]:
        icon = draw_icon(size)
        icon.save(ICONS / f"icon-{size}.png")
        icon.save(STORE / f"icon-{size}.png")


def pill(draw, xy, text, bg, fg=(15, 23, 42), fnt=FONT_20):
    draw.rounded_rectangle(xy, radius=12, fill=bg)
    left, top, right, bottom = xy
    centered_text(draw, (left, top, right, bottom), text, fnt, fg)


def draw_browser_frame(draw, box, title):
    left, top, right, bottom = box
    draw.rounded_rectangle(box, radius=18, fill=(255, 255, 255), outline=(203, 213, 225), width=2)
    draw.rounded_rectangle([left, top, right, top + 54], radius=18, fill=(241, 245, 249))
    draw.rectangle([left, top + 34, right, top + 54], fill=(241, 245, 249))
    for i, color in enumerate([(248, 113, 113), (251, 191, 36), (74, 222, 128)]):
        draw.ellipse([left + 24 + i * 22, top + 20, left + 36 + i * 22, top + 32], fill=color)
    draw.rounded_rectangle([left + 110, top + 14, right - 24, top + 40], radius=13, fill=(255, 255, 255), outline=(226, 232, 240))
    draw.text((left + 128, top + 17), title, fill=(71, 85, 105), font=FONT_18)


def draw_toolbar(draw, x, y):
    draw.rounded_rectangle([x, y, x + 112, y + 560], radius=14, fill=(247, 250, 255), outline=(148, 163, 184), width=2)
    draw.rounded_rectangle([x + 12, y + 12, x + 100, y + 90], radius=10, fill=(255, 255, 255), outline=(203, 213, 225))
    draw.text((x + 22, y + 24), "HTML", fill=(15, 39, 68), font=FONT_20)
    draw.text((x + 22, y + 50), "Editor", fill=(15, 39, 68), font=FONT_20)
    items = [
        ("查找", (219, 234, 254), (29, 78, 216)),
        ("修改", (224, 231, 255), (67, 56, 202)),
        ("目录", (237, 233, 254), (109, 40, 217)),
        ("术语", (254, 243, 199), (146, 64, 14)),
        ("保存", (220, 252, 231), (22, 101, 52)),
        ("导出", (207, 250, 254), (14, 116, 144)),
    ]
    top = y + 112
    for label, bg, fg in items:
        draw.rounded_rectangle([x + 12, top, x + 100, top + 42], radius=8, fill=bg, outline=(203, 213, 225))
        centered_text(draw, (x + 12, top, x + 100, top + 42), label, FONT_20, fg)
        top += 52
    draw.rounded_rectangle([x + 12, y + 502, x + 100, y + 544], radius=8, fill=(220, 38, 38))
    centered_text(draw, (x + 12, y + 502, x + 100, y + 544), "退出", FONT_20, (255, 255, 255))


def draw_document(draw, x, y, w, h, active_text="点击文字直接修改"):
    draw.rounded_rectangle([x, y, x + w, y + h], radius=16, fill=(255, 255, 255), outline=(203, 213, 225), width=2)
    draw.text((x + 48, y + 42), "文档说明与产品概述", fill=(15, 39, 68), font=FONT_32)
    draw.line([x + 48, y + 90, x + w - 48, y + 90], fill=(37, 99, 235), width=3)
    draw.text((x + 48, y + 126), "1.1 文档目的与范围", fill=(30, 64, 124), font=FONT_24)
    y0 = y + 176
    lines = [
        "本文档用于沉淀产品需求、接口说明和交付范围。",
        "编辑模式中，鼠标点击页面文字即可直接修改内容。",
        "保存前可以查看 Diff，确认后写回本地 HTML 文件。",
        "支持搜索替换、术语检查、SVG 文本和图片信息编辑。",
    ]
    for index, line in enumerate(lines):
        draw.text((x + 48, y0 + index * 44), line, fill=(51, 65, 85), font=FONT_24)
    draw.rounded_rectangle([x + 44, y0 + 37, x + 530, y0 + 78], radius=8, fill=(254, 249, 195), outline=(37, 99, 235), width=2)
    draw.text((x + 58, y0 + 44), active_text, fill=(15, 23, 42), font=FONT_24)


def screenshot_edit():
    image = gradient((1280, 800), (237, 246, 255), (248, 250, 252))
    draw = ImageDraw.Draw(image)
    draw_browser_frame(draw, [42, 42, 1238, 758], "file:///Users/.../产品需求文档.html")
    draw_document(draw, 90, 124, 940, 590)
    draw_toolbar(draw, 1060, 124)
    draw.text((90, 690), "在打开的 HTML 页面里直接改文字，不需要进入单独编辑器。", fill=(37, 99, 235), font=FONT_28)
    image.save(STORE / "screenshot-1-edit-in-page-1280x800.png")


def screenshot_search():
    image = gradient((1280, 800), (240, 249, 255), (248, 250, 252))
    draw = ImageDraw.Draw(image)
    draw_browser_frame(draw, [42, 42, 1238, 758], "搜索与替换")
    draw_document(draw, 90, 124, 650, 590, "把“示列”替换为“示例”")
    draw.rounded_rectangle([770, 124, 1158, 640], radius=16, fill=(248, 250, 252), outline=(203, 213, 225), width=2)
    draw.text((800, 158), "搜索与替换", fill=(15, 39, 68), font=FONT_28)
    draw.rounded_rectangle([800, 214, 1128, 262], radius=8, fill=(255, 255, 255), outline=(147, 197, 253), width=2)
    draw.text((818, 226), "示列", fill=(15, 23, 42), font=FONT_24)
    draw.rounded_rectangle([800, 294, 1128, 342], radius=8, fill=(255, 255, 255), outline=(203, 213, 225))
    draw.text((818, 306), "示例", fill=(15, 23, 42), font=FONT_24)
    pill(draw, [800, 384, 958, 432], "查找", (37, 99, 235), (255, 255, 255), FONT_22 if False else FONT_20)
    pill(draw, [970, 384, 1128, 432], "全部替换", (255, 255, 255), (15, 23, 42), FONT_20)
    draw.rounded_rectangle([800, 470, 1128, 530], radius=10, fill=(239, 246, 255), outline=(191, 219, 254))
    draw.text((820, 488), "匹配 3 处，本次成功替换 3 处。", fill=(30, 64, 124), font=FONT_20)
    draw.text((90, 690), "查找、定位、替换当前或全部替换，结果会进入修改列表。", fill=(37, 99, 235), font=FONT_28)
    image.save(STORE / "screenshot-2-search-replace-1280x800.png")


def screenshot_diff():
    image = gradient((1280, 800), (245, 243, 255), (248, 250, 252))
    draw = ImageDraw.Draw(image)
    draw_browser_frame(draw, [42, 42, 1238, 758], "保存前 Diff")
    draw_document(draw, 90, 124, 610, 590, "保存前先确认每一处修改")
    draw.rounded_rectangle([730, 124, 1168, 640], radius=16, fill=(248, 250, 252), outline=(203, 213, 225), width=2)
    draw.text((760, 158), "保存前 Diff", fill=(15, 39, 68), font=FONT_28)
    pairs = [
        ("示列", "示例"),
        ("帐户", "账户"),
        ("登陆", "登录"),
    ]
    y = 220
    for before, after in pairs:
        draw.rounded_rectangle([760, y, 1138, y + 70], radius=10, fill=(255, 255, 255), outline=(226, 232, 240))
        draw.text((782, y + 20), before, fill=(220, 38, 38), font=FONT_24)
        draw.text((928, y + 20), "→", fill=(71, 85, 105), font=FONT_24)
        draw.text((980, y + 20), after, fill=(5, 150, 105), font=FONT_24)
        y += 88
    pill(draw, [760, 520, 934, 572], "确认保存", (37, 99, 235), (255, 255, 255), FONT_20)
    pill(draw, [954, 520, 1138, 572], "返回修改列表", (255, 255, 255), (15, 23, 42), FONT_20)
    draw.text((90, 690), "保存前检查 Diff，本地保存助手会自动生成备份文件。", fill=(91, 33, 182), font=FONT_28)
    image.save(STORE / "screenshot-3-save-diff-1280x800.png")


def promo_small():
    image = gradient((440, 280), (239, 246, 255), (255, 255, 255), vertical=False)
    draw = ImageDraw.Draw(image)
    icon = draw_icon(84)
    image.alpha_composite(icon, (28, 32)) if image.mode == "RGBA" else image.paste(icon, (28, 32), icon)
    draw.text((126, 42), "HTML Click Editor", fill=(15, 39, 68), font=FONT_32)
    draw.text((126, 86), "像改文档一样修改 HTML", fill=(37, 99, 235), font=FONT_24)
    draw.rounded_rectangle([32, 146, 408, 230], radius=18, fill=(255, 255, 255), outline=(191, 219, 254), width=2)
    draw.text((58, 166), "点击文字编辑 · 搜索替换 · 保存前 Diff", fill=(30, 64, 124), font=FONT_20)
    draw.text((58, 196), "适合本地 HTML 文档审校与发布前修订", fill=(71, 85, 105), font=FONT_18)
    image.save(STORE / "promo-small-440x280.png")


def marquee():
    image = gradient((1400, 560), (219, 234, 254), (255, 255, 255), vertical=False)
    draw = ImageDraw.Draw(image)
    icon = draw_icon(128)
    image.paste(icon, (90, 88), icon)
    draw.text((250, 100), "HTML Click Editor", fill=(15, 39, 68), font=FONT_54)
    draw.text((254, 180), "直接点击文字修改", fill=(37, 99, 235), font=FONT_40)
    draw.text((254, 242), "搜索替换 · 术语检查 · 保存前 Diff", fill=(51, 65, 85), font=FONT_28)
    draw.text((254, 286), "适合本地 HTML 文档审校", fill=(51, 65, 85), font=FONT_28)
    draw.rounded_rectangle([850, 84, 1290, 480], radius=24, fill=(255, 255, 255), outline=(191, 219, 254), width=2)
    draw.text((890, 122), "文档说明与产品概述", fill=(15, 39, 68), font=FONT_32)
    draw.line([890, 174, 1250, 174], fill=(37, 99, 235), width=3)
    draw.rounded_rectangle([890, 220, 1228, 266], radius=8, fill=(254, 249, 195), outline=(37, 99, 235), width=2)
    draw.text((910, 230), "点击这里即可修改文字", fill=(15, 23, 42), font=FONT_24)
    draw.rounded_rectangle([890, 320, 1040, 372], radius=10, fill=(220, 252, 231), outline=(134, 239, 172))
    centered_text(draw, (890, 320, 1040, 372), "保存", FONT_24, (22, 101, 52))
    draw.rounded_rectangle([1060, 320, 1228, 372], radius=10, fill=(219, 234, 254), outline=(147, 197, 253))
    centered_text(draw, (1060, 320, 1228, 372), "查看 Diff", FONT_24, (29, 78, 216))
    image.save(STORE / "marquee-1400x560.png")


def main():
    STORE.mkdir(exist_ok=True)
    ICONS.mkdir(exist_ok=True)
    save_icons()
    promo_small()
    marquee()
    screenshot_edit()
    screenshot_search()
    screenshot_diff()


if __name__ == "__main__":
    main()

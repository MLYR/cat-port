from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"
BUILD.mkdir(exist_ok=True)


def make_base_image(size: int) -> Image.Image:
    image = Image.new("RGBA", (size, size), (7, 16, 25, 255))
    draw = ImageDraw.Draw(image)

    for y in range(size):
        ratio = y / max(size - 1, 1)
        r = int(7 + (255 - 7) * ratio * 0.18)
        g = int(16 + (180 - 16) * ratio * 0.32)
        b = int(25 + (84 - 25) * ratio * 0.52)
        draw.line((0, y, size, y), fill=(r, g, b, 255))

    margin = int(size * 0.12)
    draw.rounded_rectangle(
        (margin, margin, size - margin, size - margin),
        radius=int(size * 0.2),
        fill=(11, 26, 41, 220),
        outline=(255, 180, 84, 235),
        width=max(2, size // 32),
    )

    inner_margin = int(size * 0.22)
    draw.rounded_rectangle(
        (inner_margin, inner_margin, size - inner_margin, size - inner_margin),
        radius=int(size * 0.15),
        fill=(255, 180, 84, 235),
    )

    font_size = max(18, int(size * 0.33))
    try:
        font = ImageFont.truetype("msyh.ttc", font_size)
    except OSError:
        font = ImageFont.load_default()

    text = "猫"
    bbox = draw.textbbox((0, 0), text, font=font)
    text_w = bbox[2] - bbox[0]
    text_h = bbox[3] - bbox[1]
    draw.text(
        ((size - text_w) / 2, (size - text_h) / 2 - size * 0.02),
        text,
        font=font,
        fill=(14, 21, 31, 255),
    )

    return image


def save_icon() -> None:
    sizes = [16, 24, 32, 48, 64, 128, 256]
    images = [make_base_image(size) for size in sizes]
    images[0].save(BUILD / "icon.ico", format="ICO", sizes=[(s, s) for s in sizes])


def save_installer_graphics() -> None:
    icon_source = BUILD / "icon.ico"
    for name in ["installerIcon.ico", "uninstallerIcon.ico", "installerHeaderIcon.ico"]:
      if icon_source.exists():
        (BUILD / name).write_bytes(icon_source.read_bytes())

    splash = Image.new("RGB", (164, 314), (11, 26, 41))
    draw = ImageDraw.Draw(splash)
    for y in range(314):
        ratio = y / 313
        r = int(11 + (255 - 11) * ratio * 0.35)
        g = int(26 + (180 - 26) * ratio * 0.25)
        b = int(41 + (84 - 41) * ratio * 0.55)
        draw.line((0, y, 164, y), fill=(r, g, b))

    badge = make_base_image(96).convert("RGB")
    splash.paste(badge, (34, 36))

    try:
        title_font = ImageFont.truetype("msyh.ttc", 22)
        body_font = ImageFont.truetype("msyh.ttc", 12)
    except OSError:
        title_font = ImageFont.load_default()
        body_font = ImageFont.load_default()

    draw.text((18, 154), "猫港进程管家", fill=(255, 245, 226), font=title_font)
    draw.text((18, 188), "本机进程搜索 · 端口定位 · 安全结束进程", fill=(220, 229, 240), font=body_font)
    splash.save(BUILD / "installerSidebar.bmp", format="BMP")


if __name__ == "__main__":
    save_icon()
    save_installer_graphics()

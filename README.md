# tertium-icons
Free svg and font icons

![tertium-icons artboard](https://github.com/Tertiumnon/tertium-icons/blob/master/artboard.png "tertium-icons artboard")

## Build

The font (`fonts/`, `style.css`, `demo.html`) is generated from `svg/` locally with
[Bun](https://bun.sh) — no web services involved:

```
bun install
bun run build   # regenerate fonts + style.css + demo.html
bun run test    # verify the generated font
```

## Sources

Original icons by Tertiumnon. The 2020+ additions are derived from
[line-awesome](https://github.com/icons8/line-awesome) 1.3.0 (MIT); its license
text is bundled in [licenses/line-awesome.md](licenses/line-awesome.md).

Device/status icons (`monitor`, `bluetooth`, `usb`, `wifi-off`, `power`, `settings`,
`speaker`, `battery-charging-full`, `battery-alert`, `battery-low`, `battery-unknown`,
`cast`, `cast-connected`, `volume-off`, `headphones`) are from Google
[Material Symbols](https://github.com/google/material-design-icons) (Apache-2.0;
license text in [licenses/material-symbols.md](licenses/material-symbols.md)).

## Support

If this project is useful to you, you can support its development on [Ko-fi](https://ko-fi.com/tertiumnon).

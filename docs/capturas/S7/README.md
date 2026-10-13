# Capturas del slice S7 — tema oscuro

Home y Crear campaña en los tres modos, tomadas con Playwright sobre el `index.html` de esta rama
(1280×900; `campana-*` va a página completa). El script está en `.context/capturas.mjs`.

| Archivo | Sistema | Tema del Radar |
|---|---|---|
| `home-claro.png`, `campana-claro.png` | claro | Claro |
| `home-oscuro.png`, `campana-oscuro.png` | claro | Oscuro |
| `home-auto-oscuro.png`, `campana-auto-oscuro.png` | oscuro | Automático |

Las de oscuro y las de automático+oscuro son idénticas byte a byte: eso es justamente lo que
arregla el bug 7.1. Antes del arreglo, en automático se veían los sellos numerados, las barras y
los tooltips con los colores del tema claro.

En Crear campaña se nota también el 7.2: los `<select>` e `<input>` nativos ahora se dibujan
oscuros en vez de blancos.

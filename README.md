# Open Quipu

Visualizador estático del archivo de [Open Quipu](https://github.com/open-quipu/quipus). Disponible en español, portugués e inglés.

## Desarrollo

Requiere Node.js 24. Los componentes de shadcn/ui se renderizan a HTML durante la compilación y Tailwind genera su CSS. No se envía React al navegador.

```sh
npm ci
npm run build
```

El sitio se genera en `dist/`. Sirve las páginas `.html` con URLs limpias, como establece `vercel.json`. La colección y los diagramas funcionan sin JavaScript; la búsqueda carga el índice completo solo al escribir.

## Datos

La compilación usa el SQLite de Open Quipu fijado al commit [`6adc724`](https://github.com/open-quipu/quipus/tree/6adc7249e6f566ddb2ca55ac7d2490bb3fda6f05). El archivo se distribuye bajo la [licencia MIT de Open Quipu](data/LICENSE) y conserva el [aviso de licencia original de OKR](data/LICENSE-OKR.txt). Fuente original: [Open Khipu Repository 2.1.0](https://doi.org/10.5281/zenodo.18025748).

Los SVG son diagramas esquemáticos, no reconstrucciones métricas. El orden usa el ordinal de la fuente, las ramas usan la relación de parentesco documentada y los colores se aproximan con la [carta Ascher/Brezine](https://www.khipufieldguide.com/sketchbook/brezine_colors.html). Se enlazan las fotografías del Khipu Field Guide cuando están disponibles.

Para adoptar otro snapshot, reemplaza `data/quipus.sqlite` y actualiza el commit y la suma SHA-256 en `src/build.mjs`.

La tipografía [Space Grotesk](https://github.com/floriankarsten/space-grotesk) se distribuye bajo la [SIL Open Font License](src/OFL-Space-Grotesk.txt).

Los componentes de `src/ui.jsx` se adaptaron del [registro de shadcn/ui](https://ui.shadcn.com/docs/components) ([MIT](src/LICENSE-shadcn.txt)).

# Open Quipu

Visualizador estático del archivo de [Open Quipu](https://github.com/open-quipu/quipus). Disponible en español, portugués e inglés.

## Desarrollo

Requiere Node.js 24. Los componentes de shadcn/ui se renderizan a HTML durante la compilación y Tailwind genera su CSS. No se envía React al navegador.

```sh
npm ci
npm run build
```

El sitio se genera en `dist/`. Sirve las páginas `.html` con URLs limpias, como establece `vercel.json`. La colección y los diagramas funcionan sin JavaScript; la búsqueda carga el índice completo solo al escribir.

El kit de marca se genera en cada compilación. Las páginas `/brand`, `/pt/brand` y `/en/brand` ofrecen el logotipo, ilustraciones y archivos para descargar. El símbolo de `src/icon.svg` y el nombre trazado de `src/brand-wordmark.svg` son los SVG maestros; `src/brand.mjs` genera sus variantes, la portada social y el ZIP.

## Datos

La compilación usa la edición grande de Open Quipu (`large/quipus.sqlite`), fijada al commit [`455efc4`](https://github.com/open-quipu/quipus/tree/455efc485496bf5e0836119e5806ad2c9ce881e8). El archivo se distribuye bajo la [licencia MIT de Open Quipu](data/LICENSE) y conserva el [aviso de licencia original de OKR](data/LICENSE-OKR.txt). Fuente original: [Open Khipu Repository 2.1.0](https://doi.org/10.5281/zenodo.18025748).

La visualización conserva las fichas QU y añade los registros KH que no tienen una asignación curada. Los SVG con distancias registradas usan una escala de 8 unidades por centímetro para medidas válidas. Cuando solo se conocen los extremos de un grupo, las uniones individuales se distribuyen dentro de ese intervalo. Las longitudes sin una medida válida son discontinuas; los círculos huecos indican uniones aproximadas. Los símbolos de los nudos y colores representan los datos registrados, no una réplica fotográfica. Cuando existe un enlace de referencia del Khipu Field Guide, aparece con el nombre de esa fuente.

Las fotografías en `data/photographs/` se publican bajo las licencias indicadas para cada imagen en [`data/photographs.json`](data/photographs.json). Ese archivo registra el identificador KH, el número de inventario en OKR y en el museo, la ficha oficial, la imagen de origen, el crédito y la licencia. Las imágenes se convierten a WebP sin recorte y se sirven desde el sitio. Para añadir una fotografía, comprueba que representa el registro KH específico (un número de inventario compartido no basta), que es una fotografía y que su licencia permite publicarla.

Cada plano enlaza sus datos JSON: cuerdas, uniones, intervalos de color, grupos de nudos y envolturas. Los valores fuera del rango de su propia cuerda se conservan en JSON aunque no se dibujen.

El visor usa un SVG esquemático como vista inicial, con curvas anidadas y
espacio para las ramas y los nudos. Se puede descargar el SVG con las distancias
registradas en los detalles de cada registro.
La vista **3D Fibras** usa las mismas trayectorias de cuerda y los colores
Ascher, con una textura generada a partir de la torsión y la fibra cuando
constan en el registro. El relieve, el grosor visual y la profundidad son
ilustrativos. La presentación se inspira en la sala del
[Buscador de Huánuco](https://github.com/melissahuertadev/visor-quipus).

Las cuerdas clasificadas como `T` o `TPA`, o con nivel negativo en OKR, se dibujan hacia arriba. Las subsidiarias siguen la orientación de la cuerda a la que se unen. El JSON y la tabla conservan el nivel original y distinguen la orientación usada en el dibujo.

Para adoptar otro snapshot, reemplaza `data/quipus.sqlite` y actualiza el commit y la suma SHA-256 en `src/build.mjs`.

La tipografía [Space Grotesk](https://github.com/floriankarsten/space-grotesk) se distribuye bajo la [SIL Open Font License](src/OFL-Space-Grotesk.txt).

Los componentes de `src/ui.jsx` se adaptaron del [registro de shadcn/ui](https://ui.shadcn.com/docs/components) ([MIT](src/LICENSE-shadcn.txt)).

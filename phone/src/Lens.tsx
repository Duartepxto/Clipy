/** A lente do vidro: dobra o que passa por trás junto às margens. Sem suporte, fica só o vidro fosco. */
export const Lens = () => (
  <svg className="lens" width="0" height="0" aria-hidden="true">
    <filter id="lens" x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB" primitiveUnits="objectBoundingBox">
      <feImage href={MAP} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="m" />
      <feGaussianBlur in="SourceGraphic" stdDeviation=".012" result="b" />
      <feDisplacementMap in="b" in2="m" scale=".16" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  </svg>
);
// vermelho = empurra na horizontal, verde = na vertical; ao centro (cinzento) nada mexe
const MAP = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="60" preserveAspectRatio="none"><defs><linearGradient id="x"><stop offset="0" stop-color="#f00"/><stop offset=".12" stop-color="#800000"/><stop offset=".88" stop-color="#800000"/><stop offset="1" stop-color="#000"/></linearGradient><linearGradient id="y" x2="0" y2="1"><stop offset="0" stop-color="#0f0"/><stop offset=".3" stop-color="#008000"/><stop offset=".7" stop-color="#008000"/><stop offset="1" stop-color="#000"/></linearGradient></defs><rect width="300" height="60" fill="url(#x)"/><rect width="300" height="60" fill="url(#y)" style="mix-blend-mode:screen"/></svg>')}`;

// The name, painted on a road by someone in a hurry. The two Os are the potholes.
const hole = (x, y, r) => {
  const p = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * 6.283,
      k = r * (0.96 + 0.07 * Math.sin(i * 2.7 + x) + 0.05 * Math.sin(i * 1.1 + y));
    p.push(`${(x + Math.cos(a) * k).toFixed(1)},${(y + Math.sin(a) * k * 0.98).toFixed(1)}`);
  }
  return `<polygon points="${p.join(' ')}" fill="#8d877b"/><g transform="translate(${x} ${y}) scale(.84)"><g transform="translate(${-x} ${-y})"><polygon points="${p.join(' ')}" fill="#191614"/><polygon points="${p.join(' ')}" fill="url(#pud)" transform="translate(${x * 0.28} ${y * 0.34}) scale(.72 .66)"/></g></g>`;
};
export const LOGO = `<svg class="logo" viewBox="0 0 660 176" role="img" aria-label="Potholm"><defs>
<filter id="worn" x="-2%" y="-5%" width="104%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".09 .16" numOctaves="4" seed="8"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 -9 6.3"/><feComposite in="SourceGraphic" operator="in"/></filter>
<filter id="tar"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .5 0 0 0 0 .48 0 0 0 0 .45 0 0 0 .55 -.1"/><feComposite in2="SourceGraphic" operator="in"/><feBlend in2="SourceGraphic" mode="multiply"/></filter>
<linearGradient id="pud" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e0a868"/><stop offset=".55" stop-color="#7d8894"/><stop offset="1" stop-color="#3a4650"/></linearGradient></defs>
<path d="M8 20 L150 10 L330 18 L520 8 L650 22 L654 96 L644 160 L470 168 L280 160 L120 170 L10 156 L2 90 Z" fill="#4b4843" filter="url(#tar)"/>
<path d="M150 170 L172 120 L160 96 M470 8 L456 44 L470 70 L462 104 M560 166 L548 130" stroke="#2c2926" stroke-width="3" fill="none"/>
<g fill="none" stroke="#e6dcc0" stroke-width="23" stroke-linejoin="round" filter="url(#worn)"><path d="M44 140 V38 H76 a27 27 0 0 1 0 54 H44"/><path d="M214 40 H292 M253 40 V140"/><path d="M322 34 V142 M384 34 V142 M322 88 H384"/><path d="M512 34 V130 H552"/><path d="M574 142 L580 40 L606 100 L632 40 L638 142" stroke-width="20"/></g>
${hole(158, 90, 50)}${hole(450, 90, 50)}</svg>`;

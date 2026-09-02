import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const svgPath = join(root, 'public', 'icons', 'icon.svg');
const svg = readFileSync(svgPath);

function render(width, outName) {
  const r = new Resvg(svg, { fitTo: { mode: 'width', value: width } });
  const png = r.render().asPng();
  const out = join(root, 'public', 'icons', outName);
  writeFileSync(out, png);
  console.log(`wrote ${outName} (${png.length} bytes)`);
}

render(192, 'icon-192.png');
render(512, 'icon-512.png');
render(512, 'icon-maskable-512.png');

import { access, cp, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist');
const files = ['index.html', 'styles.css', 'base.css', 'tokens.css', 'src', 'assets'];
const entryPoints = ['src/main.js', 'src/map-view.js', 'src/simulation.js'];

await Promise.all([...files, ...entryPoints].map((name) => access(join(root, name))));
await rm(output, { force: true, recursive: true });
await mkdir(output);
await Promise.all(files.map((name) => cp(join(root, name), join(output, name), { recursive: true })));
console.log('Built Pixel Empire in dist/');

// Draws Bababoi's app icon and writes every picture the app needs from it:
// the icon itself, the three Android layers, the splash picture and the
// browser-tab icon. The drawing lives in this file; the PNG files in
// assets/images are only its output, so change the icon here and run it again.
//
// Run from the mobile folder:   node scripts/make-icons.mjs
//
// It needs Chrome or Edge on this computer (it uses one of them, unseen, to
// turn the drawing into PNG files). Set CHROME_PATH to point at another one.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

// ---------------------------------------------------------------- colours

const ROSE = '#F0849F'; // the first b
const SKY = '#5AA5E6'; // the second b
const SKY_CARD = '#BFE0FB'; // the photo peeking out behind
const VANILLA = '#FFF4D9'; // the picture inside the photo
const TAPE = '#FFE791';
const LEMON = '#FFD966'; // the star, and the middle of the flower
const MINT = '#8FDDBB'; // the flower
const PINK_FROM = '#FFE8EF'; // background, top left
const PINK_TO = '#FFC9D9'; // background, bottom right

// ----------------------------------------------------------------- shapes

const HEART =
  'M0 10C-4 6-12 1-12-5C-12-9-9-11-6-11C-3-11-1-9 0-7C1-9 3-11 6-11C9-11 12-9 12-5C12 1 4 6 0 10Z';
const STAR =
  'M0-10L2.7-3.72L9.51-3.09L4.37 1.42L5.88 8.09L0 4.6L-5.88 8.09L-4.37 1.42L-9.51-3.09L-2.7-3.72Z';
const SPARKLE = 'M0-8Q0 0 8 0Q0 0 0 8Q0 0-8 0Q0 0 0-8Z';

const at = (x, y, scale, turn = 0) =>
  `transform="translate(${x},${y}) rotate(${turn}) scale(${scale})"`;

/** One lowercase b: a stem, a round bowl, and a heart-shaped hole in the bowl. */
function letterB(x, colour, hole) {
  return (
    `<rect x="${x}" width="16" height="96" rx="8" fill="${colour}"/>` +
    `<circle cx="${x + 30}" cy="66" r="30" fill="${colour}"/>` +
    `<path transform="translate(${x + 30},67) scale(1.2)" fill="${hole}" d="${HEART}"/>`
  );
}

function star(x, y, scale, colour, turn) {
  return `<path ${at(x, y, scale, turn)} d="${STAR}" fill="${colour}" stroke="${colour}" stroke-width="3" stroke-linejoin="round"/>`;
}

function flower(x, y, scale, petals, middle) {
  const spots = [
    [-7, 0],
    [7, 0],
    [0, -7],
    [0, 7],
  ];
  return (
    `<g ${at(x, y, scale, 20)}>` +
    spots.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="7" fill="${petals}"/>`).join('') +
    `<circle r="4.5" fill="${middle}"/></g>`
  );
}

function sparkle(x, y, scale) {
  return `<path ${at(x, y, scale)} fill="#FFFFFF" d="${SPARKLE}"/>`;
}

// Everything is drawn on a square 168 units wide, with (84, 84) in the middle.

/**
 * The two instant photos: a blue one behind, and in front a white one, tilted,
 * holding the two letters, with tape on top and a star and a flower stuck on
 * its white strip. `size` grows or shrinks the pair around the middle.
 */
function photos(size) {
  return (
    `<g transform="translate(84,84) scale(${size}) translate(-84,-84)">` +
    `<rect x="38" y="26" width="100" height="116" rx="8" fill="${SKY_CARD}" transform="rotate(9 84 84)"/>` +
    `<g transform="rotate(-6 84 84)">` +
    `<rect x="32" y="24" width="104" height="120" rx="8" fill="#FFFFFF"/>` +
    `<rect x="40" y="32" width="88" height="80" rx="5" fill="${VANILLA}"/>` +
    `<g transform="translate(45.6,41.3) scale(0.64)">${letterB(0, ROSE, VANILLA)}${letterB(60, SKY, VANILLA)}</g>` +
    `<rect x="66" y="16" width="36" height="14" rx="2" fill="${TAPE}" transform="rotate(4 84 23)"/>` +
    star(119, 128, 0.85, LEMON, 10) +
    flower(99, 129, 0.55, MINT, LEMON) +
    `</g></g>`
  );
}

/**
 * The front photo as one flat colour, for Android's "themed icons", where the
 * phone paints the icon in its own colour and only the outline counts. The
 * photo behind is left out: in one colour it was only a few loose slivers.
 * White in the mask is kept and black is cut away.
 */
function photoInOneColour(size) {
  return (
    `<defs><mask id="cut" maskUnits="userSpaceOnUse" x="-42" y="-42" width="252" height="252">` +
    `<g transform="translate(84,84) scale(${size}) translate(-84,-84)">` +
    `<g transform="rotate(-6 84 84)">` +
    `<rect x="32" y="24" width="104" height="120" rx="8" fill="#FFF"/>` +
    `<rect x="40" y="32" width="88" height="80" rx="5" fill="#000"/>` +
    `<g transform="translate(45.6,41.3) scale(0.64)">${letterB(0, '#FFF', '#000')}${letterB(60, '#FFF', '#000')}</g>` +
    star(119, 128, 0.85, '#000', 10) +
    flower(99, 129, 0.55, '#000', '#000') +
    `</g></g></mask></defs>` +
    `<rect x="-42" y="-42" width="252" height="252" fill="#000000" mask="url(#cut)"/>`
  );
}

/** The pink background, as a square starting at (x, y). The fade always runs across the middle 168 units. */
function pink(x, y, width, corner = 0) {
  return (
    `<defs><linearGradient id="pink" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="168" y2="168">` +
    `<stop offset="0" stop-color="${PINK_FROM}"/><stop offset="1" stop-color="${PINK_TO}"/>` +
    `</linearGradient></defs>` +
    `<rect x="${x}" y="${y}" width="${width}" height="${width}" rx="${corner}" fill="url(#pink)"/>`
  );
}

// Sparkles for a square icon (they sit in the pink left over at the edges)...
const sparklesForSquare =
  sparkle(10, 64, 0.7) + sparkle(160.5, 118, 0.65) + sparkle(62, 7, 0.5) + sparkle(114, 160.5, 0.5);
// ...and for a round one (they stay inside the circle Android may cut the icon to).
const sparklesForRound =
  sparkle(18, 74, 0.9) +
  sparkle(22, 102, 0.5) +
  sparkle(152, 90, 0.9) +
  sparkle(148, 62, 0.5) +
  sparkle(104, 12, 0.5) +
  sparkle(70, 157, 0.5);

// --------------------------------------------------------------- pictures

// What an iPhone or a browser shows: the 168 units, edge to edge.
const SQUARE = '0 0 168 168';
// Android's canvas is half as wide again, and the phone shows only its middle
// two thirds (our 168 units), cut to a circle or a rounded square. So on
// Android the photos are drawn smaller, to stay whole inside a circle.
const ANDROID = '-42 -42 252 252';

const PHOTOS_ON_SQUARE = 1.12;
const PHOTOS_IN_CIRCLE = 0.95; // any bigger and a circle would clip the photo's corners

const drawing = (pixels, view, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels}" height="${pixels}" viewBox="${view}">${body}</svg>`;

/** [file name, width in pixels, the drawing] */
const pictures = [
  // The icon: iPhone, and anywhere else that wants one square picture. No
  // rounded corners here, the phone cuts them itself.
  ['icon.png', 1024, drawing(1024, SQUARE, pink(0, 0, 168) + photos(PHOTOS_ON_SQUARE) + sparklesForSquare)],
  // The browser tab. Here nobody rounds the corners for us.
  ['favicon.png', 48, drawing(48, SQUARE, pink(0, 0, 168, 38) + photos(PHOTOS_ON_SQUARE) + sparklesForSquare)],
  // Android builds its icon from layers: a background, a foreground on top...
  ['android-icon-background.png', 512, drawing(512, ANDROID, pink(-42, -42, 252) + sparklesForRound)],
  ['android-icon-foreground.png', 512, drawing(512, ANDROID, photos(PHOTOS_IN_CIRCLE))],
  // ...and a one-colour version for themed icons.
  ['android-icon-monochrome.png', 432, drawing(432, ANDROID, photoInOneColour(PHOTOS_IN_CIRCLE))],
  // The picture in the middle of the screen while the app opens. The pink
  // behind it comes from app.json, so this one has no background of its own.
  ['splash-icon.png', 1024, drawing(1024, SQUARE, photos(PHOTOS_IN_CIRCLE) + sparklesForRound)],
];

// ------------------------------------------------- turning them into PNGs

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  const found = candidates.find((path) => path && existsSync(path));
  if (!found) throw new Error('Could not find Chrome or Edge. Set CHROME_PATH to the browser to use.');
  return found;
}

// The page the browser opens. It paints each drawing at its exact size and
// leaves the finished PNGs in the page as text, which is read back below.
const page = `<!doctype html><meta charset="utf-8"><pre id="out">WORKING</pre><script>
const pictures = ${JSON.stringify(pictures).replace(/</g, '\\u003c')};
(async () => {
  const lines = [];
  for (const [name, pixels, svg] of pictures) {
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = pixels;
    canvas.height = pixels;
    canvas.getContext('2d').drawImage(image, 0, 0, pixels, pixels);
    lines.push(name + '|' + canvas.toDataURL('image/png').split(',')[1]);
  }
  document.getElementById('out').textContent = '@DONE@' + lines.join('@') + '@END@';
})().catch((error) => {
  document.getElementById('out').textContent = 'FAILED ' + error;
});
</script>`;

const workFolder = mkdtempSync(join(tmpdir(), 'bababoi-icons-'));
try {
  const pageFile = join(workFolder, 'page.html');
  writeFileSync(pageFile, page);

  const html = execFileSync(
    findBrowser(),
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      `--user-data-dir=${join(workFolder, 'profile')}`,
      '--virtual-time-budget=20000',
      '--dump-dom',
      pathToFileURL(pageFile).href,
    ],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] },
  );

  // "@" separates the pictures: it never appears in a file name or in the PNG text.
  const result = /@DONE@([\s\S]*?)@END@/.exec(html);
  if (!result) {
    const said = /<pre id="out">([\s\S]{0,300})/.exec(html);
    throw new Error('The browser did not finish the pictures: ' + (said ? said[1] : 'no answer'));
  }

  const imagesFolder = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'images');
  for (const line of result[1].split('@')) {
    const [name, data] = line.split('|');
    writeFileSync(join(imagesFolder, name), Buffer.from(data.replace(/\s/g, ''), 'base64'));
    console.log('wrote assets/images/' + name);
  }
} finally {
  rmSync(workFolder, { recursive: true, force: true });
}

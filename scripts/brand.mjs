// Run with node scripts/brand.mjs to generate all sizes from the same Nox drawing.
import { writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const face = `
  <path fill="#14131d" d="M17 53Q14 31 16 15Q17 8 24 11Q34 15 46 27Q63 23 82 27Q94 15 104 11Q111 8 112 15Q114 31 111 53Q120 68 117 85C113 107 93 115 64 115S15 107 11 85Q8 68 17 53Z"/>
  <path fill="#f3a5ab" d="M24 42Q22 31 23 19Q33 24 39 31Q30 35 24 42 M104 42Q106 31 105 19Q95 24 89 31Q98 35 104 42"/>
  <path fill="#262532" d="M17 64C24 39 45 30 64 30S104 39 111 64Q99 45 76 48Q64 50 52 48Q29 45 17 64"/>
  ${[40, 88]
    .map(
      (x) => `<g transform="translate(${x} 68)">
    <ellipse rx="17.5" ry="19" fill="#ffda38"/>
    <ellipse rx="10" ry="14.5" cx="${x === 40 ? 2 : -2}" fill="#101019"/>
    <circle cx="-3" cy="-7" r="4" fill="white"/>
    <circle cx="4" cy="6" r="1.7" fill="#fff3c8"/>
  </g>`,
    )
    .join('')}
  <path fill="none" stroke="#f8d3c4" stroke-width="2.8" stroke-linecap="round" d="M64 88v3q-6 8-11 2m11-2q6 8 11 2"/>
  <path fill="#ffa8aa" d="M59 85q0-2 5-2t5 2q0 2-5 5-5-3-5-5"/>
  <g stroke="#50475f" stroke-linecap="round" stroke-width="3.3" fill="none">
    <path d="M24 85L5 82m21 10L8 96m96-11 19-3m-21 10 18 4"/>
  </g>`
const svg = (view, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" role="img" aria-label="Nox">${body}\n</svg>\n`
const tile = (radius) =>
  svg(
    '0 0 128 128',
    `
  <rect width="128" height="128" rx="${radius}" fill="#dfd5ff"/>${face}`,
  )
const reading = svg(
  '0 0 260 169',
  `
  <ellipse cx="137" cy="152" rx="113" ry="8" fill="#7b59bd" opacity=".16"/>
  <path d="M165 144C272 149 206 57 238 58" fill="none" stroke="#14131d" stroke-width="22" stroke-linecap="round"/>
  <path fill="#14131d" d="M62 145Q64 74 119 74T180 145Z"/>
  <g transform="translate(49 -6) rotate(-5 64 64)">${face}</g>
  <g fill="#ffbc46"><path d="M34 38Q35 53 49 56Q35 57 34 74Q31 57 18 56Q31 53 34 38M194 12Q195 24 205 25Q195 26 194 38Q192 26 183 25Q192 24 194 12"/><circle cx="24" cy="93" r="4"/></g>
  <g stroke="#50378f" stroke-width="4" stroke-linejoin="round">
    <path fill="#916cde" d="M118 118Q86 97 25 103L32 145Q76 140 118 155Q159 140 204 145L211 103Q149 97 118 118Z"/>
    <path fill="#fff3d8" d="M118 117Q88 95 35 97L41 136Q83 134 118 150Q153 134 195 136L201 97Q148 95 118 117Z"/>
    <path d="M118 117V150" fill="none"/>
  </g>
  <path d="M161 128l-3 27 9-6 7 6 3-30" fill="#f19352"/>
  ${[63, 171].map((x) => `<g transform="translate(${x} 102)"><ellipse rx="17" ry="13" fill="#191823"/><path d="M-5 7v6M5 7v6" stroke="#3b374a" stroke-linecap="round" stroke-width="2"/></g>`).join('')}`,
)
await writeFile('public/favicon.svg', tile(32))
await writeFile('public/nox-reading.svg', reading)
for (const size of [180, 192, 512]) {
  const apple = size === 180
  await sharp(Buffer.from(tile(apple ? 0 : 32)), { density: 360 })
    .resize(size, size)
    .png()
    .toFile(apple ? 'public/apple.png' : `public/noxi-${size}.png`)
}

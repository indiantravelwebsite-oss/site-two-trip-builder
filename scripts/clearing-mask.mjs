// Pre-renders the "paper clearing" alpha mask: a soft, irregular patch of paper used behind text and actions
// on the destination stage (CSS mask, so it works with or without WebGL). Deterministic (fixed seeds).
import sharp from 'sharp';
const make = async (w, h, seed, out) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <filter id="f" x="-20%" y="-20%" width="140%" height="140%">
      <feTurbulence type="fractalNoise" baseFrequency="0.018 0.03" numOctaves="3" seed="${seed}" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="${Math.round(h * 0.22)}" xChannelSelector="R" yChannelSelector="G"/>
      <feGaussianBlur stdDeviation="${Math.round(h * 0.06)}"/>
    </filter>
    <rect x="${w * 0.08}" y="${h * 0.14}" width="${w * 0.84}" height="${h * 0.72}" rx="${h * 0.3}" fill="#000" filter="url(#f)"/>
  </svg>`;
  await sharp(Buffer.from(svg)).webp({ quality: 90, alphaQuality: 90 }).toFile(out);
  console.log('wrote', out);
};
await make(600, 300, 7, 'public/ink/clearing.webp');
await make(900, 200, 11, 'public/ink/clearing-wide.webp');

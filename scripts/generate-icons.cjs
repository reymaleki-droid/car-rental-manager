#!/usr/bin/env node
/**
 * PWA Icon Generator
 * Reads client/public/favicon.png and generates all required PWA icon sizes
 * into src/public/icons/
 * 
 * Usage: node scripts/generate-icons.js
 */
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const INPUT = path.join(__dirname, '..', 'client', 'public', 'favicon.png');
const OUTPUT_DIR = path.join(__dirname, '..', 'src', 'public', 'icons');

const STANDARD_SIZES = [72, 96, 128, 144, 152, 192, 384, 512];
const MASKABLE_SIZES = [192, 512];
const MASKABLE_BG = '#2563eb'; // primary-600

async function generate() {
  // Ensure output directory exists
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const inputBuffer = fs.readFileSync(INPUT);
  const metadata = await sharp(inputBuffer).metadata();
  console.log(`Source icon: ${metadata.width}x${metadata.height} ${metadata.format}`);

  // Generate standard icons
  for (const size of STANDARD_SIZES) {
    const outputPath = path.join(OUTPUT_DIR, `icon-${size}x${size}.png`);
    await sharp(inputBuffer)
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(outputPath);
    console.log(`  ✓ icon-${size}x${size}.png`);
  }

  // Generate maskable icons (with 20% safe-zone padding on primary bg)
  for (const size of MASKABLE_SIZES) {
    const outputPath = path.join(OUTPUT_DIR, `icon-maskable-${size}x${size}.png`);
    const iconSize = Math.round(size * 0.6); // 60% of total = 20% padding on each side
    const padding = Math.round((size - iconSize) / 2);

    // Resize the icon to the inner area
    const resizedIcon = await sharp(inputBuffer)
      .resize(iconSize, iconSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();

    // Create a background canvas and composite the icon centered
    await sharp({
      create: {
        width: size,
        height: size,
        channels: 4,
        background: MASKABLE_BG
      }
    })
      .composite([{ input: resizedIcon, left: padding, top: padding }])
      .png()
      .toFile(outputPath);
    console.log(`  ✓ icon-maskable-${size}x${size}.png (maskable)`);
  }

  // Generate Apple touch icon (180x180 is the recommended size)
  const applePath = path.join(OUTPUT_DIR, 'apple-touch-icon.png');
  await sharp(inputBuffer)
    .resize(180, 180, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 1 } })
    .png()
    .toFile(applePath);
  console.log(`  ✓ apple-touch-icon.png (180x180)`);

  console.log(`\nDone. ${STANDARD_SIZES.length + MASKABLE_SIZES.length + 1} icons generated in ${OUTPUT_DIR}`);
}

generate().catch(err => {
  console.error('Icon generation failed:', err);
  process.exit(1);
});

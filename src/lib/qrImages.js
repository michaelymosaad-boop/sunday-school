import QRCode from 'qrcode';

const SIZE = 700;
const PAD = 60;
const TEXT_H = 170;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ما قدرناش نجهز صورة الكود'));
    img.src = src;
  });
}

// صورة QR واضحة، تحتها اسم المخدوم والكود المختصر
export async function renderQrBlob({ link, name, code }) {
  const dataUrl = await QRCode.toDataURL(link, { width: SIZE, margin: 1 });
  const img = await loadImage(dataUrl);

  const W = SIZE + PAD * 2;
  const H = SIZE + PAD + TEXT_H;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, PAD, PAD, SIZE, SIZE);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 48px Tahoma, Arial, sans-serif';
  ctx.fillText(name ?? '', W / 2, PAD + SIZE + 50, W - 40);
  ctx.font = 'bold 40px monospace';
  ctx.fillText(code ?? '', W / 2, PAD + SIZE + 120);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('فشل إنشاء الصورة'))), 'image/png')
  );
}

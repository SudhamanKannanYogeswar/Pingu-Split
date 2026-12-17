import QRCode from 'qrcode';
import { ShareCardTheme } from '../types/pingu';
import { formatINR } from './splitMath';

export interface ShareCardExportData {
  groupName: string;
  subtitle: string;
  theme: ShareCardTheme;
  isSettled: boolean;
  rows: { label: string; value: string }[];
  collectorLabel: string;
  collectorBadge: string;
  upiId: string;
  upiUri: string;
}

export async function generateQrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    width: 240,
    margin: 1,
    color: {
      dark: '#111413',
      light: '#FFFFFF',
    },
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function renderShareCardPngBlob(
  data: ShareCardExportData
): Promise<Blob | null> {
  const width = 760;
  const rowCount = Math.max(1, data.rows.length);
  const height = 560 + rowCount * 54;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Theme colors
  const themePalette: Record<
    ShareCardTheme,
    { bg: string; kicker: string; title: string; badgeBg: string; badgeText: string; footer: string }
  > = {
    dark: {
      bg: '#111413',
      kicker: '#A3E635',
      title: '#FFFFFF',
      badgeBg: '#A3E635',
      badgeText: '#111413',
      footer: '#DDE6CB',
    },
    beach: {
      bg: '#0C4A6E',
      kicker: '#BAE6FD',
      title: '#FFFFFF',
      badgeBg: '#E0F2FE',
      badgeText: '#0C4A6E',
      footer: '#E0F2FE',
    },
    nudge: {
      bg: '#181D12',
      kicker: '#FDE047',
      title: '#FFFFFF',
      badgeBg: '#FFF7ED',
      badgeText: '#C2410C',
      footer: '#EEF3E0',
    },
  };

  const palette = themePalette[data.theme];

  // Outer card background
  drawRoundedRect(ctx, 0, 0, width, height, 40);
  ctx.fillStyle = palette.bg;
  ctx.fill();

  // Header
  ctx.fillStyle = palette.kicker;
  ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(data.groupName.toUpperCase(), 44, 66);

  ctx.fillStyle = palette.title;
  ctx.font = '800 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(data.subtitle.slice(0, 28), 44, 112);

  // Mascot state badge on top-right
  drawRoundedRect(ctx, width - 220, 44, 176, 50, 25);
  ctx.fillStyle = palette.badgeBg;
  ctx.fill();
  ctx.fillStyle = palette.badgeText;
  ctx.font = '700 19px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(data.isSettled ? 'Pingu: Settled!' : 'Pingu Nudge', width - 194, 76);

  // Inner white breakdown card
  const innerY = 148;
  const innerH = height - 226;
  drawRoundedRect(ctx, 40, innerY, width - 80, innerH, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  let cursorY = innerY + 52;
  data.rows.forEach((row) => {
    ctx.fillStyle = '#5B6052';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(row.label.slice(0, 32), 72, cursorY);

    ctx.fillStyle = '#111413';
    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    const textWidth = ctx.measureText(row.value).width;
    ctx.fillText(row.value, width - 72 - textWidth, cursorY);

    ctx.strokeStyle = '#DDE6CB';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(72, cursorY + 18);
    ctx.lineTo(width - 72, cursorY + 18);
    ctx.stroke();

    cursorY += 54;
  });

  // Collector row
  ctx.fillStyle = '#5B6052';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(data.collectorLabel, 72, cursorY + 6);

  const badgeW = 240;
  drawRoundedRect(ctx, width - 72 - badgeW, cursorY - 24, badgeW, 42, 21);
  ctx.fillStyle = '#A3E635';
  ctx.fill();
  ctx.fillStyle = '#111413';
  ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(data.collectorBadge, width - 72 - badgeW + 20, cursorY + 4);

  // UPI QR block
  const qrBlockY = innerY + innerH - 170;
  ctx.strokeStyle = '#DDE6CB';
  ctx.beginPath();
  ctx.moveTo(72, qrBlockY);
  ctx.lineTo(width - 72, qrBlockY);
  ctx.stroke();

  ctx.fillStyle = '#111413';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Scan & Pay via UPI', 72, qrBlockY + 48);

  ctx.fillStyle = '#5B6052';
  ctx.font = '600 20px "Source Code Pro", monospace';
  ctx.fillText(data.upiId || 'Set UPI ID in Pingu', 72, qrBlockY + 84);

  ctx.fillStyle = '#416900';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('GPay  •  PhonePe  •  Paytm', 72, qrBlockY + 122);

  // Draw QR code image safely (skip if no UPI URI set yet)
  if (data.upiUri) {
    const qrUrl = await generateQrDataUrl(data.upiUri);
    const qrImg = new Image();
    await new Promise<void>((resolve) => {
      qrImg.onload = () => resolve();
      qrImg.onerror = () => resolve();
      qrImg.src = qrUrl;
    });
    ctx.drawImage(qrImg, width - 208, qrBlockY + 18, 132, 132);
  }

  // Branding footer
  ctx.fillStyle = palette.footer;
  ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Split free with zero login on Pingu', 44, height - 30);

  ctx.fillStyle = palette.kicker;
  ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('pingusplit.untoldopinion.com', width - 320, height - 30);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export function buildTripCsvReport(params: {
  groupName: string;
  bills: { title: string; date: string; paidByName: string; total: number }[];
  transfers: { from: string; to: string; amount: number; paid: boolean }[];
}): string {
  const lines = [
    `Trip Report,${params.groupName}`,
    '',
    'Expenses',
    'Title,Date,Paid By,Amount (INR)',
    ...params.bills.map(
      (b) => `"${b.title.replace(/"/g, '""')}","${b.date}","${b.paidByName}",${b.total}`
    ),
    '',
    'Minimized Settlements',
    'From,To,Amount (INR),Status',
    ...params.transfers.map(
      (t) => `"${t.from}","${t.to}",${t.amount},${t.paid ? 'Paid' : 'Pending'}`
    ),
  ];
  return lines.join('\n');
}

export { formatINR };

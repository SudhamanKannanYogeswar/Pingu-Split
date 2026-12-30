import QRCode from 'qrcode';
import { PINGU_IMAGES } from '../data/seedData';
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
    width: 280,
    margin: 2,
    errorCorrectionLevel: 'M',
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

  // Mascot artwork on top-right (with CORS-safe badge fallback)
  let drewMascotImg = false;
  try {
    const mascotUrl = data.isSettled
      ? data.theme === 'dark'
        ? PINGU_IMAGES.squadMvp
        : PINGU_IMAGES.cheer
      : data.theme === 'nudge'
      ? PINGU_IMAGES.puppyEyes
      : PINGU_IMAGES.nudge;
    const mascotImg = new Image();
    mascotImg.crossOrigin = 'anonymous';
    const loaded = await new Promise<boolean>((resolve) => {
      const t = window.setTimeout(() => resolve(false), 1800);
      mascotImg.onload = () => {
        window.clearTimeout(t);
        resolve(true);
      };
      mascotImg.onerror = () => {
        window.clearTimeout(t);
        resolve(false);
      };
      mascotImg.src = mascotUrl;
    });
    if (loaded) {
      // Verify canvas stays untainted before drawing onto main canvas
      const probe = document.createElement('canvas');
      probe.width = 4;
      probe.height = 4;
      const pctx = probe.getContext('2d');
      if (pctx) {
        pctx.drawImage(mascotImg, 0, 0, 4, 4);
        probe.toDataURL('image/png');
      }
      ctx.save();
      drawRoundedRect(ctx, width - 124, 34, 84, 84, 20);
      ctx.clip();
      ctx.drawImage(mascotImg, width - 124, 34, 84, 84);
      ctx.restore();
      drewMascotImg = true;
    }
  } catch {
    drewMascotImg = false;
  }

  if (!drewMascotImg) {
    drawRoundedRect(ctx, width - 220, 44, 176, 50, 25);
    ctx.fillStyle = palette.badgeBg;
    ctx.fill();
    ctx.fillStyle = palette.badgeText;
    ctx.font = '700 19px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(data.isSettled ? 'Pingu: Settled!' : 'Pingu Nudge', width - 194, 76);
  }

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

function csvCell(value: string | number): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '0';
  }
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildTripCsvReport(params: {
  groupName: string;
  bills: { title: string; date: string; paidByName: string; total: number }[];
  transfers: { from: string; to: string; amount: number; paid: boolean }[];
}): string {
  const lines = [
    `Trip Report,${csvCell(params.groupName)}`,
    '',
    'Expenses',
    'Title,Date,Paid By,Amount (INR)',
    ...params.bills.map(
      (b) =>
        `${csvCell(b.title)},${csvCell(b.date)},${csvCell(b.paidByName)},${csvCell(b.total)}`
    ),
    '',
    'Minimized Settlements',
    'From,To,Amount (INR),Status',
    ...params.transfers.map(
      (t) =>
        `${csvCell(t.from)},${csvCell(t.to)},${csvCell(t.amount)},${t.paid ? 'Paid' : 'Pending'}`
    ),
  ];
  return lines.join('\n');
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode image'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image blob'));
    reader.readAsDataURL(blob);
  });
}

export interface UniversalImageSaveResult {
  method: 'filesystem' | 'native-share' | 'web-download' | 'preview-fallback';
  dataUrl: string;
}

interface CapacitorSaveWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      Filesystem?: {
        writeFile?: (opts: {
          path: string;
          data: string;
          directory?: string;
          recursive?: boolean;
        }) => Promise<{ uri: string }>;
      };
      Share?: {
        share?: (opts: {
          title?: string;
          text?: string;
          url?: string;
          files?: string[];
          dialogTitle?: string;
        }) => Promise<unknown>;
      };
    };
  };
}

export async function saveImageBlobUniversal(params: {
  blob: Blob;
  filename: string;
  title: string;
}): Promise<UniversalImageSaveResult> {
  const dataUrl = await blobToDataUrl(params.blob);
  const cap =
    typeof window !== 'undefined' ? (window as CapacitorSaveWindow).Capacitor : undefined;
  const isNative = Boolean(cap?.isNativePlatform?.());

  if (isNative) {
    const fs = cap?.Plugins?.Filesystem;
    const sharePlugin = cap?.Plugins?.Share;
    const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

    if (fs?.writeFile && sharePlugin?.share) {
      try {
        const written = await fs.writeFile({
          path: params.filename,
          data: base64Data,
          directory: 'CACHE',
          recursive: true,
        });
        await sharePlugin.share({
          title: params.title,
          url: written.uri,
          dialogTitle: 'Save or share card PNG',
        });
        return { method: 'filesystem', dataUrl };
      } catch {
        // Fall through to Web Share / preview fallback
      }
    }

    try {
      const pngFile = new File([params.blob], params.filename, { type: 'image/png' });
      if (navigator.share && navigator.canShare?.({ files: [pngFile] })) {
        await navigator.share({
          title: params.title,
          files: [pngFile],
        });
        return { method: 'native-share', dataUrl };
      }
    } catch {
      // Fall through to preview modal
    }

    return { method: 'preview-fallback', dataUrl };
  }

  // Standard web browser download (keep ObjectURL alive long enough for mobile browsers)
  const objectUrl = URL.createObjectURL(params.blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = params.filename;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);

  return { method: 'web-download', dataUrl };
}

export interface UniversalCsvSaveResult {
  method: 'filesystem' | 'native-share' | 'web-download' | 'clipboard' | 'failed';
  filename: string;
}

export function buildReadableReportText(params: {
  groupName: string;
  bills: { title: string; date: string; paidByName: string; total: number }[];
  transfers: { from: string; to: string; amount: number; paid: boolean }[];
}): string {
  const totalSpent = params.bills.reduce((sum, b) => sum + (Number.isFinite(b.total) ? b.total : 0), 0);
  const lines: string[] = [
    `*${params.groupName} — Pingu Report*`,
    `Total Spent: ${formatINR(totalSpent, true)} (${params.bills.length} bill${params.bills.length === 1 ? '' : 's'})`,
  ];
  if (params.bills.length > 0) {
    lines.push('', '*Bills:*');
    params.bills.slice(0, 30).forEach((b) => {
      lines.push(`• ${b.title} (${b.date}) — ${formatINR(b.total, true)} paid by ${b.paidByName}`);
    });
    if (params.bills.length > 30) {
      lines.push(`• ...and ${params.bills.length - 30} more`);
    }
  }
  if (params.transfers.length > 0) {
    lines.push('', '*Settlements:*');
    params.transfers.slice(0, 30).forEach((t) => {
      lines.push(`• ${t.from} → ${t.to}: ${formatINR(t.amount, true)} (${t.paid ? 'Paid' : 'Pending'})`);
    });
  }
  lines.push('', 'Tracked free on Pingu: https://pingusplit.untoldopinion.com');
  return lines.join('\n');
}

export async function copyTextUniversal(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function saveCsvUniversal(params: {
  csv: string;
  filename: string;
  title: string;
}): Promise<UniversalCsvSaveResult> {
  const bomCsv = `\uFEFF${params.csv}`;
  const blob = new Blob([bomCsv], { type: 'text/csv;charset=utf-8;' });
  const cap =
    typeof window !== 'undefined' ? (window as CapacitorSaveWindow).Capacitor : undefined;
  const isNative = Boolean(cap?.isNativePlatform?.());

  if (isNative) {
    const fs = cap?.Plugins?.Filesystem;
    const sharePlugin = cap?.Plugins?.Share;

    if (fs?.writeFile && sharePlugin?.share) {
      try {
        const dataUrl = await blobToDataUrl(blob);
        const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        const written = await fs.writeFile({
          path: params.filename,
          data: base64Data,
          directory: 'CACHE',
          recursive: true,
        });
        await sharePlugin.share({
          title: params.title,
          url: written.uri,
          dialogTitle: 'Export CSV report',
        });
        return { method: 'filesystem', filename: params.filename };
      } catch {
        // Fall through to Web Share / clipboard fallback
      }
    }

    try {
      const csvFile = new File([bomCsv], params.filename, { type: 'text/csv' });
      if (navigator.share && navigator.canShare?.({ files: [csvFile] })) {
        await navigator.share({
          title: params.title,
          files: [csvFile],
        });
        return { method: 'native-share', filename: params.filename };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { method: 'native-share', filename: params.filename };
      }
    }

    const copied = await copyTextUniversal(params.csv);
    return { method: copied ? 'clipboard' : 'failed', filename: params.filename };
  }

  // Standard web browser download (append to DOM & keep ObjectURL alive for mobile browsers)
  try {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = params.filename;
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
    return { method: 'web-download', filename: params.filename };
  } catch {
    const copied = await copyTextUniversal(params.csv);
    return { method: copied ? 'clipboard' : 'failed', filename: params.filename };
  }
}

export { formatINR };

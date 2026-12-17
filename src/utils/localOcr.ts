import { round2 } from './splitMath';

export interface ParsedReceiptResult {
  merchant?: string;
  items: { name: string; price: number }[];
  taxAndFee: number;
  confidence: number;
  rawText: string;
}

const SKIP_TOTAL_REGEX =
  /\b(sub\s*total|subtotal|grand\s*total|total\s*payable|net\s*amount|amount\s*due|round\s*off|rounding|paid|cash|upi|card|change|balance|bill\s*no|invoice|order\s*id|date|time|table)\b/i;

const TAX_REGEX =
  /\b(gst|cgst|sgst|igst|vat|tax|service\s*charge|delivery|packaging|packing|platform\s*fee|handling)\b/i;

/**
 * Parses receipt text lines locally (from camera OCR or pasted bill text).
 * Handles Indian currency symbols (₹ / Rs / INR) and trailing decimal prices.
 */
export function parseReceiptTextSmart(rawText: string): ParsedReceiptResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const items: { name: string; price: number }[] = [];
  let taxAndFee = 0;
  let merchant: string | undefined;

  for (const line of lines.slice(0, 4)) {
    if (
      line.length >= 3 &&
      line.length <= 42 &&
      !/\d{3,}/.test(line) &&
      !TAX_REGEX.test(line) &&
      !SKIP_TOTAL_REGEX.test(line) &&
      /[a-zA-Z]{3}/.test(line)
    ) {
      merchant = line.replace(/[^a-zA-Z0-9\s&'.-]/g, '').trim();
      if (merchant.length >= 3) break;
    }
  }

  for (const line of lines) {
    // Match trailing price like "Paneer Tikka Pizza   ₹680.00" or "Cold Coffee 2x 380"
    const match = line.match(
      /^(.{2,48}?)\s+(?:(?:₹|rs\.?|inr)\s*)?(\d{1,6}(?:[.,]\d{1,2})?)\s*$/i
    );
    if (!match) continue;

    const rawName = match[1]
      .replace(/(?:₹|rs\.?|inr)$/i, '')
      .replace(/[-:•]+$/, '')
      .trim();
    const numeric = parseFloat(match[2].replace(',', '.'));

    if (!rawName || !Number.isFinite(numeric) || numeric <= 0 || numeric > 200000) {
      continue;
    }

    if (TAX_REGEX.test(rawName)) {
      taxAndFee = round2(taxAndFee + numeric);
      continue;
    }

    if (SKIP_TOTAL_REGEX.test(rawName)) {
      continue;
    }

    // Ignore pure numeric serials or phone numbers
    if (!/[a-zA-Z]{2}/.test(rawName)) continue;

    items.push({ name: rawName, price: round2(numeric) });
  }

  return {
    merchant,
    items,
    taxAndFee,
    confidence: items.length > 0 ? 94 : 0,
    rawText,
  };
}

/**
 * Runs 100% on-device OCR via lazy-loaded Tesseract.js worker so the receipt image
 * never leaves the user's device and adds 0 KB to initial bundle load.
 */
export async function scanReceiptImageLocally(
  imageFile: File
): Promise<ParsedReceiptResult> {
  const timeoutMs = 14000;
  let worker: {
    recognize: (img: File) => Promise<{ data: { text: string; confidence?: number } }>;
    terminate: () => Promise<unknown>;
  } | null = null;

  try {
    const tesseractModule = await import('tesseract.js');
    const createWorker = tesseractModule.createWorker;

    const ocrPromise = (async () => {
      worker = await createWorker('eng');
      const result = await worker.recognize(imageFile);
      const rawText = result?.data?.text || '';
      const parsed = parseReceiptTextSmart(rawText);
      const rawConf =
        typeof result?.data?.confidence === 'number'
          ? Math.max(70, Math.min(99, Math.round(result.data.confidence)))
          : parsed.confidence;
      return {
        ...parsed,
        confidence: parsed.items.length > 0 ? rawConf : 0,
      };
    })();

    const timeoutPromise = new Promise<ParsedReceiptResult>((_, reject) => {
      window.setTimeout(() => reject(new Error('OCR timeout')), timeoutMs);
    });

    return await Promise.race([ocrPromise, timeoutPromise]);
  } catch {
    return {
      items: [],
      taxAndFee: 0,
      confidence: 0,
      rawText: '',
    };
  } finally {
    if (worker) {
      try {
        await (worker as { terminate: () => Promise<unknown> }).terminate();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

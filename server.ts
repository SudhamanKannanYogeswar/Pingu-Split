import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.post('/api/scan-receipt', async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body as {
        imageBase64?: string;
        mimeType?: string;
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Receipt image data is required.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Receipt OCR requires GEMINI_API_KEY to be configured in Settings > Secrets, or you can use a sample receipt or Manual Entry.',
        });
        return;
      }

      const cleanBase64 = imageBase64.includes(',')
        ? imageBase64.split(',')[1]
        : imageBase64;
      const safeMime = mimeType && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: [
          {
            type: 'image',
            mime_type: safeMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: 'Extract the merchant name, bill date, itemized food/product line items (name and total price for each line), and combined tax + delivery/service fees from this receipt. Prices should be numeric in INR (or the receipt currency).',
          },
        ],
        system_instruction:
          'You are a precise receipt OCR extractor. Return strictly valid JSON matching the schema. Do not invent items not visible on the receipt.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              merchant: { type: 'string', description: 'Restaurant or store name' },
              date: { type: 'string', description: 'Receipt date, e.g., 16 Dec 2026' },
              taxAndFees: {
                type: 'number',
                description: 'Combined GST, taxes, delivery, and packaging charges',
              },
              confidence: {
                type: 'number',
                description: 'OCR confidence percentage from 0 to 100',
              },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    price: { type: 'number' },
                  },
                  required: ['name', 'price'],
                },
              },
            },
            required: ['merchant', 'date', 'taxAndFees', 'confidence', 'items'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Could not read receipt details from image.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      console.error('Receipt scan error:', err);
      const message =
        err instanceof Error ? err.message : 'Failed to analyze receipt image.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PinguSplit server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

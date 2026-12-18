import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { detectImageType, MAX_PROOF_BYTES } from '@/lib/proofStorage';

const PROOFS_DIR = path.resolve(process.cwd(), '.data', 'proofs');

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const fileEntry = formData.get('file');

    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { error: 'Please select an image file to upload.' },
        { status: 400 },
      );
    }

    if (fileEntry.size <= 0) {
      return NextResponse.json(
        { error: 'The selected image file is empty.' },
        { status: 400 },
      );
    }

    if (fileEntry.size > MAX_PROOF_BYTES) {
      return NextResponse.json(
        { error: 'Image size must be 5 MB or smaller.' },
        { status: 413 },
      );
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const detected = detectImageType(bytes);

    if (!detected) {
      return NextResponse.json(
        { error: 'Unsupported file format. Upload a PNG, JPG, WEBP, or GIF image.' },
        { status: 400 },
      );
    }

    await fs.mkdir(PROOFS_DIR, { recursive: true });
    const safeName = `${crypto.randomUUID()}.${detected.ext}`;
    const targetPath = path.resolve(PROOFS_DIR, safeName);

    if (!targetPath.startsWith(PROOFS_DIR + path.sep)) {
      return NextResponse.json({ error: 'Invalid storage path.' }, { status: 400 });
    }

    await fs.writeFile(targetPath, bytes);

    return NextResponse.json(
      {
        url: `/api/proofs/${safeName}`,
        fileName: fileEntry.name.slice(0, 120) || safeName,
        mime: detected.mime,
        sizeBytes: bytes.byteLength,
      },
      { status: 201 },
    );
  } catch {
    return NextResponse.json(
      { error: 'Failed to process image upload.' },
      { status: 500 },
    );
  }
}

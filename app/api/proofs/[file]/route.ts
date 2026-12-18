import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { isValidProofFilename, mimeForProofExtension } from '@/lib/proofStorage';

const PROOFS_DIR = path.resolve(process.cwd(), '.data', 'proofs');

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ file: string }> },
) {
  const { file } = await context.params;
  if (!file || !isValidProofFilename(file)) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }

  const resolvedPath = path.resolve(PROOFS_DIR, file);
  if (!resolvedPath.startsWith(PROOFS_DIR + path.sep)) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }

  try {
    const data = await fs.readFile(resolvedPath);
    const ext = path.extname(file).slice(1);
    return new NextResponse(data, {
      status: 200,
      headers: {
        'Content-Type': mimeForProofExtension(ext),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }
}

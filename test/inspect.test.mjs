import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { checkSpec, inspectFile } from '../src/inspect.mjs';

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

async function makeSyntheticPdf(pageCount) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    doc.addPage([200, 200]);
  }
  return Buffer.from(await doc.save());
}

describe('inspectFile', () => {
  let workDir;

  before(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'class-tao-inspect-'));
  });

  after(async () => {
    if (workDir) {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  it('parses a valid multi-page PDF with uppercase extension', async () => {
    const pdfBytes = await makeSyntheticPdf(3);
    const filePath = join(workDir, 'Portfolio_2027.PDF');
    await writeFile(filePath, pdfBytes);

    const res = await inspectFile(filePath);
    assert.deepEqual(res, {
      bytes: pdfBytes.length,
      sha256: sha256Hex(pdfBytes),
      ext: 'pdf',
      pages: 3,
    });
  });

  it('returns pages=null for non-PDF files and files without extension', async () => {
    const imgBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const jpgPath = join(workDir, 'sample.JPG');
    await writeFile(jpgPath, imgBytes);

    const jpgRes = await inspectFile(jpgPath);
    assert.deepEqual(jpgRes, {
      bytes: imgBytes.length,
      sha256: sha256Hex(imgBytes),
      ext: 'jpg',
      pages: null,
    });

    const rawBytes = Buffer.from('plain text without ext', 'utf8');
    const noExtPath = join(workDir, 'README');
    await writeFile(noExtPath, rawBytes);

    const noExtRes = await inspectFile(noExtPath);
    assert.deepEqual(noExtRes, {
      bytes: rawBytes.length,
      sha256: sha256Hex(rawBytes),
      ext: '',
      pages: null,
    });
  });

  it('returns pages=null for corrupted or empty PDFs without guessing', async () => {
    const fakePdf = Buffer.from('%PDF-1.7\n/Type /Page /Type /Page corrupted bytes', 'utf8');
    const brokenPath = join(workDir, 'broken.pdf');
    await writeFile(brokenPath, fakePdf);

    const brokenRes = await inspectFile(brokenPath);
    assert.deepEqual(brokenRes, {
      bytes: fakePdf.length,
      sha256: sha256Hex(fakePdf),
      ext: 'pdf',
      pages: null,
    });

    const emptyPath = join(workDir, 'empty.pdf');
    await writeFile(emptyPath, Buffer.alloc(0));

    const emptyRes = await inspectFile(emptyPath);
    assert.deepEqual(emptyRes, {
      bytes: 0,
      sha256: sha256Hex(Buffer.alloc(0)),
      ext: 'pdf',
      pages: null,
    });
  });

  it('respects maxPdfParseBytes boundary for large PDFs', async () => {
    const pdfBytes = await makeSyntheticPdf(2);
    const pdfPath = join(workDir, 'boundary.pdf');
    await writeFile(pdfPath, pdfBytes);

    const exact = await inspectFile(pdfPath, { maxPdfParseBytes: pdfBytes.length });
    assert.equal(exact.pages, 2);
    assert.equal(exact.bytes, pdfBytes.length);

    const overLimit = await inspectFile(pdfPath, { maxPdfParseBytes: pdfBytes.length - 1 });
    assert.equal(overLimit.pages, null);
    assert.equal(overLimit.bytes, pdfBytes.length);
    assert.equal(overLimit.sha256, sha256Hex(pdfBytes));
  });

  it('rejects directories, symlinks, and missing files without leaking paths', async () => {
    const subDir = join(workDir, 'secret-folder-name');
    await mkdir(subDir);

    await assert.rejects(
      () => inspectFile(subDir),
      (err) => {
        assert.ok(err instanceof Error);
        assert.doesNotMatch(err.message, /secret-folder-name/);
        assert.ok(!err.message.includes(workDir));
        return true;
      },
    );

    const targetPath = join(workDir, 'real-target-file.txt');
    await writeFile(targetPath, 'hello', 'utf8');
    const linkPath = join(workDir, 'secret-symlink-name.txt');
    await symlink(targetPath, linkPath);

    await assert.rejects(
      () => inspectFile(linkPath),
      (err) => {
        assert.ok(err instanceof Error);
        assert.doesNotMatch(err.message, /secret-symlink-name|real-target-file/);
        assert.ok(!err.message.includes(workDir));
        return true;
      },
    );

    const missingPath = join(workDir, 'nonexistent-secret-123.pdf');
    await assert.rejects(
      () => inspectFile(missingPath),
      (err) => {
        assert.ok(err instanceof Error);
        assert.doesNotMatch(err.message, /nonexistent-secret-123/);
        assert.ok(!err.message.includes(workDir));
        return true;
      },
    );

    await assert.rejects(() => inspectFile(''), /无效/);
  });
});

describe('checkSpec', () => {
  it('passes at exact boundaries without errors or warnings', () => {
    const info = Object.freeze({
      bytes: 10 * 1024 * 1024,
      sha256: 'a'.repeat(64),
      ext: 'pdf',
      pages: 25,
    });
    const limits = Object.freeze({
      maxBytes: 10 * 1024 * 1024,
      maxPages: 25,
      extensions: ['.PDF', 'jpg'],
    });

    const res = checkSpec(info, limits);
    assert.deepEqual(res, { errors: [], warnings: [] });
  });

  it('reports Chinese errors when exceeding limits or wrong extension', () => {
    const res = checkSpec(
      { bytes: 11 * 1024 * 1024, sha256: 'b'.repeat(64), ext: 'png', pages: 31 },
      { maxBytes: 10 * 1024 * 1024, maxPages: 30, extensions: ['pdf'] },
    );

    assert.equal(res.errors.length, 3);
    assert.equal(res.warnings.length, 0);
    assert.ok(res.errors.some((e) => e.includes('格式')));
    assert.ok(res.errors.some((e) => e.includes('体积超限')));
    assert.ok(res.errors.some((e) => e.includes('页数超限')));
  });

  it('emits Chinese warnings when pages is null or file is empty', () => {
    const unparsed = checkSpec(
      { bytes: 1024, sha256: 'c'.repeat(64), ext: 'pdf', pages: null },
      { maxPages: 20, maxBytes: 5 * 1024 * 1024, extensions: ['pdf'] },
    );
    assert.deepEqual(unparsed.errors, []);
    assert.equal(unparsed.warnings.length, 1);
    assert.ok(unparsed.warnings[0].includes('无法准确解析页数'));

    const empty = checkSpec(
      { bytes: 0, sha256: 'd'.repeat(64), ext: 'pdf', pages: null },
      { maxPages: 20 },
    );
    assert.deepEqual(empty.errors, []);
    assert.equal(empty.warnings.length, 2);
    assert.ok(empty.warnings.some((w) => w.includes('0 字节')));
  });

  it('handles optional or omitted limits cleanly', () => {
    const res = checkSpec({ bytes: 512, sha256: 'e'.repeat(64), ext: 'pdf', pages: 5 });
    assert.deepEqual(res, { errors: [], warnings: [] });
  });
});

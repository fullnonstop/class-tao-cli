import { createHash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { extname } from 'node:path';
import { PDFDocument } from 'pdf-lib';

export const DEFAULT_MAX_PDF_PARSE_BYTES = 100 * 1024 * 1024;
const READ_CHUNK_BYTES = 64 * 1024;

function mapFsError(err, fallback) {
  const code = err && typeof err === 'object' ? err.code : undefined;
  switch (code) {
    case 'ENOENT':
      return new Error('目标文件不存在');
    case 'EACCES':
    case 'EPERM':
      return new Error('无权限读取目标文件');
    case 'EISDIR':
      return new Error('不支持目录，请提供普通文件');
    case 'ELOOP':
      return new Error('不支持符号链接，请提供普通文件');
    case 'ENOTDIR':
      return new Error('目标路径无效');
    default:
      return new Error(fallback);
  }
}

function normalizeExt(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().replace(/^\./, '');
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) {
    const mb = (bytes / (1024 * 1024)).toFixed(2).replace(/\.?0+$/, '');
    return `${mb} MB`;
  }
  if (bytes >= 1024) {
    const kb = (bytes / 1024).toFixed(1).replace(/\.0$/, '');
    return `${kb} KB`;
  }
  return `${bytes} B`;
}

/**
 * Inspect a local regular file without exposing paths in error messages.
 * @param {string} filePath
 * @param {{ maxPdfParseBytes?: number }} [options]
 * @returns {Promise<{ bytes: number, sha256: string, ext: string, pages: number | null }>}
 */
export async function inspectFile(filePath, options = {}) {
  if (typeof filePath !== 'string' || filePath.trim().length === 0) {
    throw new Error('文件路径无效');
  }

  const maxPdfParseBytes =
    typeof options?.maxPdfParseBytes === 'number' &&
    Number.isFinite(options.maxPdfParseBytes) &&
    options.maxPdfParseBytes >= 0
      ? options.maxPdfParseBytes
      : DEFAULT_MAX_PDF_PARSE_BYTES;

  let st;
  try {
    st = await lstat(filePath);
  } catch (err) {
    throw mapFsError(err, '无法获取目标文件信息');
  }

  if (st.isSymbolicLink()) {
    throw new Error('不支持符号链接，请提供普通文件');
  }
  if (st.isDirectory()) {
    throw new Error('不支持目录，请提供普通文件');
  }
  if (!st.isFile()) {
    throw new Error('目标不是普通文件');
  }

  const openFlags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0);
  let fh;
  try {
    fh = await open(filePath, openFlags);
  } catch (err) {
    throw mapFsError(err, '无法打开目标文件');
  }

  try {
    let fhStat;
    try {
      fhStat = await fh.stat();
    } catch (err) {
      throw mapFsError(err, '无法获取目标文件信息');
    }

    if (!fhStat.isFile()) {
      throw new Error('目标不是普通文件');
    }

    const bytes = fhStat.size;
    const ext = normalizeExt(extname(filePath));
    const shouldParsePdf = ext === 'pdf' && bytes > 0 && bytes <= maxPdfParseBytes;

    const hash = createHash('sha256');
    const chunks = shouldParsePdf ? [] : null;
    const buf = Buffer.allocUnsafe(READ_CHUNK_BYTES);

    let totalRead = 0;
    try {
      while (true) {
        const { bytesRead } = await fh.read(buf, 0, buf.length, null);
        if (bytesRead === 0) break;
        const slice = buf.subarray(0, bytesRead);
        hash.update(slice);
        totalRead += bytesRead;
        if (chunks !== null) {
          if (totalRead <= maxPdfParseBytes) {
            chunks.push(Buffer.from(slice));
          } else {
            // File grew past parse limit while reading; stop buffering.
            chunks.length = 0;
          }
        }
      }
    } catch (err) {
      throw mapFsError(err, '读取目标文件内容失败');
    }

    const sha256 = hash.digest('hex');
    let pages = null;

    if (shouldParsePdf && totalRead > 0 && totalRead <= maxPdfParseBytes && chunks && chunks.length > 0) {
      try {
        const pdfDoc = await PDFDocument.load(Buffer.concat(chunks), {
          ignoreEncryption: false,
        });
        const count = pdfDoc.getPageCount();
        pages = Number.isInteger(count) && count >= 0 ? count : null;
      } catch {
        pages = null;
      }
    }

    return {
      bytes: totalRead,
      sha256,
      ext,
      pages,
    };
  } finally {
    await fh.close().catch(() => {});
  }
}

/**
 * Pure specification checker for inspected file metadata.
 * @param {{ bytes?: number, sha256?: string, ext?: string, pages?: number | null }} info
 * @param {{ maxPages?: number, maxBytes?: number, extensions?: string[] }} [limits]
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function checkSpec(info, limits = {}) {
  const errors = [];
  const warnings = [];

  if (!info || typeof info !== 'object') {
    errors.push('缺少文件检查信息');
    return { errors, warnings };
  }

  const spec = limits && typeof limits === 'object' ? limits : {};

  if (Array.isArray(spec.extensions) && spec.extensions.length > 0) {
    const allowed = spec.extensions.map(normalizeExt).filter(Boolean);
    if (allowed.length > 0) {
      const actualExt = normalizeExt(info.ext);
      if (!actualExt || !allowed.includes(actualExt)) {
        errors.push(
          `文件格式不符合要求：当前为 ${actualExt || '无扩展名'}，仅允许 ${allowed.join('、')}`,
        );
      }
    }
  }

  if (typeof spec.maxBytes === 'number' && Number.isFinite(spec.maxBytes) && spec.maxBytes >= 0) {
    if (typeof info.bytes !== 'number' || !Number.isFinite(info.bytes) || info.bytes < 0) {
      warnings.push('无法获取文件大小，请人工核对体积上限');
    } else if (info.bytes > spec.maxBytes) {
      errors.push(
        `文件体积超限：当前 ${formatBytes(info.bytes)}，上限 ${formatBytes(spec.maxBytes)}`,
      );
    }
  }

  if (info.bytes === 0) {
    warnings.push('文件为空（0 字节），请确认导出是否完整');
  }

  if (typeof spec.maxPages === 'number' && Number.isFinite(spec.maxPages) && spec.maxPages >= 0) {
    if (info.pages === null || info.pages === undefined) {
      warnings.push(`无法准确解析页数，请人工核对是否不超过 ${spec.maxPages} 页`);
    } else if (typeof info.pages !== 'number' || !Number.isInteger(info.pages) || info.pages < 0) {
      warnings.push(`页数信息异常，请人工核对是否不超过 ${spec.maxPages} 页`);
    } else if (info.pages > spec.maxPages) {
      errors.push(`页数超限：当前 ${info.pages} 页，上限 ${spec.maxPages} 页`);
    }
  }

  return { errors, warnings };
}

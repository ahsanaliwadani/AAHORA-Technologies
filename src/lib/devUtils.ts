import * as yaml from 'js-yaml';
import { diffLines } from 'diff';
import { format as formatSqlQuery } from 'sql-formatter';

// Safe UTF-8 Base64 helpers
export function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function decodeBase64(b64: string): string {
  const cleaned = b64.trim().replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function escapeHtmlEntities(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function unescapeHtmlEntities(input: string): string {
  const map: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&#x27;': "'",
    '&nbsp;': ' ',
  };
  return input.replace(/&(?:amp|lt|gt|quot|#39|#x27|nbsp);|&#(\d+);|&#x([0-9a-fA-F]+);/g, (m, dec, hex) => {
    if (map[m]) return map[m];
    if (dec) return String.fromCodePoint(Number(dec));
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    return m;
  });
}

// JWT local decoder (clearly does NOT verify signature)
export function decodeJwt(token: string): {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
  expInfo?: string;
} {
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    throw new Error('JWT must contain exactly 3 dot-separated parts (header.payload.signature).');
  }
  const b64UrlDecode = (s: string) => {
    let norm = s.replace(/-/g, '+').replace(/_/g, '/');
    while (norm.length % 4 !== 0) norm += '=';
    return decodeBase64(norm);
  };
  const header = JSON.parse(b64UrlDecode(parts[0]));
  const payload = JSON.parse(b64UrlDecode(parts[1]));
  let expInfo: string | undefined;
  if (typeof payload.exp === 'number') {
    const expDate = new Date(payload.exp * 1000);
    const expired = expDate.getTime() < Date.now();
    expInfo = `${expDate.toISOString()} (${expired ? 'Expired' : 'Valid time window'})`;
  }
  return { header, payload, signature: parts[2], expInfo };
}

// JSON <-> XML
export function jsonToXml(value: unknown, rootName = 'root', indent = 0): string {
  const pad = '  '.repeat(indent);
  if (value === null || value === undefined) {
    return `${pad}<${rootName} />`;
  }
  if (Array.isArray(value)) {
    return value.map((item) => jsonToXml(item, 'item', indent)).join('\n');
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (!entries.length) return `${pad}<${rootName} />`;
    const children = entries
      .map(([k, v]) => {
        const tag = k.replace(/[^a-zA-Z0-9_.-]/g, '_') || 'field';
        if (Array.isArray(v)) {
          return `${pad}  <${tag}>\n${jsonToXml(v, 'item', indent + 2)}\n${pad}  </${tag}>`;
        }
        return jsonToXml(v, tag, indent + 1);
      })
      .join('\n');
    return `${pad}<${rootName}>\n${children}\n${pad}</${rootName}>`;
  }
  return `${pad}<${rootName}>${escapeHtmlEntities(String(value))}</${rootName}>`;
}

export function xmlToJson(xmlString: string): unknown {
  if (typeof DOMParser === 'undefined') {
    throw new Error('XML parser requires a browser DOMParser environment.');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');
  const err = doc.querySelector('parsererror');
  if (err) {
    throw new Error('Invalid XML syntax: ' + (err.textContent || '').slice(0, 160));
  }
  function nodeToObj(node: Element): unknown {
    const obj: Record<string, unknown> = {};
    if (node.attributes.length > 0) {
      const attrs: Record<string, string> = {};
      for (const attr of Array.from(node.attributes)) {
        attrs[attr.name] = attr.value;
      }
      obj['@attributes'] = attrs;
    }
    const children = Array.from(node.children);
    if (!children.length) {
      const text = (node.textContent || '').trim();
      return Object.keys(obj).length ? { ...obj, '#text': text } : text;
    }
    for (const child of children) {
      const val = nodeToObj(child);
      if (obj[child.tagName] === undefined) {
        obj[child.tagName] = val;
      } else if (Array.isArray(obj[child.tagName])) {
        (obj[child.tagName] as unknown[]).push(val);
      } else {
        obj[child.tagName] = [obj[child.tagName], val];
      }
    }
    return obj;
  }
  return { [doc.documentElement.tagName]: nodeToObj(doc.documentElement) };
}

export function yamlToJsonString(input: string): string {
  const parsed = yaml.load(input);
  return JSON.stringify(parsed, null, 2);
}

export function jsonToYamlString(input: string): string {
  const parsed = JSON.parse(input);
  return yaml.dump(parsed, { indent: 2, lineWidth: 100 });
}

export function formatSql(sql: string, language: 'sql' | 'postgresql' | 'mysql' | 'sqlite' = 'sql'): string {
  return formatSqlQuery(sql, { language, tabWidth: 2, keywordCase: 'upper' });
}

export function minifySql(sql: string): string {
  return sql
    .replace(/--.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatXml(xml: string, indentStr = '  '): string {
  const compact = xml.replace(/>\s+</g, '><').trim();
  let formatted = '';
  let pad = 0;
  const tokens = compact.split(/(<[^>]+>)/g).filter(Boolean);
  for (const token of tokens) {
    if (token.startsWith('</')) {
      pad = Math.max(0, pad - 1);
      formatted += indentStr.repeat(pad) + token + '\n';
    } else if (token.startsWith('<') && !token.startsWith('<?') && !token.startsWith('<!') && !token.endsWith('/>')) {
      formatted += indentStr.repeat(pad) + token + '\n';
      pad += 1;
    } else if (token.startsWith('<')) {
      formatted += indentStr.repeat(pad) + token + '\n';
    } else {
      const trimmed = token.trim();
      if (trimmed) formatted += indentStr.repeat(pad) + trimmed + '\n';
    }
  }
  return formatted.trim();
}

export function formatCss(css: string, minify = false): string {
  if (minify) {
    return css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s*([{}:;,])\s*/g, '$1')
      .replace(/;}/g, '}')
      .trim();
  }
  let out = '';
  let depth = 0;
  const cleaned = css.replace(/\s+/g, ' ').replace(/\s*([{}:;,])\s*/g, '$1');
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === '{') {
      out += ' {\n';
      depth += 1;
      out += '  '.repeat(depth);
    } else if (ch === '}') {
      depth = Math.max(0, depth - 1);
      out = out.trimEnd() + '\n' + '  '.repeat(depth) + '}\n\n' + '  '.repeat(depth);
    } else if (ch === ';') {
      out += ';\n' + '  '.repeat(depth);
    } else if (ch === ':') {
      out += ': ';
    } else {
      out += ch;
    }
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

export function formatJsSimple(code: string): string {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  let depth = 0;
  return lines
    .map((raw) => {
      const line = raw.trim();
      if (!line) return '';
      if (/^[}\])]/.test(line)) depth = Math.max(0, depth - 1);
      const indented = '  '.repeat(depth) + line;
      const opens = (line.match(/[{([]/g) || []).length;
      const closes = (line.match(/[})\]]/g) || []).length;
      if (opens > closes) depth += opens - closes;
      else if (closes > opens && !/^[}\])]/.test(line)) depth = Math.max(0, depth - (closes - opens));
      return indented;
    })
    .join('\n')
    .trim();
}

export function computeLineDiff(left: string, right: string) {
  return diffLines(left, right);
}

// Unicode / Binary / Hex converters
export function textToUnicode(text: string): string {
  return Array.from(text)
    .map((ch) => `\\u${ch.codePointAt(0)!.toString(16).padStart(4, '0')}`)
    .join('');
}

export function unicodeToText(input: string): string {
  return input.replace(/\\u([0-9a-fA-F]{4,6})/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

export function textToBinary(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return Array.from(bytes)
    .map((b) => b.toString(2).padStart(8, '0'))
    .join(' ');
}

export function binaryToText(input: string): string {
  const tokens = input.trim().split(/\s+/).filter(Boolean);
  const bytes = new Uint8Array(
    tokens.map((t) => {
      if (!/^[01]{1,8}$/.test(t)) throw new Error(`Invalid binary byte: "${t}"`);
      return parseInt(t, 2);
    })
  );
  return new TextDecoder().decode(bytes);
}

export function textToHex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(' ');
}

export function hexToText(input: string): string {
  const cleaned = input.replace(/[^0-9a-fA-F]/g, '');
  if (cleaned.length % 2 !== 0) throw new Error('Hex string must have an even number of characters.');
  const bytes = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return new TextDecoder().decode(bytes);
}

// Color converters
export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0, g = 0, b = 0;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

// Web Crypto hash helper
export async function computeHashes(data: BufferSource): Promise<Record<string, string>> {
  const toHex = (buf: ArrayBuffer) =>
    Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  const [sha1, sha256, sha384, sha512] = await Promise.all([
    crypto.subtle.digest('SHA-1', data),
    crypto.subtle.digest('SHA-256', data),
    crypto.subtle.digest('SHA-384', data),
    crypto.subtle.digest('SHA-512', data),
  ]);
  return {
    'SHA-1': toHex(sha1),
    'SHA-256': toHex(sha256),
    'SHA-384': toHex(sha384),
    'SHA-512': toHex(sha512),
    CRC32: crc32Hex(
      data instanceof ArrayBuffer
        ? new Uint8Array(data)
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    ),
  };
}

export function crc32Hex(bytes: Uint8Array): string {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

// Cron human-readable explainer
export function explainCron(expr: string): { valid: boolean; summary: string; parts: Array<{ field: string; value: string; note: string }> } {
  const rawParts = expr.trim().split(/\s+/);
  if (rawParts.length !== 5) {
    return {
      valid: false,
      summary: 'Cron expressions must contain exactly 5 space-separated fields: minute hour day-of-month month day-of-week.',
      parts: [],
    };
  }
  const fields = [
    { name: 'Minute', min: 0, max: 59 },
    { name: 'Hour', min: 0, max: 23 },
    { name: 'Day of Month', min: 1, max: 31 },
    { name: 'Month', min: 1, max: 12 },
    { name: 'Day of Week', min: 0, max: 7 },
  ];
  const describe = (val: string, field: string) => {
    if (val === '*') return `Every ${field.toLowerCase()}`;
    if (val.startsWith('*/')) return `Every ${val.slice(2)} ${field.toLowerCase()}(s)`;
    if (val.includes(',')) return `At ${val}`;
    if (val.includes('-')) return `Range ${val}`;
    return `At ${field.toLowerCase()} ${val}`;
  };
  const parts = rawParts.map((value, idx) => ({
    field: fields[idx].name,
    value,
    note: describe(value, fields[idx].name),
  }));
  const [m, h, dom, mon, dow] = rawParts;
  let summary = `Runs `;
  if (m === '*' && h === '*') summary += 'every minute';
  else if (m.startsWith('*/') && h === '*') summary += `every ${m.slice(2)} minutes`;
  else if (/^\d+$/.test(m) && /^\d+$/.test(h)) summary += `at ${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
  else summary += `at minute "${m}", hour "${h}"`;
  if (dom !== '*') summary += `, on day ${dom} of the month`;
  if (mon !== '*') summary += `, in month ${mon}`;
  if (dow !== '*') summary += `, on weekday ${dow}`;
  summary += '.';
  return { valid: true, summary, parts };
}

// IPv4 / IPv6 validator & classifier
export function inspectIpAddress(ip: string): { valid: boolean; version?: 'IPv4' | 'IPv6'; scope?: string; normalized?: string; error?: string } {
  const s = ip.trim();
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(Number);
    if (octets.some((n) => n < 0 || n > 255)) {
      return { valid: false, error: 'IPv4 octets must be between 0 and 255.' };
    }
    const [a, b] = octets;
    let scope = 'Public routable IPv4';
    if (a === 127) scope = 'Loopback (127.0.0.0/8)';
    else if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) scope = 'Private RFC 1918 network';
    else if (a === 169 && b === 254) scope = 'Link-local (169.254.0.0/16)';
    else if (a >= 224 && a <= 239) scope = 'Multicast address';
    else if (a === 0) scope = 'Unspecified / "this host" network';
    return { valid: true, version: 'IPv4', scope, normalized: octets.join('.') };
  }
  const ipv6Simple = /^(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$|^::1$|^::$|^(?:[0-9a-fA-F]{1,4}:){1,7}:$|^:(?::[0-9a-fA-F]{1,4}){1,7}$|^(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}$|^(?:[0-9a-fA-F]{1,4}:){1,5}(?::[0-9a-fA-F]{1,4}){1,2}$|^(?:[0-9a-fA-F]{1,4}:){1,4}(?::[0-9a-fA-F]{1,4}){1,3}$|^(?:[0-9a-fA-F]{1,4}:){1,3}(?::[0-9a-fA-F]{1,4}){1,4}$|^(?:[0-9a-fA-F]{1,4}:){1,2}(?::[0-9a-fA-F]{1,4}){1,5}$|^[0-9a-fA-F]{1,4}:(?::[0-9a-fA-F]{1,4}){1,6}$/;
  if (ipv6Simple.test(s)) {
    const low = s.toLowerCase();
    let scope = 'Global unicast IPv6';
    if (low === '::1') scope = 'Loopback (::1)';
    else if (low === '::') scope = 'Unspecified (::)';
    else if (low.startsWith('fc') || low.startsWith('fd')) scope = 'Unique local (fc00::/7)';
    else if (/^fe[89ab]/.test(low)) scope = 'Link-local (fe80::/10)';
    else if (low.startsWith('ff')) scope = 'Multicast (ff00::/8)';
    return { valid: true, version: 'IPv6', scope, normalized: low };
  }
  return { valid: false, error: 'Not a valid IPv4 or IPv6 address.' };
}

// User-Agent parser
export function parseUserAgent(ua: string) {
  let browser = 'Unknown';
  if (/Edg\/([\d.]+)/.test(ua)) browser = `Microsoft Edge ${RegExp.$1}`;
  else if (/OPR\/([\d.]+)/.test(ua)) browser = `Opera ${RegExp.$1}`;
  else if (/Chrome\/([\d.]+)/.test(ua)) browser = `Chrome ${RegExp.$1}`;
  else if (/Firefox\/([\d.]+)/.test(ua)) browser = `Firefox ${RegExp.$1}`;
  else if (/Version\/([\d.]+).*Safari/.test(ua)) browser = `Safari ${RegExp.$1}`;

  let os = 'Unknown';
  if (/Windows NT 10\.0/.test(ua)) os = 'Windows 10/11';
  else if (/Mac OS X ([\d_]+)/.test(ua)) os = `macOS ${RegExp.$1.replace(/_/g, '.')}`;
  else if (/Android ([\d.]+)/.test(ua)) os = `Android ${RegExp.$1}`;
  else if (/OS ([\d_]+) like Mac OS X/.test(ua)) os = `iOS ${RegExp.$1.replace(/_/g, '.')}`;
  else if (/Linux/.test(ua)) os = 'Linux';

  let engine = 'Unknown';
  if (/AppleWebKit\/([\d.]+)/.test(ua)) engine = `WebKit / Blink ${RegExp.$1}`;
  else if (/Gecko\/([\d.]+)/.test(ua)) engine = `Gecko ${RegExp.$1}`;

  const device = /iPad|Tablet/i.test(ua)
    ? 'Tablet'
    : /Mobi|Android|iPhone/i.test(ua)
      ? 'Mobile'
      : 'Desktop';

  return { browser, os, engine, device };
}

export const HTTP_STATUS_CODES = [
  { code: 100, name: 'Continue', group: '1xx Informational', desc: 'Server received request headers; client should proceed sending the body.' },
  { code: 101, name: 'Switching Protocols', group: '1xx Informational', desc: 'Server is switching protocols as requested via Upgrade header.' },
  { code: 200, name: 'OK', group: '2xx Success', desc: 'Standard response for successful HTTP requests.' },
  { code: 201, name: 'Created', group: '2xx Success', desc: 'Request succeeded and created a new resource on the server.' },
  { code: 202, name: 'Accepted', group: '2xx Success', desc: 'Request accepted for asynchronous background processing.' },
  { code: 204, name: 'No Content', group: '2xx Success', desc: 'Request succeeded with no response body returned.' },
  { code: 206, name: 'Partial Content', group: '2xx Success', desc: 'Server delivered only part of the resource due to a Range header.' },
  { code: 301, name: 'Moved Permanently', group: '3xx Redirection', desc: 'Resource permanently relocated to a new canonical URL.' },
  { code: 302, name: 'Found', group: '3xx Redirection', desc: 'Temporary redirect to another URI.' },
  { code: 304, name: 'Not Modified', group: '3xx Redirection', desc: 'Cached representation is still valid.' },
  { code: 307, name: 'Temporary Redirect', group: '3xx Redirection', desc: 'Temporary redirect preserving the original HTTP method.' },
  { code: 308, name: 'Permanent Redirect', group: '3xx Redirection', desc: 'Permanent redirect preserving the original HTTP method.' },
  { code: 400, name: 'Bad Request', group: '4xx Client Error', desc: 'Malformed syntax or invalid request payload.' },
  { code: 401, name: 'Unauthorized', group: '4xx Client Error', desc: 'Authentication credentials are missing or invalid.' },
  { code: 403, name: 'Forbidden', group: '4xx Client Error', desc: 'Authenticated caller lacks permission for this resource.' },
  { code: 404, name: 'Not Found', group: '4xx Client Error', desc: 'Requested resource could not be found on the server.' },
  { code: 405, name: 'Method Not Allowed', group: '4xx Client Error', desc: 'HTTP method is not supported for this endpoint.' },
  { code: 408, name: 'Request Timeout', group: '4xx Client Error', desc: 'Server timed out waiting for the client request.' },
  { code: 409, name: 'Conflict', group: '4xx Client Error', desc: 'Request conflicts with current resource state.' },
  { code: 413, name: 'Payload Too Large', group: '4xx Client Error', desc: 'Request entity exceeds configured server upload limits.' },
  { code: 422, name: 'Unprocessable Entity', group: '4xx Client Error', desc: 'Syntax valid, but semantic validation failed.' },
  { code: 429, name: 'Too Many Requests', group: '4xx Client Error', desc: 'Client exceeded the configured rate limit window.' },
  { code: 500, name: 'Internal Server Error', group: '5xx Server Error', desc: 'Unexpected condition prevented the server from fulfilling the request.' },
  { code: 502, name: 'Bad Gateway', group: '5xx Server Error', desc: 'Upstream proxy received an invalid response.' },
  { code: 503, name: 'Service Unavailable', group: '5xx Server Error', desc: 'Server temporarily overloaded or in maintenance mode.' },
  { code: 504, name: 'Gateway Timeout', group: '5xx Server Error', desc: 'Upstream server failed to respond in time.' },
];

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(text: string, filename: string, mime = 'text/plain;charset=utf-8') {
  downloadBlob(new Blob([text], { type: mime }), filename);
}

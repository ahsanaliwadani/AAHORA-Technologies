import { TOOL_REGISTRY } from '../data/toolRegistry.ts';
import type { ToolDefinition } from '../types/toolnova.ts';

export interface ToolSearchResult {
  tool: ToolDefinition;
  score: number;
}

// Intent & synonym groups so users never need to guess exact tool names
const SYNONYM_GROUPS: string[][] = [
  ['merge', 'combine', 'join', 'concat', 'append', 'stitch', 'together', 'bind', 'ek', 'milana', 'jorna'],
  ['split', 'separate', 'divide', 'cut', 'break', 'slice', 'alag', 'torna'],
  ['compress', 'shrink', 'reduce', 'smaller', 'optimize', 'lite', 'size', 'kam', 'chota'],
  ['rotate', 'turn', 'flip', 'orientation', 'angle', 'ghuma'],
  ['delete', 'remove', 'drop', 'erase', 'strip', 'hata'],
  ['extract', 'pick', 'select', 'save pages', 'nikal'],
  ['reorder', 'rearrange', 'sort', 'move', 'organize', 'sequence'],
  ['watermark', 'stamp', 'logo', 'label', 'brand'],
  ['edit', 'modify', 'change', 'annotate', 'draw', 'sign', 'signature', 'fill', 'form', 'editor', 'editer', 'likhna'],
  ['pdf', 'document', 'doc', 'acroform', 'contract', 'agreement', 'agreement'],
  ['image', 'photo', 'picture', 'pic', 'img', 'graphic', 'tasveer'],
  ['jpg', 'jpeg', 'png', 'webp', 'bitmap'],
  ['convert', 'transform', 'export', 'change format', 'turn into', 'badlo', 'to'],
  ['resize', 'scale', 'dimensions', 'crop', 'trim', 'width', 'height'],
  ['format', 'pretty', 'beautify', 'indent', 'clean', 'tidy', 'sahi'],
  ['minify', 'compact', 'uglify', 'one line', 'oneline'],
  ['validate', 'check', 'verify', 'lint', 'test', 'debug', 'inspect', 'analyzer'],
  ['json', 'api', 'payload', 'rest', 'object'],
  ['xml', 'soap', 'feed', 'rss'],
  ['yaml', 'yml', 'config', 'docker', 'k8s'],
  ['sql', 'database', 'db', 'query', 'postgres', 'mysql', 'sqlite'],
  ['html', 'markup', 'webpage', 'dom', 'entities'],
  ['css', 'style', 'stylesheet'],
  ['js', 'javascript', 'script', 'code', 'node'],
  ['base64', 'b64', 'encode', 'decode'],
  ['jwt', 'token', 'bearer', 'auth', 'claims'],
  ['regex', 'regexp', 'pattern', 'match'],
  ['diff', 'compare', 'changes', 'patch'],
  ['markdown', 'md', 'readme', 'notes'],
  ['url', 'link', 'uri', 'slug', 'utm', 'query string'],
  ['qr', 'barcode', 'scan', 'reader', 'wifi', 'vcard'],
  ['password', 'pass', 'pwd', 'secret', 'random', 'pin', 'generator'],
  ['uuid', 'guid', 'id', 'unique'],
  ['hash', 'sha', 'md5', 'crc', 'checksum', 'crypto'],
  ['csv', 'excel', 'sheet', 'spreadsheet', 'table', 'tsv', 'columns'],
  ['seo', 'meta', 'opengraph', 'og', 'sitemap', 'robots', 'schema', 'jsonld', 'favicon'],
  ['dns', 'domain', 'mx', 'txt', 'cname', 'ns', 'whois'],
  ['ip', 'ipv4', 'ipv6', 'cidr', 'subnet', 'network'],
  ['http', 'headers', 'redirect', 'status', 'curl', 'request'],
  ['word', 'character', 'char', 'letter', 'count', 'length', 'lines', 'duplicate'],
  ['case', 'uppercase', 'lowercase', 'titlecase', 'camelcase', 'snakecase'],
  ['color', 'colour', 'hex', 'rgb', 'hsl', 'palette'],
  ['cron', 'schedule', 'job', 'timer'],
  ['timestamp', 'epoch', 'unix', 'date', 'time', 'countdown', 'stopwatch', 'pomodoro'],
  ['invoice', 'bill', 'receipt', 'quote', 'pdf invoice'],
  ['unit', 'calculator', 'calc', 'percent', 'percentage', 'bytes', 'mb', 'kb', 'gb'],
];

const SYNONYM_LOOKUP = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const term of group) {
    const existing = SYNONYM_LOOKUP.get(term) || [];
    for (const peer of group) {
      if (peer !== term && !existing.includes(peer)) existing.push(peer);
    }
    SYNONYM_LOOKUP.set(term, existing);
  }
}

function normalize(input: string): string {
  return input
    .toLowerCase()
    .replace(/[-_/.]+/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Bounded Damerau-Levenshtein distance with early exit.
 * Handles swaps like "jsoon"/"jsno", missing letters like "comprss", and extra letters.
 */
function editDistance(a: string, b: string, maxDist: number): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array(lb + 1).fill(0));
  for (let i = 0; i <= la; i += 1) dp[i][0] = i;
  for (let j = 0; j <= lb; j += 1) dp[0][j] = j;

  for (let i = 1; i <= la; i += 1) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lb; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[la][lb];
}

function isSubsequence(needle: string, haystack: string): boolean {
  if (needle.length < 2 || needle.length > haystack.length) return false;
  let ni = 0;
  for (let hi = 0; hi < haystack.length && ni < needle.length; hi += 1) {
    if (haystack[hi] === needle[ni]) ni += 1;
  }
  return ni === needle.length;
}

interface IndexedTool {
  tool: ToolDefinition;
  nameNorm: string;
  compactName: string;
  nameTokens: string[];
  metaNorm: string;
  allTokens: string[];
}

const INDEXED_TOOLS: IndexedTool[] = TOOL_REGISTRY.map((tool) => {
  const nameNorm = normalize(tool.name);
  const compactName = nameNorm.replace(/\s+/g, '');
  const nameTokens = nameNorm.split(' ').filter(Boolean);
  const metaNorm = normalize(
    [tool.id, tool.category, tool.subcategory, tool.description, ...tool.keywords].join(' ')
  );
  const allTokens = Array.from(
    new Set(
      [...nameTokens, ...metaNorm.split(' ')].filter(Boolean)
    )
  );
  return { tool, nameNorm, compactName, nameTokens, metaNorm, allTokens };
});

function expandTokenSynonyms(token: string): string[] {
  const peers = SYNONYM_LOOKUP.get(token);
  if (peers) return peers;
  // Also support fuzzy synonym lookup for 4+ char typos (e.g., "editer" -> "editor", "comprss" -> "compress")
  if (token.length >= 4) {
    const out: string[] = [];
    const maxD = token.length >= 7 ? 2 : 1;
    for (const [key, list] of SYNONYM_LOOKUP) {
      if (Math.abs(key.length - token.length) > maxD) continue;
      if (editDistance(token, key, maxD) <= maxD) {
        out.push(key, ...list);
        if (out.length > 20) break;
      }
    }
    return out;
  }
  return [];
}

function scoreSingleToken(token: string, entry: IndexedTool): number {
  if (!token) return 0;

  // 1. Exact full or word match in name (highest priority)
  if (entry.nameTokens.includes(token)) return 46;
  if (entry.nameNorm.startsWith(token)) return 42;
  if (entry.nameTokens.some((w) => w.startsWith(token))) return 36;
  if (entry.nameNorm.includes(token)) return 28;

  // 2. Direct match in ID / category / subcategory / keywords / description
  if (entry.allTokens.includes(token)) return 26;
  if (entry.allTokens.some((w) => w.startsWith(token))) return 21;
  if (entry.metaNorm.includes(token)) return 16;

  // 3. Fuzzy edit-distance match on name tokens (typo tolerance!)
  const maxDist = token.length >= 8 ? 2 : token.length >= 4 ? 1 : 0;
  if (maxDist > 0) {
    for (const w of entry.nameTokens) {
      const d = editDistance(token, w, maxDist);
      if (d <= maxDist) return d === 1 ? 27 : 20;
    }
    for (const w of entry.allTokens) {
      if (w.length < 3) continue;
      const d = editDistance(token, w, maxDist);
      if (d <= maxDist) return d === 1 ? 15 : 10;
    }
  }

  // 4. Synonym / intent expansion match
  const syns = expandTokenSynonyms(token);
  if (syns.length) {
    let bestSyn = 0;
    for (const s of syns) {
      if (entry.nameTokens.includes(s)) bestSyn = Math.max(bestSyn, 22);
      else if (entry.nameTokens.some((w) => w.startsWith(s) && s.length >= 3)) bestSyn = Math.max(bestSyn, 18);
      else if (entry.allTokens.includes(s)) bestSyn = Math.max(bestSyn, 13);
      else if (entry.metaNorm.includes(s) && s.length >= 3) bestSyn = Math.max(bestSyn, 9);
    }
    if (bestSyn > 0) return bestSyn;
  }

  // 5. Subsequence abbreviation match on compact tool name (e.g. "mrg" -> "mergepdf", "jfmt" -> "jsonformatter")
  if (token.length >= 3 && isSubsequence(token, entry.compactName)) {
    return 11;
  }

  return 0;
}

/**
 * Smart, typo-tolerant fuzzy tool search.
 * Exact wording is never required — supports typos, abbreviations, synonyms, and out-of-order words.
 */
export function searchTools(
  rawQuery: string,
  options: { limit?: number; disabledIds?: Set<string> } = {}
): ToolSearchResult[] {
  const { limit, disabledIds } = options;
  const qNorm = normalize(rawQuery);
  if (!qNorm) {
    const popular = INDEXED_TOOLS.filter((e) => !disabledIds?.has(e.tool.id))
      .sort((a, b) => Number(Boolean(b.tool.popular)) - Number(Boolean(a.tool.popular)))
      .map((e) => ({ tool: e.tool, score: e.tool.popular ? 10 : 1 }));
    return limit ? popular.slice(0, limit) : popular;
  }

  const compactQuery = qNorm.replace(/\s+/g, '');
  const tokens = qNorm.split(' ').filter(Boolean);
  const results: ToolSearchResult[] = [];

  for (const entry of INDEXED_TOOLS) {
    if (disabledIds?.has(entry.tool.id)) continue;

    let score = 0;

    // Whole-phrase boost
    if (entry.nameNorm === qNorm) score += 160;
    else if (entry.nameNorm.startsWith(qNorm)) score += 95;
    else if (entry.nameNorm.includes(qNorm)) score += 65;
    else if (compactQuery.length >= 3 && entry.compactName.includes(compactQuery)) score += 52;
    else if (compactQuery.length >= 3 && isSubsequence(compactQuery, entry.compactName)) score += 18;

    // Token-by-token fuzzy/synonym scoring
    let matchedTokens = 0;
    for (const token of tokens) {
      const ts = scoreSingleToken(token, entry);
      if (ts > 0) {
        matchedTokens += 1;
        score += ts;
      }
    }

    // Require at least one strong match (or full multi-token hit bonus)
    if (matchedTokens === 0 && score < 18) continue;
    if (tokens.length > 1) {
      if (matchedTokens === tokens.length) score += 40;
      else if (matchedTokens > 0) score += (matchedTokens / tokens.length) * 14;
    }

    // Small threshold to avoid noisy unrelated single-char hits
    if (score < 9) continue;

    // Slight boost for popular tools on ties
    if (entry.tool.popular) score += 4;

    results.push({ tool: entry.tool, score });
  }

  results.sort((a, b) => b.score - a.score || a.tool.name.localeCompare(b.tool.name));
  return limit ? results.slice(0, limit) : results;
}

export function getPopularTools(limit = 6, disabledIds?: Set<string>): ToolDefinition[] {
  return TOOL_REGISTRY.filter((t) => t.popular && !disabledIds?.has(t.id)).slice(0, limit);
}

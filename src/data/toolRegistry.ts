import type { ToolCategoryId, ToolCategoryMeta, ToolDefinition } from '../types/toolnova';

export const TOOL_CATEGORIES: ToolCategoryMeta[] = [
  {
    id: 'pdf',
    name: 'PDF Tools',
    shortName: 'PDF',
    description: 'Edit, merge, split, rotate, watermark, number, flatten, and convert PDF documents.',
    icon: 'FileText',
  },
  {
    id: 'developer',
    name: 'Developer Tools',
    shortName: 'Developer',
    description: 'Formatters, validators, encoders, JWT decoder, regex, diffs, and API testing.',
    icon: 'Code2',
  },
  {
    id: 'image',
    name: 'Image Tools',
    shortName: 'Images',
    description: 'Remove backgrounds, convert, compress, resize, crop, rotate, inspect, and pick colors from images.',
    icon: 'Image',
  },
  {
    id: 'text',
    name: 'Text Tools',
    shortName: 'Text',
    description: 'Count, clean, transform, deduplicate, sort, extract, and convert prose or Markdown.',
    icon: 'Type',
  },
  {
    id: 'converter',
    name: 'File Converters',
    shortName: 'Converters',
    description: 'Convert TXT, CSV, JSON, XML, and merge text files or inspect metadata.',
    icon: 'ArrowLeftRight',
  },
  {
    id: 'data',
    name: 'Data & Spreadsheets',
    shortName: 'Data',
    description: 'View, clean, filter, validate, deduplicate, and convert CSV, JSON, and SQL tables.',
    icon: 'Table2',
  },
  {
    id: 'seo',
    name: 'SEO & Website',
    shortName: 'SEO',
    description: 'Inspect meta tags, Open Graph cards, robots.txt, sitemaps, headers, and favicons.',
    icon: 'SearchCheck',
  },
  {
    id: 'network',
    name: 'Network Tools',
    shortName: 'Network',
    description: 'DNS lookups, IPv4/IPv6 validation, URL and User-Agent parsing, HTTP status reference.',
    icon: 'Globe',
  },
  {
    id: 'qr',
    name: 'QR & Generators',
    shortName: 'QR & Gen',
    description: 'Create and scan QR codes, barcodes, UUIDs, strong passwords, hashes, and random strings.',
    icon: 'QrCode',
  },
  {
    id: 'productivity',
    name: 'Productivity Tools',
    shortName: 'Productivity',
    description: 'Notes, checklists, time zones, dates, percentages, units, colors, UTM links, and invoices.',
    icon: 'CheckSquare',
  },
];

function tool(
  id: string,
  name: string,
  category: ToolCategoryId,
  subcategory: string,
  description: string,
  icon: string,
  opts: Partial<ToolDefinition> = {}
): ToolDefinition {
  return {
    id,
    name,
    category,
    subcategory,
    description,
    keywords: opts.keywords || [name.toLowerCase(), subcategory.toLowerCase(), category],
    icon,
    route: `/tools/${id}`,
    processing: opts.processing || 'browser',
    tier: opts.tier || 'free',
    popular: opts.popular || false,
    isNew: opts.isNew || false,
    dailyLimitFree: opts.dailyLimitFree ?? 40,
    seoTitle: `${name} | AAHORA`,
    seoDescription: description,
    howTo: opts.howTo || [
      'Provide your input text, URL, or file in the workspace below.',
      'Configure any formatting, conversion, or output options.',
      'Copy or download the processed result directly.',
    ],
  };
}

export const TOOL_REGISTRY: ToolDefinition[] = [
  // === PDF TOOLS (FileForge + Studio) ===
  tool('pdf-studio', 'PDF Studio Editor', 'pdf', 'Studio', 'Browser-based PDF editor with visual text replacement overlays, annotations, shapes, signatures, forms, and page management.', 'PenTool', { popular: true, isNew: true, route: '/pdf-studio' }),
  tool('merge-pdf', 'Merge PDF', 'pdf', 'Organize', 'Combine multiple PDF documents into a single ordered PDF directly in your browser.', 'Layers', { popular: true }),
  tool('split-pdf', 'Split PDF', 'pdf', 'Organize', 'Split a PDF into individual pages or custom page ranges exported as a ZIP archive.', 'Scissors', { popular: true }),
  tool('extract-pdf-pages', 'Extract PDF Pages', 'pdf', 'Organize', 'Extract selected pages or ranges (e.g. 1,3-5) into a new clean PDF.', 'FileOutput'),
  tool('delete-pdf-pages', 'Delete PDF Pages', 'pdf', 'Organize', 'Remove unwanted pages from a PDF document and save the updated file.', 'Trash2'),
  tool('rotate-pdf', 'Rotate PDF', 'pdf', 'Organize', 'Rotate all or selected PDF pages by 90°, 180°, or 270° cleanly.', 'RotateCw', { popular: true }),
  tool('reorder-pdf', 'Reorder PDF Pages', 'pdf', 'Organize', 'Drag and rearrange PDF page order visually before exporting.', 'GripVertical'),
  tool('compress-pdf', 'Compress / Rebuild PDF', 'pdf', 'Optimize', 'Rebuild PDF streams cleanly with object streams to strip unused metadata and reduce bloat.', 'Minimize2', { popular: true }),
  tool('pdf-to-jpg', 'PDF to JPG', 'pdf', 'Convert', 'Render every PDF page as crisp JPG images downloadable individually or as a ZIP.', 'FileImage', { popular: true }),
  tool('pdf-to-png', 'PDF to PNG', 'pdf', 'Convert', 'Export PDF pages as lossless PNG images at configurable DPI scale.', 'Image'),
  tool('jpg-to-pdf', 'Images to PDF', 'pdf', 'Convert', 'Convert JPG, PNG, and WebP images into a multi-page PDF with page size and margin controls.', 'FilePlus2', { popular: true }),
  tool('watermark-pdf', 'Add PDF Watermark', 'pdf', 'Edit', 'Stamp diagonal or centered text watermarks with custom opacity, size, and color.', 'Stamp'),
  tool('pdf-page-numbers', 'PDF Page Numbers', 'pdf', 'Edit', 'Insert sequential page numbering with prefix and position alignment across pages.', 'Hash'),
  tool('pdf-metadata', 'PDF Metadata Editor', 'pdf', 'Inspect', 'View and edit PDF Title, Author, Subject, Keywords, and document properties.', 'FileCog'),
  tool('pdf-crop', 'Crop PDF Margins', 'pdf', 'Edit', 'Trim uniform or custom point margins from all pages of a PDF document.', 'Crop'),
  tool('pdf-flatten', 'Flatten PDF Forms', 'pdf', 'Forms', 'Bake interactive AcroForm fields permanently into static page content.', 'Layers'),

  // === DEVELOPER TOOLS ===
  tool('json-formatter', 'JSON Formatter & Beautifier', 'developer', 'JSON', 'Validate, pretty-print, and indent JSON payloads with syntax diagnostics.', 'Braces', { popular: true }),
  tool('json-minifier', 'JSON Minifier', 'developer', 'JSON', 'Strip whitespace and compact JSON for smaller API payloads.', 'Minimize2'),
  tool('json-diff', 'JSON Diff Checker', 'developer', 'JSON', 'Compare two JSON documents structurally and inspect exact line changes.', 'GitCompare', { popular: true }),
  tool('json-to-xml', 'JSON to XML', 'developer', 'JSON', 'Convert structured JSON objects and arrays into clean XML markup.', 'Code2'),
  tool('xml-to-json', 'XML to JSON', 'developer', 'JSON', 'Parse XML documents into readable JSON trees directly in the browser.', 'Code2'),
  tool('yaml-to-json', 'YAML to JSON', 'developer', 'JSON', 'Convert YAML configuration files to JSON and validate syntax errors.', 'FileCode'),
  tool('json-to-yaml', 'JSON to YAML', 'developer', 'JSON', 'Transform JSON payloads into clean human-readable YAML configs.', 'FileCode'),
  tool('base64-encoder', 'Base64 Encoder / Decoder', 'developer', 'Encoding', 'Encode or decode UTF-8 text and binary strings using standard Base64.', 'Binary', { popular: true }),
  tool('url-encoder', 'URL Encoder / Decoder', 'developer', 'Encoding', 'Safely percent-encode or decode URI components and query parameters.', 'Link2'),
  tool('html-entities', 'HTML Entity Encoder / Decoder', 'developer', 'Encoding', 'Escape or unescape HTML reserved characters to prevent rendering errors.', 'Code'),
  tool('jwt-decoder', 'JWT Decoder', 'developer', 'Encoding', 'Inspect JWT header, payload, and timestamps in your browser. Does not verify signatures.', 'KeyRound', { popular: true }),
  tool('unicode-converter', 'Unicode Converter', 'developer', 'Encoding', 'Convert characters to Unicode code points (\\uXXXX) and back.', 'Languages'),
  tool('binary-converter', 'Binary Converter', 'developer', 'Encoding', 'Convert UTF-8 text to 8-bit binary strings and decode binary back to text.', 'Binary'),
  tool('hex-converter', 'Hex Converter', 'developer', 'Encoding', 'Encode text into hexadecimal byte pairs and decode hex strings back.', 'Hash'),
  tool('sql-formatter', 'SQL Formatter', 'developer', 'Formatting', 'Beautify SQL queries across Standard, PostgreSQL, MySQL, and SQLite dialects.', 'Database', { popular: true }),
  tool('sql-minifier', 'SQL Minifier', 'developer', 'Formatting', 'Collapse comments and extra whitespace from SQL queries into a single line.', 'Minimize2'),
  tool('html-formatter', 'HTML Formatter', 'developer', 'Formatting', 'Indent messy HTML snippets with configurable indentation spacing.', 'Code2'),
  tool('css-formatter', 'CSS Formatter & Minifier', 'developer', 'Formatting', 'Pretty-print or compress CSS stylesheets cleanly in the browser.', 'Palette'),
  tool('js-formatter', 'JavaScript Formatter', 'developer', 'Formatting', 'Re-indent and tidy JavaScript/TypeScript snippets in your browser.', 'FileCode2'),
  tool('xml-formatter', 'XML Formatter', 'developer', 'Formatting', 'Pretty-print or minify XML markup with clear nesting validation.', 'Code'),
  tool('regex-tester', 'Regex Tester', 'developer', 'Testing', 'Test regular expressions live with highlighted matches, capture groups, and flags.', 'Regex', { popular: true }),
  tool('code-diff', 'Code Diff Checker', 'developer', 'Testing', 'Compare two code or text snippets line-by-line with additions and removals.', 'GitCompare'),
  tool('markdown-preview', 'Markdown Previewer', 'developer', 'Testing', 'Write GitHub-flavored Markdown with live sanitized HTML preview and export.', 'FileText'),
  tool('cron-helper', 'Cron Expression Helper', 'developer', 'Utilities', 'Translate 5-part cron expressions into readable schedules and inspect next runs.', 'Clock'),
  tool('timestamp-converter', 'Timestamp Converter', 'developer', 'Utilities', 'Convert Unix timestamps (seconds & milliseconds) to ISO, UTC, and regional dates.', 'Timer'),
  tool('color-converter', 'Color Converter', 'developer', 'Utilities', 'Convert colors precisely across HEX, RGB, HSL, and inspect contrast ratios.', 'Palette'),
  tool('lorem-ipsum', 'Lorem Ipsum Generator', 'developer', 'Utilities', 'Generate clean placeholder paragraphs, sentences, or words for layouts.', 'AlignLeft'),
  tool('api-builder', 'API Request Builder', 'developer', 'Utilities', 'Send custom HTTP requests with methods, headers, and JSON bodies.', 'Send', { processing: 'server', isNew: true }),
  tool('http-status-ref', 'HTTP Status Reference', 'developer', 'Reference', 'Searchable reference of HTTP 1xx–5xx status codes, meanings, and usage notes.', 'BookOpen'),

  // === IMAGE TOOLS (FileForge) ===
  tool(
    'ai-background-remover',
    'AI Background Remover',
    'image',
    'AI Cutout',
    'Automatically isolate subjects and remove backgrounds with live edge refinement, feathering, before/after comparison, and custom backdrop replacement.',
    'Layers',
    {
      popular: true,
      isNew: true,
      keywords: [
        'background remover',
        'remove background',
        'remove bg',
        'transparent png',
        'cutout',
        'subject isolation',
        'portrait cutout',
        'product photo',
        'erase background',
      ],
      howTo: [
        'Drag and drop PNG, JPG, JPEG, or WEBP photos (or test with a studio sample).',
        'Preview automatic AI subject detection with the interactive before/after slider.',
        'Refine edges, adjust feathering, swap backgrounds, or export transparent PNGs.',
      ],
    }
  ),
  tool('image-converter', 'Image Format Converter', 'image', 'Convert', 'Convert images cleanly between PNG, JPG, and WebP with quality control.', 'RefreshCw', { popular: true }),
  tool('image-compressor', 'Image Compressor', 'image', 'Optimize', 'Compress JPG, PNG, and WebP files client-side with instant before/after byte savings.', 'Minimize2', { popular: true }),
  tool('image-resizer', 'Image Resizer', 'image', 'Edit', 'Resize images to exact pixel dimensions with optional aspect-ratio locking.', 'Maximize2'),
  tool('image-cropper', 'Image Cropper', 'image', 'Edit', 'Crop images visually using presets (1:1, 16:9, 4:3) or custom pixel coordinates.', 'Crop'),
  tool('image-rotator', 'Image Rotator & Flipper', 'image', 'Edit', 'Rotate images by 90° steps and flip horizontally or vertically.', 'RotateCw'),
  tool('svg-to-png', 'SVG to PNG Converter', 'image', 'Convert', 'Rasterize SVG vector markup or files into high-DPI transparent PNGs.', 'FileImage'),
  tool('image-metadata', 'Image Format Analyzer', 'image', 'Inspect', 'Inspect dimensions, aspect ratio, color depth, MIME type, and file weight.', 'Info'),
  tool('image-color-picker', 'Image Color Picker', 'image', 'Inspect', 'Click anywhere on an uploaded image to sample exact HEX, RGB, and HSL values.', 'Pipette'),

  // === TEXT TOOLS ===
  tool('word-counter', 'Word & Character Counter', 'text', 'Analyze', 'Live word, character, sentence, paragraph, line count, and reading time estimates.', 'AlignLeft', { popular: true }),
  tool('case-converter', 'Case Converter', 'text', 'Transform', 'Convert text to UPPERCASE, lowercase, Title Case, camelCase, snake_case, and kebab-case.', 'CaseSensitive'),
  tool('text-cleaner', 'Text Cleaner', 'text', 'Transform', 'Remove extra spaces, blank lines, line breaks, and invisible control characters.', 'Eraser'),
  tool('duplicate-lines', 'Duplicate Line Remover', 'text', 'Transform', 'Strip duplicate lines with case-sensitivity toggle and kept/removed counts.', 'Filter'),
  tool('sort-lines', 'Sort Lines', 'text', 'Transform', 'Sort lines alphabetically, naturally, by length, reverse order, or shuffle.', 'ArrowUpDown'),
  tool('find-replace', 'Find and Replace', 'text', 'Transform', 'Bulk find-and-replace supporting plain text or regex patterns with match counts.', 'Replace'),
  tool('text-reverser', 'Text Reverser', 'text', 'Transform', 'Reverse entire text, individual lines, or word order instantly.', 'FlipHorizontal'),
  tool('markdown-to-html', 'Markdown to HTML', 'text', 'Convert', 'Convert Markdown prose to sanitized HTML markup ready for copy or download.', 'Code2'),
  tool('html-to-markdown', 'HTML to Markdown', 'text', 'Convert', 'Strip HTML markup back into clean structured Markdown syntax.', 'FileText'),
  tool('slug-generator', 'URL Slug Generator', 'text', 'Transform', 'Generate clean SEO-friendly URL slugs with custom separator rules.', 'Link2'),
  tool('text-extractor', 'Email & URL Extractor', 'text', 'Analyze', 'Extract emails, URLs, numbers, or hashtags cleanly from raw text.', 'Search'),

  // === FILE CONVERTERS ===
  tool('txt-to-pdf', 'TXT to PDF Converter', 'converter', 'Documents', 'Format plain text documents into clean paginated PDF files with typography settings.', 'FileText'),
  tool('csv-to-json', 'CSV to JSON', 'converter', 'Structured', 'Convert delimited CSV files or pasted rows into structured JSON arrays.', 'Table2', { popular: true }),
  tool('json-to-csv', 'JSON to CSV', 'converter', 'Structured', 'Flatten JSON object arrays into RFC 4180 CSV files with download.', 'FileSpreadsheet'),
  tool('text-file-merger', 'Text File Merger', 'converter', 'Documents', 'Merge multiple .txt, .md, .csv, or .log files with configurable separators.', 'Layers'),
  tool('file-size-converter', 'File Size Converter', 'converter', 'Reference', 'Convert precisely between bits, bytes, decimal (KB/MB/GB) and binary (KiB/MiB/GiB).', 'HardDrive'),
  tool('file-metadata-viewer', 'File Metadata Viewer', 'converter', 'Inspect', 'Inspect MIME type, SHA-256 checksum, byte size, and modified date in your browser.', 'FileSearch'),

  // === DATA & SPREADSHEET TOOLS ===
  tool('csv-viewer', 'CSV Viewer & Table', 'data', 'Inspect', 'Inspect, search, sort, and analyze uploaded or pasted CSV datasets.', 'Table2', { popular: true }),
  tool('csv-validator', 'CSV Validator & Cleaner', 'data', 'Quality', 'Detect inconsistent column counts, empty rows, duplicate rows, and trim whitespace.', 'CheckCircle2'),
  tool('csv-to-sql', 'CSV to SQL INSERT', 'data', 'Convert', 'Turn CSV rows into properly escaped SQL INSERT statements.', 'Database'),
  tool('column-extractor', 'CSV Column Extractor', 'data', 'Transform', 'Pick specific columns from large CSV datasets and export the narrowed file.', 'Columns3'),
  tool('json-table-viewer', 'JSON Table Viewer', 'data', 'Inspect', 'Render arrays of JSON objects as clean sortable data tables with CSV export.', 'LayoutGrid'),

  // === SEO & WEBSITE TOOLS ===
  tool('meta-tag-analyzer', 'Website & Meta Tag Analyzer', 'seo', 'On-Page', 'Fetch and audit live page title, description, canonical, H1s, word count, and headers.', 'SearchCheck', { processing: 'server', popular: true }),
  tool('og-preview', 'Open Graph & Twitter Preview', 'seo', 'Social', 'Preview how any page or custom metadata renders on social and messaging feeds.', 'Share2', { processing: 'hybrid' }),
  tool('robots-checker', 'Robots.txt Validator', 'seo', 'Crawl', 'Validate robots.txt directives, user-agents, allow/disallow rules, and sitemap lines.', 'Bot'),
  tool('sitemap-validator', 'XML Sitemap Validator', 'seo', 'Crawl', 'Validate XML sitemap syntax, extract URL entries, and verify lastmod dates.', 'Map'),
  tool('structured-data-validator', 'JSON-LD Validator', 'seo', 'On-Page', 'Validate Schema.org JSON-LD blocks and inspect required @context/@type fields.', 'Braces'),
  tool('favicon-generator', 'Favicon Pack Generator', 'seo', 'Assets', 'Generate 16px, 32px, 48px, 180px, and 512px PNG favicons bundled as a ZIP.', 'Image'),

  // === NETWORK TOOLS ===
  tool('dns-lookup', 'DNS Record Lookup', 'network', 'DNS', 'Query live A, AAAA, MX, TXT, CNAME, and NS records via server-side resolution.', 'Globe', { processing: 'server', popular: true }),
  tool('http-header-checker', 'HTTP Header & Redirect Checker', 'network', 'HTTP', 'Inspect live status codes, security headers, response size, and redirect chains.', 'ShieldCheck', { processing: 'server' }),
  tool('ip-validator', 'IPv4 & IPv6 Validator', 'network', 'Address', 'Validate IPv4/IPv6 syntax and classify loopback, private, public, or link-local ranges.', 'Network'),
  tool('url-parser', 'URL Parser & Builder', 'network', 'HTTP', 'Break down URL protocol, host, port, path, hash, and editable query parameters.', 'Link2'),
  tool('user-agent-parser', 'User-Agent Parser', 'network', 'HTTP', 'Parse browser family, rendering engine, operating system, and device class on your device.', 'MonitorSmartphone'),

  // === QR & GENERATORS ===
  tool('qr-generator', 'QR Code Generator', 'qr', 'QR Codes', 'Generate high-resolution QR codes for URLs, Wi-Fi, vCard contacts, and Email.', 'QrCode', { popular: true }),
  tool('qr-scanner', 'QR Code Scanner', 'qr', 'QR Codes', 'Decode QR codes directly from uploaded images in your browser.', 'ScanLine'),
  tool('barcode-generator', 'Barcode SVG Generator', 'qr', 'Codes', 'Render crisp downloadable SVG barcodes for inventory and product labels.', 'Barcode'),
  tool('uuid-generator', 'UUID v4 Generator', 'qr', 'Identifiers', 'Generate single or bulk RFC 4122 v4 UUIDs with uppercase/hyphen options.', 'Fingerprint'),
  tool('password-generator', 'Password Generator', 'qr', 'Security', 'Generate cryptographically random passwords using Web Crypto with entropy readout.', 'Lock', { popular: true }),
  tool('hash-generator', 'Hash Generator', 'qr', 'Security', 'Compute SHA-1, SHA-256, SHA-384, SHA-512, and CRC32 digests in your browser via Web Crypto.', 'Shield'),
  tool('random-generator', 'Random Number & String', 'qr', 'Identifiers', 'Generate reproducible random integer ranges and custom-alphabet strings.', 'Shuffle'),

  // === PRODUCTIVITY TOOLS ===
  tool('notes-workspace', 'Quick Notes Workspace', 'productivity', 'Organize', 'Distraction-free scratchpad with browser persistence and one-click export.', 'StickyNote'),
  tool('checklist-maker', 'Checklist Maker', 'productivity', 'Organize', 'Create, check off, filter, and copy structured task checklists.', 'CheckSquare'),
  tool('timezone-converter', 'Time Zone Converter', 'productivity', 'Time', 'Compare exact times across global IANA time zones including PKT, UTC, EST, and GMT.', 'Clock'),
  tool('date-calculator', 'Date Difference Calculator', 'productivity', 'Time', 'Calculate days, weeks, months, and weekdays between dates or add/subtract intervals.', 'CalendarDays'),
  tool('percentage-calculator', 'Percentage Calculator', 'productivity', 'Math', 'Compute X% of Y, percent change, discounts, margins, and ratios cleanly.', 'Percent'),
  tool('unit-converter', 'Unit Converter', 'productivity', 'Math', 'Convert length, weight, temperature, area, speed, and data rate units accurately.', 'Ruler'),
  tool('color-palette', 'Color Palette Generator', 'productivity', 'Design', 'Generate harmonious monochromatic, analogous, complementary, and triadic palettes.', 'Palette'),
  tool('utm-builder', 'UTM Campaign Builder', 'productivity', 'Marketing', 'Build clean tracked marketing URLs with utm_source, medium, campaign, term, and content.', 'Tag'),
  tool('invoice-number', 'Invoice Number Generator', 'productivity', 'Business', 'Generate sequential, prefix-formatted invoice IDs for billing workflows.', 'Receipt'),
];

export const TOOL_BY_ID: Record<string, ToolDefinition> = Object.fromEntries(
  TOOL_REGISTRY.map((t) => [t.id, t])
);

export function getCategoryMeta(id: ToolCategoryId): ToolCategoryMeta {
  return TOOL_CATEGORIES.find((c) => c.id === id) || TOOL_CATEGORIES[0];
}

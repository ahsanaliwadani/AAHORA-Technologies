import type { HumanizerControls } from '../src/types/humanizer.ts';

/**
 * AAHORA Built-In Free Editorial NLP Engine (v2)
 * ---------------------------------------------
 * 100% free, zero API keys, zero external network calls, fully private on-server processing.
 * Performs multi-stage structural, discourse, filler-pruning, register, contraction,
 * cadence (split/merge), transition diversification, and custom-instruction rewriting
 * while strictly protecting URLs, emails, citations, numbers, quotes, code, headings, and lists.
 */

interface MaskStore {
  tokens: string[];
  mask: (value: string) => string;
  restore: (text: string) => string;
}

function createMaskStore(): MaskStore {
  const tokens: string[] = [];
  const mask = (value: string): string => {
    const idx = tokens.length;
    tokens.push(value);
    return `@@AAHOLD${idx}@@`;
  };
  const restore = (text: string): string => {
    let out = text;
    // Single-pass O(n) restore; repeat briefly only if a restored token itself holds a nested placeholder
    for (let pass = 0; pass < 3 && out.includes('@@AAHOLD'); pass += 1) {
      let replaced = false;
      out = out.replace(/@@AAHOLD(\d+)@@/g, (match, idxStr: string) => {
        const idx = Number(idxStr);
        if (idx >= 0 && idx < tokens.length) {
          replaced = true;
          return tokens[idx];
        }
        return match;
      });
      if (!replaced) break;
    }
    return out;
  };
  return { tokens, mask, restore };
}

function matchCase(source: string, replacement: string): string {
  if (!replacement) return '';
  if (!source) return replacement;
  if (source === source.toUpperCase() && /[A-Z]/.test(source) && source.length > 2) {
    return replacement.toUpperCase();
  }
  const first = source[0];
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function protectSpans(input: string, store: MaskStore, controls: HumanizerControls): string {
  let text = input;

  // 1. Inline code
  text = text.replace(/`[^`\n]+`/g, (m) => store.mask(m));

  // 2. URLs & Emails (guard '@' and bound lengths to prevent quadratic backtracking on dotted/numeric PDF text)
  if (/https?:\/\//i.test(text)) {
    text = text.replace(/https?:\/\/[^\s)>"']+/gi, (m) => {
      const trailing = m.match(/[.,;:!?]+$/)?.[0] || '';
      const core = trailing ? m.slice(0, -trailing.length) : m;
      return `${store.mask(core)}${trailing}`;
    });
  }
  if (text.includes('@')) {
    text = text.replace(/\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}\b/g, (m) => store.mask(m));
  }

  // 3. Citations (bracketed [1], [2, 3] and author-year (Smith, 2024))
  if (controls.preserveCitations) {
    text = text.replace(/\[\s*\d+(?:\s*[-,–]\s*\d+)*\s*\]/g, (m) => store.mask(m));
    text = text.replace(/\([A-Z][A-Za-z&.\s]{1,42},?\s*\d{4}[a-z]?\)/g, (m) => store.mask(m));
  }

  // 4. Quoted text (keep exact wording inside double quotes)
  if (controls.preserveMeaning) {
    text = text.replace(/"[^"\n]{2,240}"/g, (m) => store.mask(m));
    text = text.replace(/“[^”\n]{2,240}”/g, (m) => store.mask(m));
  }

  // 5. Numbers, percentages, currencies, dates, units
  if (controls.preserveMeaning) {
    text = text.replace(/[$€£¥]\s?\d+(?:[.,]\d+)*/g, (m) => store.mask(m));
    text = text.replace(/\b\d+(?:[.,:/-]\d+)*(?:%|px|rem|em|pt|mb|gb|kb|tb|ms|kg|km|cm|mm|hr|hrs|min)?\b/gi, (m) =>
      store.mask(m)
    );
  }

  return text;
}

interface PhraseRule {
  re: RegExp;
  replace: string;
  modes?: 'all' | 'tight' | 'plain' | 'casual' | 'formal';
}

// High-value phrase-level editorial rules (ordered longest/most specific first)
const PHRASE_RULES: PhraseRule[] = [
  // Bloated AI-isms & throat-clearing lead-ins
  { re: /\bin today['’]s rapidly evolving digital landscape,?\s*/gi, replace: '' },
  { re: /\bin today['’]s fast-paced world,?\s*/gi, replace: 'today, ' },
  { re: /\bin today['’]s modern world,?\s*/gi, replace: 'today, ' },
  { re: /\bin this day and age,?\s*/gi, replace: 'today, ' },
  { re: /\bit is important to note that\s+/gi, replace: '' },
  { re: /\bit is worth noting that\s+/gi, replace: '' },
  { re: /\bit is worth mentioning that\s+/gi, replace: '' },
  { re: /\bit should be noted that\s+/gi, replace: '' },
  { re: /\bit goes without saying that\s+/gi, replace: '' },
  { re: /\bneedless to say,?\s*/gi, replace: '' },
  { re: /\bas a matter of fact,?\s*/gi, replace: '' },
  { re: /\bfirst and foremost,?\s*/gi, replace: 'first, ' },
  { re: /\blast but not least,?\s*/gi, replace: 'finally, ' },
  { re: /\bat the end of the day,?\s*/gi, replace: 'ultimately, ' },
  { re: /\bwhen all is said and done,?\s*/gi, replace: 'in practice, ' },
  { re: /\ball things considered,?\s*/gi, replace: 'overall, ' },
  { re: /\bin the grand scheme of things,?\s*/gi, replace: 'overall, ' },
  { re: /\bit is crucial to remember that\s+/gi, replace: '' },
  { re: /\bplays a crucial role in ensuring that\s+/gi, replace: 'helps make sure ' },
  { re: /\bplays a vital role in\s+/gi, replace: 'directly supports ' },
  { re: /\bplays a crucial role in\s+/gi, replace: 'directly supports ' },
  { re: /\bplays an important role in\s+/gi, replace: 'matters for ' },
  { re: /\bplays a significant role in\s+/gi, replace: 'shapes ' },
  { re: /\bplays a key role in\s+/gi, replace: 'drives ' },
  { re: /\bin the realm of\s+/gi, replace: 'in ' },
  { re: /\ba wide range of\s+/gi, replace: 'many ' },
  { re: /\ba wide variety of\s+/gi, replace: 'many ' },
  { re: /\ba testament to\s+/gi, replace: 'clear evidence of ' },
  { re: /\bdelve(?:s|d)? into\s+/gi, replace: 'explore ' },
  { re: /\bdelving into\s+/gi, replace: 'exploring ' },
  { re: /\bembark(?:s|ed)? on a journey to\s+/gi, replace: 'begin to ' },

  // Wordy functional phrases -> natural direct English
  { re: /\bdue to the fact that\s+/gi, replace: 'because ' },
  { re: /\bowing to the fact that\s+/gi, replace: 'because ' },
  { re: /\bin spite of the fact that\s+/gi, replace: 'although ' },
  { re: /\bdespite the fact that\s+/gi, replace: 'even though ' },
  { re: /\bfor the purpose of\s+/gi, replace: 'to ' },
  { re: /\bin order to\s+/gi, replace: 'to ' },
  { re: /\bso as to\s+/gi, replace: 'to ' },
  { re: /\bwith the aim of\s+/gi, replace: 'to ' },
  { re: /\bwith regard to\s+/gi, replace: 'regarding ' },
  { re: /\bwith respect to\s+/gi, replace: 'about ' },
  { re: /\bin relation to\s+/gi, replace: 'about ' },
  { re: /\bin the event that\s+/gi, replace: 'if ' },
  { re: /\bat this point in time\s+/gi, replace: 'right now ' },
  { re: /\bat the present time\s+/gi, replace: 'now ' },
  { re: /\bprior to\s+/gi, replace: 'before ' },
  { re: /\bsubsequent to\s+/gi, replace: 'after ' },
  { re: /\bon a daily basis\b/gi, replace: 'daily' },
  { re: /\bon a regular basis\b/gi, replace: 'regularly' },
  { re: /\bon a weekly basis\b/gi, replace: 'weekly' },
  { re: /\bin a timely manner\b/gi, replace: 'promptly' },
  { re: /\bin an efficient manner\b/gi, replace: 'efficiently' },
  { re: /\bin a seamless manner\b/gi, replace: 'smoothly' },
  { re: /\bthe implementation of\s+/gi, replace: 'using ' },
  { re: /\bthe utilization of\s+/gi, replace: 'using ' },
  { re: /\bthe adoption of\s+/gi, replace: 'adopting ' },
  { re: /\bthe reduction of\s+/gi, replace: 'reducing ' },
  { re: /\bthe development of\s+/gi, replace: 'building ' },
  { re: /\ba large number of\s+/gi, replace: 'many ' },
  { re: /\ba significant amount of\s+/gi, replace: 'considerable ' },
  { re: /\bthe vast majority of\s+/gi, replace: 'most ' },
  { re: /\bthe majority of\s+/gi, replace: 'most ' },
  { re: /\ba great deal of\s+/gi, replace: 'much ' },
  { re: /\bhas the ability to\s+/gi, replace: 'can ' },
  { re: /\bhave the ability to\s+/gi, replace: 'can ' },
  { re: /\bis able to\s+/gi, replace: 'can ' },
  { re: /\bare able to\s+/gi, replace: 'can ' },
  { re: /\bwas able to\s+/gi, replace: 'could ' },
  { re: /\bwere able to\s+/gi, replace: 'could ' },
  { re: /\btake into consideration\s+/gi, replace: 'consider ' },
  { re: /\bmake a decision\b/gi, replace: 'decide' },
  { re: /\bmake decisions\b/gi, replace: 'decide' },
  { re: /\bconduct an analysis of\s+/gi, replace: 'analyze ' },
  { re: /\bperform an analysis of\s+/gi, replace: 'analyze ' },
  { re: /\bconduct a review of\s+/gi, replace: 'review ' },
  { re: /\bperform a review of\s+/gi, replace: 'review ' },
  { re: /\bprovide assistance to\s+/gi, replace: 'help ' },
  { re: /\bprovide assistance\b/gi, replace: 'help' },
  { re: /\boffer assistance\b/gi, replace: 'help' },
  { re: /\bgain an understanding of\s+/gi, replace: 'understand ' },
  { re: /\breach a conclusion\b/gi, replace: 'conclude' },
  { re: /\bcome to a conclusion\b/gi, replace: 'conclude' },
  { re: /\bgive consideration to\s+/gi, replace: 'consider ' },
  { re: /\bmake improvements to\s+/gi, replace: 'improve ' },
  { re: /\boverall operational efficiency\b/gi, replace: 'day-to-day efficiency' },
  { re: /\boperational efficiency\b/gi, replace: 'efficiency' },
  { re: /\bcollaborate effectively across various departments\b/gi, replace: 'work smoothly across teams' },
  { re: /\bacross various departments\b/gi, replace: 'across teams' },
  { re: /\bboth stakeholders and end users\b/gi, replace: 'teams and users alike' },
  { re: /\bstreamlined workflows\b/gi, replace: 'simpler workflows' },
  { re: /\binnovative tools\b/gi, replace: 'practical tools' },
  { re: /\binnovative solutions\b/gi, replace: 'practical solutions' },
  { re: /\bcutting-edge\b/gi, replace: 'modern' },
  { re: /\bstate-of-the-art\b/gi, replace: 'modern' },
  { re: /\bgame-changing\b/gi, replace: 'high-impact' },
  { re: /\bin conclusion,?\s*/gi, replace: 'overall, ' },
  { re: /\bto summarize,?\s*/gi, replace: 'in short, ' },
  { re: /\bin summary,?\s*/gi, replace: 'in short, ' },
  { re: /\bultimately facilitates\b/gi, replace: 'leads to' },
  { re: /\bfacilitates better outcomes\b/gi, replace: 'improves outcomes' },
  { re: /\bfacilitate\b/gi, replace: 'support', modes: 'all' },
  { re: /\bfacilitates\b/gi, replace: 'supports', modes: 'all' },
  { re: /\butilize\b/gi, replace: 'use', modes: 'all' },
  { re: /\butilizes\b/gi, replace: 'uses', modes: 'all' },
  { re: /\butilizing\b/gi, replace: 'using', modes: 'all' },
  { re: /\butilized\b/gi, replace: 'used', modes: 'all' },
  { re: /\bleverage\b/gi, replace: 'use', modes: 'all' },
  { re: /\bleverages\b/gi, replace: 'uses', modes: 'all' },
  { re: /\bleveraging\b/gi, replace: 'using', modes: 'all' },
  { re: /\bcommence\b/gi, replace: 'start', modes: 'plain' },
  { re: /\bcommenced\b/gi, replace: 'started', modes: 'plain' },
  { re: /\bascertain\b/gi, replace: 'confirm', modes: 'plain' },
  { re: /\bendeavor\b/gi, replace: 'try', modes: 'plain' },
  { re: /\bapproximately\b/gi, replace: 'about', modes: 'plain' },
  { re: /\bsubsequently\b/gi, replace: 'then', modes: 'plain' },
  { re: /\bobtain\b/gi, replace: 'get', modes: 'plain' },
  { re: /\bpurchase\b/gi, replace: 'buy', modes: 'casual' },
  { re: /\bassist\b/gi, replace: 'help', modes: 'casual' },
  { re: /\bnumerous\b/gi, replace: 'many', modes: 'plain' },
  { re: /\badditional\b/gi, replace: 'extra', modes: 'casual' },
  { re: /\bensure\b/gi, replace: 'make sure', modes: 'casual' },
  { re: /\bregarding\b/gi, replace: 'about', modes: 'casual' },
  { re: /\bdemonstrate\b/gi, replace: 'show', modes: 'plain' },
  { re: /\bdemonstrates\b/gi, replace: 'shows', modes: 'plain' },
  { re: /\boptimize\b/gi, replace: 'improve', modes: 'plain' },
  { re: /\boptimizing\b/gi, replace: 'improving', modes: 'plain' },
  { re: /\bfurthermore,?\s+/gi, replace: 'Also, ', modes: 'casual' },
  { re: /\bmoreover,?\s+/gi, replace: 'On top of that, ', modes: 'casual' },
  { re: /\bhowever,?\s+/gi, replace: 'Still, ', modes: 'casual' },
  { re: /\btherefore,?\s+/gi, replace: 'So ', modes: 'casual' },
  { re: /\bconsequently,?\s+/gi, replace: 'As a result, ', modes: 'plain' },
  { re: /\bnevertheless,?\s+/gi, replace: 'Even so, ', modes: 'plain' },

  // Tightening & conciseness rules
  { re: /\breally\s+(?=[a-z])/gi, replace: '', modes: 'tight' },
  { re: /\bvery\s+(?=[a-z])/gi, replace: '', modes: 'tight' },
  { re: /\bbasically,?\s*/gi, replace: '', modes: 'tight' },
  { re: /\bactually,?\s*/gi, replace: '', modes: 'tight' },
  { re: /\bkind of\s+/gi, replace: '', modes: 'tight' },
  { re: /\bsort of\s+/gi, replace: '', modes: 'tight' },
  { re: /\bsimply\s+(?=[a-z])/gi, replace: '', modes: 'tight' },
  { re: /\bcompletely\s+(?=different|new|changed|eliminat)/gi, replace: '', modes: 'tight' },
  { re: /\beffectively\s+(?=reduce|improve|manage|solve|handle)/gi, replace: '', modes: 'tight' },
  { re: /\bthat are\s+/gi, replace: '', modes: 'tight' },
  { re: /\bit is essential to\s+/gi, replace: 'be sure to ', modes: 'plain' },
  { re: /\borganizations must\s+/gi, replace: 'teams should ', modes: 'casual' },
];

// Elevate phrasing gently for formal / academic / elevated vocabulary modes
const ELEVATE_RULES: Array<[RegExp, string]> = [
  [/\bget\b/gi, 'obtain'],
  [/\bshow\b/gi, 'demonstrate'],
  [/\bshows\b/gi, 'demonstrates'],
  [/\buse\b/gi, 'apply'],
  [/\bbig\b/gi, 'substantial'],
  [/\bhelp\b/gi, 'support'],
  [/\bmake sure\b/gi, 'ensure'],
  [/\bfix\b/gi, 'resolve'],
  [/\blook into\b/gi, 'examine'],
  [/\bfind out\b/gi, 'determine'],
  [/\bso\s+/gi, 'therefore, '],
  [/\bbut\s+/gi, 'however, '],
];

const CONTRACTIONS_TO_SHORT: Array<[RegExp, string]> = [
  [/\bdo not\b/gi, "don't"],
  [/\bdoes not\b/gi, "doesn't"],
  [/\bdid not\b/gi, "didn't"],
  [/\bcannot\b/gi, "can't"],
  [/\bwill not\b/gi, "won't"],
  [/\bwould not\b/gi, "wouldn't"],
  [/\bshould not\b/gi, "shouldn't"],
  [/\bcould not\b/gi, "couldn't"],
  [/\bis not\b/gi, "isn't"],
  [/\bare not\b/gi, "aren't"],
  [/\bwas not\b/gi, "wasn't"],
  [/\bwere not\b/gi, "weren't"],
  [/\bhave not\b/gi, "haven't"],
  [/\bhas not\b/gi, "hasn't"],
  [/\bhad not\b/gi, "hadn't"],
  [/\bit is\b/gi, "it's"],
  [/\bthat is\b/gi, "that's"],
  [/\bwe are\b/gi, "we're"],
  [/\bthey are\b/gi, "they're"],
  [/\byou are\b/gi, "you're"],
  [/\bwe have\b/gi, "we've"],
  [/\bthey have\b/gi, "they've"],
  [/\byou will\b/gi, "you'll"],
  [/\bwe will\b/gi, "we'll"],
];

const CONTRACTIONS_TO_FULL: Array<[RegExp, string]> = [
  [/\bdon['’]t\b/gi, 'do not'],
  [/\bdoesn['’]t\b/gi, 'does not'],
  [/\bdidn['’]t\b/gi, 'did not'],
  [/\bcan['’]t\b/gi, 'cannot'],
  [/\bwon['’]t\b/gi, 'will not'],
  [/\bwouldn['’]t\b/gi, 'would not'],
  [/\bshouldn['’]t\b/gi, 'should not'],
  [/\bcouldn['’]t\b/gi, 'could not'],
  [/\bisn['’]t\b/gi, 'is not'],
  [/\baren['’]t\b/gi, 'are not'],
  [/\bwasn['’]t\b/gi, 'was not'],
  [/\bweren['’]t\b/gi, 'were not'],
  [/\bhaven['’]t\b/gi, 'have not'],
  [/\bhasn['’]t\b/gi, 'has not'],
  [/\bhadn['’]t\b/gi, 'had not'],
  [/\bit['’]s\b/gi, 'it is'],
  [/\bthat['’]s\b/gi, 'that is'],
  [/\bwe['’]re\b/gi, 'we are'],
  [/\bthey['’]re\b/gi, 'they are'],
  [/\byou['’]re\b/gi, 'you are'],
  [/\bwe['’]ve\b/gi, 'we have'],
  [/\bthey['’]ve\b/gi, 'they have'],
  [/\byou['’]ll\b/gi, 'you will'],
  [/\bwe['’]ll\b/gi, 'we will'],
];

const TRANSITION_ALTERNATIVES: Record<string, string[]> = {
  furthermore: ['Beyond that,', 'In addition,', 'What matters too,', 'At the same time,'],
  moreover: ['Also,', 'Equally important,', 'Beyond that,', 'Alongside this,'],
  additionally: ['Also,', 'Alongside that,', 'Equally,', 'Next,'],
  however: ['Still,', 'Even so,', 'Yet,', 'On the other hand,'],
  therefore: ['As a result,', 'For that reason,', 'Accordingly,', 'In turn,'],
  overall: ['Taken together,', 'In short,', 'All in all,', 'Broadly speaking,'],
  finally: ['To close,', 'Lastly,', 'Looking ahead,', 'In the end,'],
};

interface ResolvedStyle {
  useContractions: boolean;
  expandContractions: boolean;
  tighten: boolean;
  plainWords: boolean;
  casualWords: boolean;
  elevateWords: boolean;
  splitLongAt: number | null;
  mergeShortMax: number | null;
  diversifyOpeners: boolean;
  friendlyLead: boolean;
}

function resolveStyle(controls: HumanizerControls, contextHint?: 'text' | 'pdf_block'): ResolvedStyle {
  const m = controls.mode;
  const instr = (controls.customInstruction || '').toLowerCase();

  const isCasualMode = m === 'conversational' || m === 'friendly_approachable';
  const isFormalMode = m === 'formal' || m === 'academic_clarity' || m === 'business_communication' || m === 'technical_writing';
  const isTightMode = m === 'concise_writing' || m === 'professional' || m === 'business_communication' || m === 'technical_writing';
  const isPlainMode = m === 'simple_english' || m === 'natural_fluent' || isCasualMode;

  let useContractions =
    (isCasualMode || (m === 'natural_fluent' && controls.formality !== 'very_formal' && controls.formality !== 'formal')) &&
    controls.formality !== 'very_formal';
  let expandContractions = isFormalMode || controls.formality === 'formal' || controls.formality === 'very_formal';
  let tighten = isTightMode || controls.outputLength === 'shorter' || controls.paragraphStructure === 'tighten';
  let plainWords = isPlainMode || controls.readability === 'simple' || controls.vocabularyLevel === 'everyday';
  let casualWords = isCasualMode || controls.formality === 'casual' || controls.targetTone === 'warm';
  let elevateWords =
    (m === 'academic_clarity' || m === 'formal' || controls.vocabularyLevel === 'elevated' || controls.formality === 'very_formal') &&
    !casualWords &&
    !plainWords;

  let splitLongAt: number | null = null;
  if (m === 'simple_english' || controls.sentenceComplexity === 'short' || controls.readability === 'simple') {
    splitLongAt = 20;
  } else if (m === 'conversational' || m === 'friendly_approachable' || m === 'concise_writing' || m === 'natural_fluent') {
    splitLongAt = 27;
  }

  let mergeShortMax: number | null = null;
  if (
    contextHint !== 'pdf_block' &&
    (m === 'detailed_writing' || m === 'academic_clarity' || m === 'creative_writing' || controls.sentenceComplexity === 'complex' || controls.paragraphStructure === 'smooth_flow')
  ) {
    mergeShortMax = 11;
  }

  // Apply explicit customInstruction keywords
  if (/no contraction|without contraction|avoid contraction|formal/i.test(instr)) {
    useContractions = false;
    expandContractions = true;
  }
  if (/contraction|casual|friendly|warm|conversational/i.test(instr)) {
    useContractions = true;
    expandContractions = false;
    casualWords = true;
  }
  if (/shorter|concise|brief|tight|cut fluff|trim/i.test(instr)) {
    tighten = true;
    splitLongAt = splitLongAt ? Math.min(splitLongAt, 22) : 24;
  }
  if (/simple|plain|easy to read|readable/i.test(instr)) {
    plainWords = true;
    splitLongAt = splitLongAt ? Math.min(splitLongAt, 21) : 22;
  }
  if (/professional|business|executive/i.test(instr)) {
    tighten = true;
    useContractions = false;
    expandContractions = true;
  }

  if (useContractions) expandContractions = false;

  return {
    useContractions,
    expandContractions,
    tighten,
    plainWords,
    casualWords,
    elevateWords,
    splitLongAt,
    mergeShortMax,
    diversifyOpeners: true,
    friendlyLead: m === 'friendly_approachable',
  };
}

function splitSentences(paragraph: string): string[] {
  const matches = paragraph.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g);
  if (!matches) return [paragraph.trim()].filter(Boolean);
  return matches.map((s) => s.trim()).filter(Boolean);
}

function countWords(s: string): number {
  const t = s.trim();
  return t ? t.split(/\s+/).length : 0;
}

function capitalizeFirst(s: string): string {
  const idx = s.search(/[A-Za-z]/);
  if (idx === -1) return s;
  return s.slice(0, idx) + s[idx].toUpperCase() + s.slice(idx + 1);
}

function lowerFirst(s: string): string {
  const trimmed = s.trim();
  if (!trimmed) return trimmed;
  // Don't lowercase acronyms or protected placeholders or "I"
  if (/^(@@AAHOLD|I\b|[A-Z]{2,})/.test(trimmed)) return trimmed;
  return trimmed[0].toLowerCase() + trimmed.slice(1);
}

function splitLongSentence(sentence: string, threshold: number): string[] {
  if (countWords(sentence) <= threshold) return [sentence];
  const pivots = ['; ', ', and ', ', but ', ', while ', ', which '];
  for (const pivot of pivots) {
    const idx = sentence.indexOf(pivot, Math.floor(sentence.length * 0.3));
    if (idx === -1 || idx > sentence.length * 0.8) continue;
    const left = sentence.slice(0, idx).trim().replace(/[,;]+$/, '');
    let right = sentence.slice(idx + pivot.length).trim();
    if (countWords(left) < 6 || countWords(right) < 5) continue;
    if (pivot === ', which ') {
      right = `This ${right}`;
    } else if (pivot === ', but ') {
      right = `However, ${right}`;
    } else if (pivot === ', while ') {
      right = `At the same time, ${right}`;
    }
    return [`${left}.`, capitalizeFirst(right)];
  }
  return [sentence];
}

function mergeShortSentences(sentences: string[], maxShortWords: number): string[] {
  if (sentences.length < 2) return sentences;
  const out: string[] = [];
  let i = 0;
  while (i < sentences.length) {
    const cur = sentences[i];
    const next = sentences[i + 1];
    if (
      next &&
      countWords(cur) <= maxShortWords &&
      countWords(next) <= maxShortWords &&
      /[.]$/.test(cur) &&
      !/^[-*•\d]/.test(next) &&
      !/^(However|Therefore|Finally|Overall|Also|Still|In short),/i.test(next)
    ) {
      const base = cur.replace(/\.$/, '').trim();
      out.push(`${base}, and ${lowerFirst(next)}`);
      i += 2;
      continue;
    }
    out.push(cur);
    i += 1;
  }
  return out;
}

function polishPunctuation(text: string): string {
  let out = text;
  out = out.replace(/[ \t]{2,}/g, ' ');
  out = out.replace(/\s+([,.;:!?])/g, '$1');
  out = out.replace(/,\s*,+/g, ',');
  out = out.replace(/\.\s*\.{1,2}(?!\.)/g, '.');
  out = out.replace(/^[,;:]+\s*/, '');
  out = out.replace(/([.!?]\s+)([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
  out = out.trim();
  return out ? capitalizeFirst(out) : out;
}

function transformParagraphProse(
  raw: string,
  controls: HumanizerControls,
  contextHint: 'text' | 'pdf_block' | undefined,
  seenOpeners: Map<string, number>
): string {
  if (!raw.trim()) return raw;
  const store = createMaskStore();
  let text = protectSpans(raw, store, controls);
  const style = resolveStyle(controls, contextHint);

  // 1) Phrase-level de-cliché, nominalization cleanup, and editorial simplification
  for (const rule of PHRASE_RULES) {
    const mode = rule.modes || 'all';
    if (mode === 'tight' && !style.tighten) continue;
    if (mode === 'plain' && !style.plainWords) continue;
    if (mode === 'casual' && !style.casualWords) continue;
    if (mode === 'formal' && !style.elevateWords) continue;
    text = text.replace(rule.re, (m) => matchCase(m, rule.replace));
  }

  // 2) Elevated register adjustments (skip in PDF blocks to protect exact meaning/length)
  if (style.elevateWords && contextHint !== 'pdf_block') {
    for (const [re, repl] of ELEVATE_RULES) {
      text = text.replace(re, (m) => matchCase(m, repl));
    }
  }

  // 3) Contraction calibration
  if (style.useContractions) {
    for (const [re, repl] of CONTRACTIONS_TO_SHORT) {
      text = text.replace(re, (m) => matchCase(m, repl));
    }
  } else if (style.expandContractions) {
    for (const [re, repl] of CONTRACTIONS_TO_FULL) {
      text = text.replace(re, (m) => matchCase(m, repl));
    }
  }

  // 4) Sentence-level rhythm & transition diversification
  let sentences = splitSentences(text);

  if (style.splitLongAt) {
    const expanded: string[] = [];
    for (const s of sentences) {
      expanded.push(...splitLongSentence(s, style.splitLongAt));
    }
    sentences = expanded;
  }

  if (style.mergeShortMax) {
    sentences = mergeShortSentences(sentences, style.mergeShortMax);
  }

  if (style.diversifyOpeners) {
    sentences = sentences.map((s) => {
      const m = s.match(/^(Furthermore|Moreover|Additionally|However|Therefore|Overall|Finally),?\s+/i);
      if (!m) return s;
      const key = m[1].toLowerCase();
      const count = seenOpeners.get(key) || 0;
      seenOpeners.set(key, count + 1);
      if (count === 0 && style.plainWords) {
        // Soften robotic first transition subtly
        const alts = TRANSITION_ALTERNATIVES[key];
        if (alts) {
          return `${alts[0]} ${lowerFirst(s.slice(m[0].length))}`;
        }
      }
      if (count >= 1) {
        const alts = TRANSITION_ALTERNATIVES[key];
        if (alts) {
          const picked = alts[count % alts.length];
          return `${picked} ${lowerFirst(s.slice(m[0].length))}`;
        }
      }
      return s;
    });
  }

  // Remove accidental consecutive duplicate words ("the the")
  let joined = sentences.map((s) => polishPunctuation(s)).join(' ');
  joined = joined.replace(/\b([A-Za-z]+)\s+\1\b/gi, '$1');

  // Optional warm lead-in polish for friendly mode on multi-sentence text blocks
  if (style.friendlyLead && contextHint !== 'pdf_block' && countWords(joined) >= 18) {
    joined = joined.replace(/\bmust\b/gi, (m) => matchCase(m, 'should'));
    joined = joined.replace(/\brequired to\b/gi, (m) => matchCase(m, 'expected to'));
  }

  // Restore protected spans verbatim
  joined = store.restore(joined);
  return polishPunctuation(joined);
}

export function runBuiltInFreeHumanizer(
  input: string,
  controls: HumanizerControls,
  contextHint?: 'text' | 'pdf_block'
): string {
  const normalized = input.replace(/\r\n/g, '\n');
  if (!normalized.trim()) return '';

  const seenOpeners = new Map<string, number>();
  const paragraphs = normalized.split(/\n{2,}/);

  const outParagraphs = paragraphs.map((para) => {
    const lines = para.split('\n');
    const transformedLines = lines.map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Preserve Markdown headings verbatim when requested
      const headingMatch = line.match(/^(\s*#{1,6}\s+)(.+)$/);
      if (headingMatch) {
        if (controls.preserveHeadings) return line;
        return `${headingMatch[1]}${transformParagraphProse(headingMatch[2], controls, contextHint, seenOpeners)}`;
      }

      // Preserve bullet list prefixes verbatim when requested
      const bulletMatch = line.match(/^(\s*(?:[-*•◦▪‣–—])\s+)(.+)$/);
      if (bulletMatch && controls.preserveBullets) {
        return `${bulletMatch[1]}${transformParagraphProse(bulletMatch[2], controls, contextHint, seenOpeners)}`;
      }

      // Preserve numbered list prefixes verbatim when requested
      const numMatch = line.match(/^(\s*\d+[.)]\s+)(.+)$/);
      if (numMatch && controls.preserveNumberedLists) {
        return `${numMatch[1]}${transformParagraphProse(numMatch[2], controls, contextHint, seenOpeners)}`;
      }

      return transformParagraphProse(line, controls, contextHint, seenOpeners);
    });
    return transformedLines.join('\n');
  });

  // Respect paragraphStructure option lightly
  if (controls.paragraphStructure === 'tighten' && outParagraphs.length > 1) {
    return outParagraphs.filter((p) => p.trim()).join('\n\n');
  }
  return outParagraphs.join('\n\n').trim();
}

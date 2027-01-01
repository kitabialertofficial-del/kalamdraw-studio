import { containsDevanagari } from '../services/fonts';
import type {
  AlignmentMismatchItem,
  AudioSegmentInput,
  CharacterActionPose,
  CharacterRegistryEntry,
  EnvironmentSceneId,
  HybridAnimationStyle,
  ScriptAudioAlignmentResult,
  StoryboardLineDraft,
  VoiceoverInput,
  WorkflowInputMode,
} from '../types/storyboard';

const ENGLISH_NON_NAME_STARTERS = new Set([
  'the', 'a', 'an', 'one', 'some', 'many', 'every', 'each', 'all', 'both',
  'early', 'late', 'soon', 'then', 'next', 'after', 'before', 'later', 'now',
  'today', 'yesterday', 'tomorrow', 'always', 'never', 'sometimes', 'suddenly',
  'meanwhile', 'finally', 'first', 'second', 'third', 'here', 'there', 'this',
  'that', 'these', 'those', 'when', 'while', 'where', 'if', 'as', 'in', 'on',
  'at', 'by', 'for', 'from', 'with', 'without', 'during', 'inside', 'outside',
  'he', 'him', 'his', 'she', 'her', 'hers', 'they', 'them', 'their', 'we', 'our', 'you', 'your', 'it', 'its',
  'morning', 'evening', 'night', 'afternoon', 'sun', 'sunlight', 'water', 'rain',
  'clouds', 'cloud', 'earth', 'nature', 'school', 'classroom', 'home', 'house',
  'bedroom', 'office', 'business', 'finance', 'money', 'savings', 'profit', 'growth',
  'science', 'technology', 'education', 'books', 'book', 'trees', 'tree', 'birds',
  'stay', 'keep', 'track', 'learn', 'start', 'make', 'build', 'create', 'open',
  'people', 'everyone', 'someone', 'anyone', 'students', 'children', 'modern',
]);

const FEMALE_HINT_NAMES = new Set([
  'priya', 'maya', 'ananya', 'neha', 'sita', 'rita', 'gita', 'radha', 'kavita',
  'pooja', 'meera', 'sarah', 'emma', 'olivia', 'lisa', 'girl', 'sister', 'daughter',
  'mother', 'mom', 'woman', 'lady', 'she', 'her', 'प्रिया', 'माया', 'सीता', 'गीता',
  'नेहा', 'अनीता', 'लड़की', 'बेटी', 'बहन', 'छात्रा', 'माँ', 'महिला',
]);

const ROLE_CHARACTER_MAP: Array<{
  pattern: RegExp;
  displayName: string;
  archetype: CharacterRegistryEntry['archetype'];
  accessory?: CharacterRegistryEntry['accessory'];
}> = [
  { pattern: /\b(doctor|physician)\b|डॉक्टर|चिकित्सक/i, displayName: 'Doctor', archetype: 'doctor', accessory: 'stethoscope' },
  { pattern: /\b(teacher|professor|mentor|guru)\b|शिक्षक|अध्यापक|गुरु/i, displayName: 'Teacher', archetype: 'teacher', accessory: 'glasses' },
  { pattern: /\b(farmer|villager)\b|किसान/i, displayName: 'Farmer', archetype: 'farmer', accessory: 'none' },
  { pattern: /\b(boy|schoolboy|son)\b|लड़का|बेटा/i, displayName: 'Boy', archetype: 'boy', accessory: 'backpack' },
  { pattern: /\b(girl|schoolgirl|daughter)\b|लड़की|बेटी|बहन/i, displayName: 'Girl', archetype: 'girl', accessory: 'backpack' },
  { pattern: /\b(student|learner|kid|child)\b|छात्र|विद्यार्थी|बच्चा/i, displayName: 'Student', archetype: 'boy', accessory: 'backpack' },
  { pattern: /\b(entrepreneur|founder|investor|manager|businessman|employee)\b|व्यापारी|निवेशक/i, displayName: 'Entrepreneur', archetype: 'adult-male', accessory: 'briefcase' },
  { pattern: /\b(scientist|researcher|engineer)\b|वैज्ञानिक|इंजीनियर/i, displayName: 'Scientist', archetype: 'adult-male', accessory: 'glasses' },
  { pattern: /\b(mother|mom)\b|माँ|माता/i, displayName: 'Mother', archetype: 'adult-female', accessory: 'none' },
  { pattern: /\b(father|dad)\b|पिता|पापा/i, displayName: 'Father', archetype: 'adult-male', accessory: 'none' },
];

const SHIRT_PALETTE = ['#2563eb', '#0284c7', '#16a34a', '#db2777', '#7c3aed', '#ea580c'];
const PANTS_PALETTE = ['#1e293b', '#334155', '#1e3a8a', '#3f3f46'];
const SKIN_PALETTE = ['#fed7aa', '#fde68a', '#f5cba7', '#fdba74'];

function hashName(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function splitStorySentences(scriptText: string): string[] {
  const normalized = scriptText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  const lines = normalized
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const out: string[] = [];
  for (const line of lines) {
    const cleaned = line.replace(/^(scene|दृश्य)\s*\d+\s*[:\-–]\s*/i, '').trim();
    if (!cleaned) continue;
    const parts = cleaned
      .split(/(?<=[।.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const p of parts) {
      out.push(p);
    }
  }
  return out.slice(0, 32);
}

export function estimateSentenceDuration(sentence: string): number {
  const words = sentence.trim().split(/\s+/).filter(Boolean).length;
  const isHindi = containsDevanagari(sentence);
  const wpm = isHindi ? 115 : 135;
  const base = (words / wpm) * 60 + 1.5;
  return Math.max(3.5, Math.min(20, Number(base.toFixed(1))));
}

function inferCharacterStyle(
  projectId: string,
  name: string,
  firstLineId: string,
  explicitArchetype?: CharacterRegistryEntry['archetype'],
  explicitAccessory?: CharacterRegistryEntry['accessory'],
  storyContext?: string
): CharacterRegistryEntry {
  const lower = name.toLowerCase();
  const h = hashName(`${projectId}:${lower}`);

  const looksFemale =
    explicitArchetype === 'girl' ||
    explicitArchetype === 'adult-female' ||
    FEMALE_HINT_NAMES.has(lower) ||
    /^(priya|maya|ananya|neha|sita|rita|sarah|meera|pooja|kavita)$/i.test(lower);

  const archetype: CharacterRegistryEntry['archetype'] =
    explicitArchetype ?? (looksFemale ? 'girl' : 'boy');

  let accessory: CharacterRegistryEntry['accessory'] = explicitAccessory ?? 'none';
  if (accessory === 'none' && storyContext) {
    if (/(school|classroom|bag|backpack|स्कूल|बस्ता|कक्षा|किताब)/i.test(storyContext)) {
      accessory = 'backpack';
    } else if (/(office|business|meeting|invest|startup|व्यापार)/i.test(storyContext)) {
      accessory = 'briefcase';
    }
  }

  return {
    id: `char-${projectId.slice(-6)}-${lower.replace(/[^a-z0-9\u0900-\u097F]+/g, '')}-${h % 1000}`,
    projectId,
    name,
    aliases: [lower],
    archetype,
    hairStyle:
      archetype === 'farmer'
        ? 'hat'
        : archetype === 'girl' || archetype === 'adult-female'
        ? 'ponytail'
        : archetype === 'teacher' || archetype === 'doctor'
        ? 'parted'
        : 'short-spiky',
    hairColor: '#1e293b',
    skinTone: SKIN_PALETTE[h % SKIN_PALETTE.length],
    shirtColor:
      archetype === 'doctor'
        ? '#f8fafc'
        : archetype === 'farmer'
        ? '#16a34a'
        : SHIRT_PALETTE[h % SHIRT_PALETTE.length],
    pantsColor: PANTS_PALETTE[h % PANTS_PALETTE.length],
    accessory,
    firstAppearanceLineId: firstLineId,
  };
}

function detectExplicitCharactersInSentence(sentence: string): Array<{
  name: string;
  archetype?: CharacterRegistryEntry['archetype'];
  accessory?: CharacterRegistryEntry['accessory'];
}> {
  const found: Array<{
    name: string;
    archetype?: CharacterRegistryEntry['archetype'];
    accessory?: CharacterRegistryEntry['accessory'];
  }> = [];
  const seen = new Set<string>();

  // 1. Check Devanagari proper names (e.g., रोहन, प्रिया, माया, राहुल, कबीर)
  const devanagariNames = sentence.match(/(?:रोहन|प्रिया|माया|राहुल|अमित|अमन|अर्जुन|सीता|गीता|नेहा|कबीर|आरव|विवेक|सुमन)/g);
  if (devanagariNames) {
    for (const dn of devanagariNames) {
      if (!seen.has(dn)) {
        seen.add(dn);
        found.push({ name: dn });
      }
    }
  }

  // 2. Check English proper names before verbs or mid-sentence capitalized names
  const englishWords = sentence.replace(/[.,!?;:"'()\[\]]+/g, ' ').split(/\s+/).filter(Boolean);
  for (let idx = 0; idx < englishWords.length; idx++) {
    const token = englishWords[idx];
    const cleanToken = token.replace(/['’]s$/i, '');
    if (!/^[A-Z][a-z]{2,18}$/.test(cleanToken)) continue;
    const lower = cleanToken.toLowerCase();
    if (ENGLISH_NON_NAME_STARTERS.has(lower)) continue;
    // Sentence-initial capitalized word is accepted if followed by a likely third-person verb or action word,
    // or if it's a known person name pattern
    const nextWord = (englishWords[idx + 1] ?? '').toLowerCase();
    const isLikelyVerbAfter =
      idx === 0
        ? /(s|es|ed|ing)$/.test(nextWord) ||
          /^(wakes|gets|picks|walks|goes|enters|runs|reads|writes|opens|closes|studies|learns|works|invests|saves|builds|creates|carries|drives|rides|starts|lives|wants|needs|sees|looks|takes|gives|helps|made|went|came|took|saw|had|has|is|was|will|can)$/i.test(
            nextWord
          )
        : true;
    if (isLikelyVerbAfter && !seen.has(lower)) {
      seen.add(lower);
      found.push({ name: cleanToken });
    }
  }

  // 3. Check role nouns if no proper name found yet (or as additional characters)
  for (const role of ROLE_CHARACTER_MAP) {
    if (role.pattern.test(sentence) && !seen.has(role.displayName.toLowerCase())) {
      // Avoid adding generic 'Boy' if a named boy is already detected in the same sentence
      if (
        (role.displayName === 'Boy' || role.displayName === 'Girl' || role.displayName === 'Student') &&
        found.length > 0
      ) {
        continue;
      }
      seen.add(role.displayName.toLowerCase());
      found.push({
        name: role.displayName,
        archetype: role.archetype,
        accessory: role.accessory,
      });
    }
  }

  return found;
}

function classifyMainAction(sentence: string): CharacterActionPose {
  const s = sentence.toLowerCase();
  if (/(wake\s*up|wakes\s*up|woke\s*up|awaken|out of bed|gets\s*up|alarm rings|उठता|उठी|जागता|जागी|बिस्तर से|नींद से)/i.test(s)) {
    return 'waking-up';
  }
  if (/(gets?\s*ready|getting\s*ready|dresses\s*up|wears?\s*uniform|brush(es)?\s*teeth|washes\s*face|mirror|comb|तैयार होता|तैयार होती|तैयार हो|नहाता|कपड़े पहन)/i.test(s)) {
    return 'getting-ready';
  }
  if (/(picks?\s*up.*bag|pick\s*up.*backpack|takes?\s*(his|her|the)?\s*school\s*bag|carries?\s*(his|her|the)?\s*bag|puts?\s*on.*backpack|packs?\s*bag|बस्ता|बैग\s*उठा|बैग\s*लेकर)/i.test(s)) {
    return 'picking-up-bag';
  }
  if (/(enters?|entering|walks?\s*into|steps?\s*into|comes?\s*into|arrives?\s*at.*class|classroom door|प्रवेश|अंदर जाता|कक्षा में आता|कक्षा में जाता|क्लासरूम में)/i.test(s)) {
    return 'entering-room';
  }
  if (/(bicycle|cycle|cycling|rides?\s*(a|his|her)?\s*bike|pedal|साइकिल)/i.test(s)) {
    return 'cycling';
  }
  if (/(walks?|walking|goes?\s*towards|going\s*towards|heads?\s*towards|heads?\s*to|goes?\s*to\s*school|strolls?|footsteps|पैदल|चलता|चलती|की ओर जाता|जा रहा|जा रही|स्कूल जाता)/i.test(s)) {
    return 'walking';
  }
  if (/(writes?\s*on\s*board|teaches|chalkboard|explains\s*on\s*board|पढ़ाते|बोर्ड पर लिख)/i.test(s)) {
    return 'writing-board';
  }
  if (/(reads?|reading|book|textbook|किताब|पुस्तक|पढ़ता|पढ़ती)/i.test(s)) {
    return 'reading-book';
  }
  if (/(stud(y|ies|ying)|classroom|lesson|learn(s|ing)?|homework|notebook|सीखता|सीखती|अध्ययन|नोट्स)/i.test(s)) {
    return 'sitting-studying';
  }
  if (/(chart|graph|profit|revenue|sales|budget|saving|savings|invest|finance|mutual fund|sip|growth|economy|bank|rupee|money|पैसा|बचत|निवेश|मुनाफा|चार्ट|व्यापार)/i.test(s)) {
    return 'presenting-chart';
  }
  if (/(laptop|computer|coding|software|program|ai|app|internet|desk work|लैपटॉप|कंप्यूटर|कोडिंग|सॉफ्टवेयर)/i.test(s)) {
    return 'working-laptop';
  }
  if (/(farm|crop|field|harvest|plow|seeds|किसान|खेत|फसल)/i.test(s)) {
    return 'farming';
  }
  if (/(doctor|patient|treat|clinic|hospital|medicine|checkup|डॉक्टर|मरीज|इलाज|अस्पताल)/i.test(s)) {
    return 'treating-patient';
  }
  if (/(win|won|trophy|award|celebrat|rocket|launch|success|achieved|goal|जीत|पुरस्कार|सफलता|रॉकेट)/i.test(s)) {
    return 'celebrating';
  }
  if (/(think|wonders?|idea|realize|decides?|plan|सोचता|विचार|उपाय|योजना)/i.test(s)) {
    return 'thinking';
  }
  return 'standing-talking';
}

function classifyLocationAndEnvironment(
  sentence: string,
  action: CharacterActionPose
): {
  location: string;
  environmentId: EnvironmentSceneId;
  timeOfDay: StoryboardLineDraft['timeOfDay'];
} {
  const s = sentence.toLowerCase();
  const timeOfDay: StoryboardLineDraft['timeOfDay'] =
    /(morning|sunrise|early|dawn|सुबह|सवेरे|प्रातः)/i.test(s)
      ? 'morning'
      : /(evening|sunset|शाम|संध्या)/i.test(s)
      ? 'evening'
      : /(night|dark|midnight|रात|रात्रि)/i.test(s)
      ? 'night'
      : /(day|noon|afternoon|दिन|दोपहर)/i.test(s)
      ? 'day'
      : 'unspecified';

  if (action === 'waking-up' || /(bedroom|bed|pillow|blanket|शयनकक्ष|बिस्तर|तकिया)/i.test(s)) {
    return {
      location: timeOfDay === 'morning' ? 'Bedroom (Early Morning)' : 'Bedroom',
      environmentId: 'bedroom-morning',
      timeOfDay,
    };
  }
  if (action === 'getting-ready' || /(mirror|dressing|bathroom|uniform|आईना|तैयार)/i.test(s)) {
    return {
      location: 'Home (Dressing Area)',
      environmentId: 'dressing-mirror',
      timeOfDay,
    };
  }
  if (action === 'picking-up-bag' || /(hallway|front door|shelf|बस्ता)/i.test(s)) {
    return {
      location: 'Home Hallway / Living Room',
      environmentId: 'home-hallway',
      timeOfDay,
    };
  }
  if (
    action === 'entering-room' &&
    /(classroom|class|desk|blackboard|lecture|कक्षा|क्लासरूम)/i.test(s)
  ) {
    return {
      location: 'School Classroom',
      environmentId: 'classroom-interior',
      timeOfDay,
    };
  }
  if (/(classroom|blackboard|chalkboard|desks|कक्षा)/i.test(s)) {
    return {
      location: 'School Classroom',
      environmentId: 'classroom-interior',
      timeOfDay,
    };
  }
  if (action === 'walking' || action === 'cycling' || /(road|street|path|towards school|सड़क|रास्ता)/i.test(s)) {
    return {
      location: /(school|स्कूल|विद्यालय)/i.test(s) ? 'Road towards School' : 'Outdoor Road / Street',
      environmentId: 'road-street',
      timeOfDay,
    };
  }
  if (/(school|campus|college|स्कूल|विद्यालय)/i.test(s)) {
    return {
      location: 'School Campus',
      environmentId: 'school-exterior',
      timeOfDay,
    };
  }
  if (action === 'presenting-chart' || /(bank|finance|money|saving|investment|profit|market|व्यापार|बचत|निवेश|पैसा)/i.test(s)) {
    return {
      location: 'Finance & Strategy Board',
      environmentId: 'finance-board',
      timeOfDay,
    };
  }
  if (action === 'working-laptop' || /(office|desk|company|workplace|दफ्तर|ऑफिस)/i.test(s)) {
    return {
      location: 'Modern Workspace / Desk',
      environmentId: 'office-workspace',
      timeOfDay,
    };
  }
  if (/(ocean|water cycle|vapor|evaporation|rain|clouds|atom|science|physics|chemistry|lab|experiment|विज्ञान|बारिश|समुद्र|बादल|प्रयोग)/i.test(s)) {
    return {
      location: 'Science & Nature Diagram',
      environmentId: 'science-lab',
      timeOfDay,
    };
  }
  if (action === 'farming' || /(farm|village|crop|खेत|गांव|फसल)/i.test(s)) {
    return {
      location: 'Green Farm & Village',
      environmentId: 'farm-field',
      timeOfDay,
    };
  }
  if (action === 'treating-patient' || /(hospital|clinic|medical|अस्पताल)/i.test(s)) {
    return {
      location: 'Medical Clinic / Hospital',
      environmentId: 'hospital-clinic',
      timeOfDay,
    };
  }
  if (action === 'celebrating' || /(award|trophy|stage|startup launch|सफलता|मंच)/i.test(s)) {
    return {
      location: 'Achievement Stage',
      environmentId: 'stage-award',
      timeOfDay,
    };
  }
  if (/(tree|park|forest|garden|nature|पेड़|प्रकृति|बगीचा)/i.test(s)) {
    return {
      location: 'Green Park / Outdoors',
      environmentId: 'nature-park',
      timeOfDay,
    };
  }
  if (/(home|house|room|घर|मकान)/i.test(s)) {
    return {
      location: 'Home Study Room',
      environmentId: 'home-study',
      timeOfDay,
    };
  }
  return {
    location: 'Clean Whiteboard Concept Stage',
    environmentId: 'none',
    timeOfDay,
  };
}

const OBJECT_EXTRACTION_RULES: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /(wake\s*up|wakes\s*up|bed|बिस्तर|उठता)/i, label: 'bed' },
  { pattern: /(wake\s*up|wakes\s*up|pillow|तकिया)/i, label: 'pillow' },
  { pattern: /(morning|sunrise|window|सुबह|खिड़की|सूरज)/i, label: 'window' },
  { pattern: /(morning|sunrise|sun|धूप|सूरज)/i, label: 'morning sun' },
  { pattern: /(alarm|clock|watch|time|घड़ी|समय)/i, label: 'clock' },
  { pattern: /(gets?\s*ready|getting\s*ready|mirror|comb|आईना|तैयार)/i, label: 'mirror' },
  { pattern: /(uniform|clothes|shirt|कपड़े)/i, label: 'uniform' },
  { pattern: /(bag|backpack|school\s*bag|बस्ता|बैग)/i, label: 'school bag' },
  { pattern: /(bicycle|cycle|bike|साइकिल)/i, label: 'bicycle' },
  { pattern: /(road|street|path|सड़क|रास्ता)/i, label: 'road' },
  { pattern: /(school|campus|विद्यालय|स्कूल)/i, label: 'school building' },
  { pattern: /(enters?|classroom\s*door|doorway|दरवाजा|प्रवेश)/i, label: 'classroom door' },
  { pattern: /(classroom|desk|bench|कक्षा)/i, label: 'classroom desks' },
  { pattern: /(classroom|chalkboard|blackboard|बोर्ड)/i, label: 'chalkboard' },
  { pattern: /(book|books|textbook|read|education|knowledge|किताब|पुस्तक|शिक्षा|ज्ञान|पढ़ाई)/i, label: 'book' },
  { pattern: /(notebook|homework|copy|नोटबुक|कॉपी)/i, label: 'notebook' },
  { pattern: /(pen|pencil|write|कलम|पेंसिल)/i, label: 'pen' },
  { pattern: /(laptop|computer|coding|ai|लैपटॉप|कंप्यूटर)/i, label: 'laptop' },
  { pattern: /(phone|mobile|smartphone|app|मोबाइल|फोन)/i, label: 'smartphone' },
  { pattern: /(chart|graph|growth|analytics|चार्ट|ग्राफ)/i, label: 'bar chart' },
  { pattern: /(money|rupee|saving|savings|invest|profit|bank|पैसा|बचत|निवेश)/i, label: 'coins & rupee' },
  { pattern: /(rocket|launch|startup|रॉकेट)/i, label: 'rocket' },
  { pattern: /(trophy|award|prize|win|जीत|पुरस्कार|ट्रॉफी)/i, label: 'trophy' },
  { pattern: /(tree|trees|plant|nature|forest|पेड़|पौधा)/i, label: 'trees' },
  { pattern: /(water|ocean|rain|vapor|cloud|clouds|पानी|समुद्र|बारिश|बादल)/i, label: 'clouds & water cycle' },
  { pattern: /(atom|science|experiment|chemistry|physics|विज्ञान|अणु)/i, label: 'science atom' },
  { pattern: /(globe|earth|world|पृथ्वी|दुनिया)/i, label: 'earth globe' },
  { pattern: /(house|home|घर|मकान)/i, label: 'house' },
  { pattern: /(car|vehicle|drive|कार|गाड़ी)/i, label: 'car' },
  { pattern: /(bulb|idea|innovation|उपाय|आइडिया)/i, label: 'lightbulb' },
];

function extractObjectsFromSentence(
  sentence: string,
  action: CharacterActionPose,
  envId: EnvironmentSceneId
): string[] {
  const objects: string[] = [];
  const add = (label: string) => {
    if (!objects.includes(label)) objects.push(label);
  };

  for (const rule of OBJECT_EXTRACTION_RULES) {
    if (rule.pattern.test(sentence)) add(rule.label);
  }

  // Ensure action/environment baseline objects match narrative reality
  if (action === 'waking-up' || envId === 'bedroom-morning') {
    add('bed');
    add('pillow');
    add('window');
  } else if (action === 'getting-ready' || envId === 'dressing-mirror') {
    add('mirror');
    add('uniform');
  } else if (action === 'picking-up-bag') {
    add('school bag');
  } else if (action === 'entering-room' && envId === 'classroom-interior') {
    add('classroom door');
    add('chalkboard');
    add('classroom desks');
  }

  return objects;
}

function classifyEmotion(
  sentence: string,
  action: CharacterActionPose
): StoryboardLineDraft['emotion'] {
  if (/(happy|smile|joy|glad|celebrat|win|proud|खुश|मुस्कान|जीत)/i.test(sentence) || action === 'celebrating') {
    return 'happy';
  }
  if (/(early|morning|wake|calm|peace|सुबह|शांत)/i.test(sentence) || action === 'waking-up') {
    return 'calm';
  }
  if (/(ready|study|learn|work|focus|exam|पढ़|तैयार|काम|मेहनत)/i.test(sentence)) {
    return 'focused';
  }
  if (/(wonder|question|think|why|how|सोच|सवाल)/i.test(sentence) || action === 'thinking') {
    return 'curious';
  }
  if (/(goal|launch|growth|walks|towards|लक्ष्य|सफलता)/i.test(sentence)) {
    return 'determined';
  }
  return 'neutral';
}

function pickCameraComposition(
  order: number,
  action: CharacterActionPose,
  characterCount: number
): StoryboardLineDraft['cameraComposition'] {
  if (order === 0 && action === 'waking-up') return 'wide-establishing';
  if (characterCount >= 2) return 'two-shot';
  if (action === 'walking' || action === 'cycling') return 'pan-follow';
  if (action === 'picking-up-bag' || action === 'thinking' || action === 'reading-book') {
    return 'close-up-focus';
  }
  if (action === 'entering-room') return 'wide-establishing';
  return 'medium-action';
}

function isSentenceVisualizable(
  sentence: string,
  characters: CharacterRegistryEntry[],
  objects: string[],
  envId: EnvironmentSceneId,
  action: CharacterActionPose
): { status: StoryboardLineDraft['validationStatus']; issues: string[] } {
  const issues: string[] = [];
  const trimmed = sentence.trim();
  const words = trimmed.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    issues.push('Empty or punctuation-only sentence cannot be illustrated.');
    return { status: 'needs-review', issues };
  }

  // Detect meaningless gibberish tokens or pure filler with no grounded subjects/objects
  const hasRealContent =
    characters.length > 0 || objects.length > 0 || envId !== 'none' || action !== 'standing-talking';

  if (!hasRealContent) {
    issues.push(
      `No concrete character, object, action, or location detected in "${trimmed}". Specify a visual subject or pick a blueprint manually instead of inserting a random illustration.`
    );
    return { status: 'needs-review', issues };
  }

  if (objects.length === 0 && envId === 'none' && characters.length === 1 && action === 'standing-talking') {
    issues.push(
      `Sentence "${trimmed}" has only a general character pose; consider adding specific props or setting details in Visual Description.`
    );
    return { status: 'warning', issues };
  }

  return { status: 'valid', issues: [] };
}

/**
 * STAGE A: Comprehensive Story-to-Storyboard Draft Engine (Rules 1, 2, 3, 5, 8, 11).
 * Never injects random template scenes or unrelated stock visuals.
 */
export function buildStoryboardDraftFromScript(
  projectId: string,
  scriptText: string,
  options?: {
    visualTreatment?: HybridAnimationStyle;
    baseTimestamp?: number;
  }
): {
  drafts: StoryboardLineDraft[];
  characterRegistry: CharacterRegistryEntry[];
} {
  const sentences = splitStorySentences(scriptText);
  const registry: CharacterRegistryEntry[] = [];
  const treatment = options?.visualTreatment ?? 'selective-color';

  // Story Pre-Pass (Rule 2): Register persistent characters across the entire story first
  let lastActiveCharacter: CharacterRegistryEntry | null = null;
  const lineCharacters: CharacterRegistryEntry[][] = [];

  sentences.forEach((sentence, idx) => {
    const lineId = `line-${projectId.slice(-6)}-${idx + 1}`;
    const explicit = detectExplicitCharactersInSentence(sentence);
    const resolvedForLine: CharacterRegistryEntry[] = [];

    for (const det of explicit) {
      let existing = registry.find(
        (c) =>
          c.name.toLowerCase() === det.name.toLowerCase() ||
          c.aliases.includes(det.name.toLowerCase())
      );
      if (!existing) {
        existing = inferCharacterStyle(
          projectId,
          det.name,
          lineId,
          det.archetype,
          det.accessory,
          scriptText
        );
        registry.push(existing);
      }
      resolvedForLine.push(existing);
      lastActiveCharacter = existing;
    }

    // Pronoun coreference resolution ("He", "She", "वह", "उसने", "his", "her")
    if (
      resolvedForLine.length === 0 &&
      lastActiveCharacter &&
      /(\b(he|him|his|she|her|they|their)\b|वह|उसने|उसका|उसकी|उसके|अपना|अपने|अपनी)/i.test(sentence)
    ) {
      resolvedForLine.push(lastActiveCharacter);
    }

    lineCharacters.push(resolvedForLine);
  });

  // Build detailed per-line visual draft plans
  let timeCursor = options?.baseTimestamp ?? 0;
  const drafts: StoryboardLineDraft[] = sentences.map((sentence, idx) => {
    const lineId = `line-${projectId.slice(-6)}-${idx + 1}`;
    const chars = lineCharacters[idx] ?? [];
    const mainAction = classifyMainAction(sentence);
    const { location, environmentId, timeOfDay } = classifyLocationAndEnvironment(
      sentence,
      mainAction
    );
    const objects = extractObjectsFromSentence(sentence, mainAction, environmentId);
    const emotion = classifyEmotion(sentence, mainAction);
    const cameraComposition = pickCameraComposition(idx, mainAction, chars.length);
    const duration = estimateSentenceDuration(sentence);

    const charNames = chars.map((c) => c.name);
    const continuityNotes =
      chars.length === 0
        ? 'Environment / concept focus (no recurring human character in this line).'
        : chars
            .map((c) => {
              const isFirst = c.firstAppearanceLineId === lineId;
              return isFirst
                ? `Introduce ${c.name} (${c.archetype}, shirt ${c.shirtColor}, hair ${c.hairStyle}, accessory ${c.accessory})`
                : `Keep ${c.name} visually identical (shirt ${c.shirtColor}, hair ${c.hairStyle}, accessory ${c.accessory})`;
            })
            .join('; ');

    const drawingElements: string[] = [];
    if (environmentId !== 'none') drawingElements.push(`env:${environmentId}`);
    for (const c of chars) {
      drawingElements.push(`character:${c.name}:${mainAction}`);
    }
    for (const obj of objects) {
      drawingElements.push(`object:${obj}`);
    }

    const actionHumanLabel = mainAction.replace(/-/g, ' ');
    const subjectStr = charNames.length > 0 ? charNames.join(' & ') : 'Visual subject';
    const sentenceMeaning = `${subjectStr} — ${actionHumanLabel} at ${location}${
      objects.length > 0 ? ` featuring ${objects.slice(0, 4).join(', ')}` : ''
    }.`;

    const visualDescription = `Setting: ${location}${
      timeOfDay !== 'unspecified' ? ` (${timeOfDay})` : ''
    }. ${subjectStr} performs "${actionHumanLabel}"${
      objects.length > 0 ? ` with ${objects.join(', ')}` : ''
    }. Camera: ${cameraComposition.replace(/-/g, ' ')}.`;

    const sketchDescription = `1) Sketch ${location} background -> 2) Draw ${
      charNames.length > 0 ? `${charNames.join(', ')} in ${actionHumanLabel} pose` : 'main concept diagram'
    } -> 3) Add detail strokes (${objects.slice(0, 4).join(', ') || 'clean accents'}).`;

    const proposedAnimation = `Reveal backdrop (0.2s) → Hand-draw ${
      charNames[0] || objects[0] || 'diagram'
    } (${Math.min(2.0, duration * 0.4).toFixed(1)}s) → Highlight key objects & animated caption.`;

    const validation = isSentenceVisualizable(
      sentence,
      chars,
      objects,
      environmentId,
      mainAction
    );

    const draft: StoryboardLineDraft = {
      lineId,
      projectId,
      order: idx,
      originalSentence: sentence,
      sentenceMeaning,
      charactersInvolved: charNames,
      characterIds: chars.map((c) => c.id),
      objectsInvolved: objects,
      location,
      environmentId,
      timeOfDay,
      emotion,
      mainAction,
      visualDescription,
      sketchDescription,
      drawingElements,
      characterContinuity: continuityNotes,
      cameraComposition,
      proposedAnimation,
      visualTreatment: treatment,
      estimatedDuration: duration,
      audioStartTime: Number(timeCursor.toFixed(2)),
      audioEndTime: Number((timeCursor + duration).toFixed(2)),
      validationStatus: validation.status,
      validationIssues: validation.issues,
    };

    timeCursor += duration;
    return draft;
  });

  return { drafts, characterRegistry: registry };
}

/**
 * Re-validates user-edited Stage A storyboard drafts so visual matching checks stay accurate.
 */
export function revalidateStoryboardDrafts(
  drafts: StoryboardLineDraft[],
  registry: CharacterRegistryEntry[]
): StoryboardLineDraft[] {
  return drafts.map((d, idx) => {
    const matchedChars = registry.filter(
      (c) => d.characterIds.includes(c.id) || d.charactersInvolved.includes(c.name)
    );
    const val = isSentenceVisualizable(
      d.originalSentence,
      matchedChars,
      d.objectsInvolved,
      d.environmentId,
      d.mainAction
    );
    return {
      ...d,
      order: idx,
      validationStatus: val.status,
      validationIssues: val.issues,
    };
  });
}

function normalizeWordsForMatch(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function computeTextSimilarity(a: string, b: string): number {
  const wa = new Set(normalizeWordsForMatch(a));
  const wb = new Set(normalizeWordsForMatch(b));
  if (wa.size === 0 || wb.size === 0) return 0;
  let overlap = 0;
  for (const w of wa) {
    if (wb.has(w)) overlap++;
  }
  return overlap / Math.max(wa.size, wb.size);
}

/**
 * WORKFLOWS A, B, C (Rules 6, 7, 8):
 * - script-only: derives Stage A drafts & estimated durations cleanly from script.
 * - audio-only: transcribes/aligns spoken lines to real PCM audio segments. Refuses random scenes if transcript is missing!
 * - script-plus-audio: script = semantic authority; audio = timing authority. Detects missing, extra, or mismatched sentences!
 */
export function analyzeWorkflowToStoryboard(options: {
  projectId: string;
  mode: WorkflowInputMode;
  scriptText?: string;
  voiceClip?: VoiceoverInput;
  transcriptText?: string;
  visualTreatment?: HybridAnimationStyle;
}): ScriptAudioAlignmentResult {
  const { projectId, mode, scriptText = '', voiceClip, transcriptText = '', visualTreatment } = options;

  if (mode === 'script-only') {
    const { drafts, characterRegistry } = buildStoryboardDraftFromScript(projectId, scriptText, {
      visualTreatment,
    });
    const totalDuration = drafts.reduce((s, d) => s + d.estimatedDuration, 0);
    return {
      mode,
      drafts,
      characterRegistry,
      mismatches: [],
      totalDuration: Number(totalDuration.toFixed(2)),
      syncConfidence: 1,
      requiresManualReview: drafts.some((d) => d.validationStatus !== 'valid'),
    };
  }

  // Extract segments with real timing from uploaded voiceover (or fallback synthetic evenly spaced windows if segments absent)
  const segments: AudioSegmentInput[] =
    voiceClip?.segments && voiceClip.segments.length > 0
      ? voiceClip.segments
      : [];

  if (mode === 'audio-only') {
    const spokenLines = splitStorySentences(transcriptText);
    const segmentTextList = segments
      .map((s) => (s.spokenText ?? '').trim())
      .filter(Boolean);

    const effectiveText =
      spokenLines.length > 0
        ? spokenLines.join('\n')
        : segmentTextList.length > 0
        ? segmentTextList.join('\n')
        : '';

    // Rule 1 & Rule 7: NEVER invent random visuals or fall back to hardcoded Rohan script!
    if (!effectiveText.trim()) {
      const segSummary =
        segments.length > 0
          ? `Detected ${segments.length} speech timing window(s) in "${voiceClip?.name ?? 'audio'}" (${segments
              .map((s, i) => `#${i + 1}: ${s.startTime.toFixed(1)}s–${s.endTime.toFixed(1)}s`)
              .join(', ')}), but no transcript was recognized.`
          : `Uploaded audio "${voiceClip?.name ?? 'voiceover'}" (${(voiceClip?.duration ?? 0).toFixed(1)}s) has no speech transcript yet.`;
      return {
        mode,
        drafts: [],
        characterRegistry: [],
        mismatches: [],
        totalDuration: voiceClip?.duration ?? 0,
        syncConfidence: 0,
        requiresManualReview: true,
        blockingError: `${segSummary} Paste, import, or dictate the spoken text so scenes match your exact voiceover instead of generating random visuals.`,
      };
    }

    const { drafts, characterRegistry } = buildStoryboardDraftFromScript(projectId, effectiveText, {
      visualTreatment,
    });
    const audioDur = Math.max(1, voiceClip?.duration ?? drafts.reduce((s, d) => s + d.estimatedDuration, 0));

    // Align timing to detected PCM speech segments when available, or proportional audio window
    const alignedDrafts: StoryboardLineDraft[] = drafts.map((d, idx) => {
      if (segments[idx]) {
        const seg = segments[idx];
        const nextSeg = segments[idx + 1];
        const end = nextSeg
          ? Math.max(seg.endTime, Number(((seg.endTime + nextSeg.startTime) / 2).toFixed(2)))
          : Math.max(seg.endTime, Number(audioDur.toFixed(2)));
        const start = idx === 0 ? 0 : seg.startTime;
        const dur = Math.max(2.0, Number((end - start).toFixed(2)));
        return {
          ...d,
          audioStartTime: Number(start.toFixed(2)),
          audioEndTime: Number((start + dur).toFixed(2)),
          estimatedDuration: dur,
          matchedAudioSegmentIndex: idx,
          alignmentStatus: 'matched',
          alignmentNote: `Synced to audio segment #${idx + 1} (${start.toFixed(2)}s – ${(start + dur).toFixed(2)}s)`,
        };
      }
      const totalWords = drafts.reduce((s, x) => s + Math.max(1, x.originalSentence.split(/\s+/).length), 0);
      const myWords = Math.max(1, d.originalSentence.split(/\s+/).length);
      const dur = Math.max(2.0, Number(((myWords / totalWords) * audioDur).toFixed(2)));
      return {
        ...d,
        estimatedDuration: dur,
        alignmentStatus: segments.length > 0 ? 'mismatch-warning' : 'matched',
        alignmentNote:
          segments.length > 0
            ? 'More spoken sentences than pause segments; proportional window assigned.'
            : `Synced proportionally across ${audioDur.toFixed(1)}s audio.`,
      };
    });

    // Recompute running timestamps when no 1:1 PCM segments covered all lines
    let cur = 0;
    const finalized = alignedDrafts.map((d) => {
      if (d.matchedAudioSegmentIndex !== undefined && segments.length >= alignedDrafts.length) {
        cur = d.audioEndTime ?? cur + d.estimatedDuration;
        return d;
      }
      const start = Number(cur.toFixed(2));
      const end = Number((cur + d.estimatedDuration).toFixed(2));
      cur = end;
      return { ...d, audioStartTime: start, audioEndTime: end };
    });

    const mismatches: AlignmentMismatchItem[] = [];
    if (segments.length > drafts.length) {
      for (let sIdx = drafts.length; sIdx < segments.length; sIdx++) {
        mismatches.push({
          type: 'extra-in-audio',
          segmentIndex: sIdx,
          spokenText: segments[sIdx].spokenText,
          message: `Audio segment #${sIdx + 1} (${segments[sIdx].startTime.toFixed(1)}s–${segments[sIdx].endTime.toFixed(1)}s) has no corresponding transcript sentence.`,
        });
      }
    }

    return {
      mode,
      drafts: finalized,
      characterRegistry,
      mismatches,
      totalDuration: Number(Math.max(audioDur, cur).toFixed(2)),
      syncConfidence: mismatches.length === 0 ? 0.95 : 0.72,
      requiresManualReview:
        mismatches.length > 0 || finalized.some((d) => d.validationStatus !== 'valid'),
    };
  }

  // WORKFLOW C: Script + Audio (Script = semantic authority, Audio = timing authority)
  const { drafts, characterRegistry } = buildStoryboardDraftFromScript(projectId, scriptText, {
    visualTreatment,
  });
  const spokenParagraphLines = splitStorySentences(transcriptText);
  const effectiveSegments: AudioSegmentInput[] =
    segments.length > 0
      ? segments.map((seg, i) => ({
          ...seg,
          spokenText: seg.spokenText || spokenParagraphLines[i],
        }))
      : spokenParagraphLines.length > 0 && voiceClip
      ? (() => {
          const totalW = spokenParagraphLines.reduce((s, t) => s + Math.max(1, t.split(/\s+/).length), 0);
          let t = 0;
          return spokenParagraphLines.map((line) => {
            const w = Math.max(1, line.split(/\s+/).length);
            const dur = (w / totalW) * Math.max(1, voiceClip.duration);
            const seg = { startTime: Number(t.toFixed(2)), endTime: Number((t + dur).toFixed(2)), spokenText: line };
            t += dur;
            return seg;
          });
        })()
      : [];

  const mismatches: AlignmentMismatchItem[] = [];
  const audioTotalDur = Math.max(
    voiceClip?.duration ?? 0,
    drafts.reduce((s, d) => s + d.estimatedDuration, 0)
  );

  // If we have audio segments (either from PCM pause detection or spoken lines), align each script sentence
  const usedSegments = new Set<number>();
  let cursor = 0;

  const alignedDrafts: StoryboardLineDraft[] = drafts.map((draft, idx) => {
    // Check best matching segment around index idx using spokenText if available
    if (effectiveSegments.length > 0) {
      let bestSegIdx = -1;
      let bestScore = -1;

      for (let sIdx = 0; sIdx < effectiveSegments.length; sIdx++) {
        if (usedSegments.has(sIdx)) continue;
        const seg = effectiveSegments[sIdx];
        if (seg.spokenText) {
          const sim = computeTextSimilarity(draft.originalSentence, seg.spokenText);
          const posPenalty = Math.abs(sIdx - idx) * 0.05;
          const score = sim - posPenalty;
          if (sim >= 0.32 && score > bestScore) {
            bestScore = score;
            bestSegIdx = sIdx;
          }
        }
      }

      // Positional alignment if no transcripts attached to segments (PCM pause windows only)
      const hasTranscripts = effectiveSegments.some((s) => Boolean(s.spokenText?.trim()));
      if (!hasTranscripts && idx < effectiveSegments.length && !usedSegments.has(idx)) {
        bestSegIdx = idx;
      }

      if (bestSegIdx !== -1) {
        usedSegments.add(bestSegIdx);
        const seg = effectiveSegments[bestSegIdx];
        const nextSeg = effectiveSegments[bestSegIdx + 1];
        const start = idx === 0 && bestSegIdx === 0 ? 0 : seg.startTime;
        const end =
          nextSeg && usedSegments.size < effectiveSegments.length
            ? Math.max(seg.endTime, Number(((seg.endTime + nextSeg.startTime) / 2).toFixed(2)))
            : seg.endTime;
        const dur = Math.max(1.8, Number((end - start).toFixed(2)));
        cursor = Math.max(cursor, start + dur);

        const textMismatch =
          seg.spokenText && computeTextSimilarity(draft.originalSentence, seg.spokenText) < 0.45;
        if (textMismatch) {
          mismatches.push({
            type: 'text-mismatch',
            lineId: draft.lineId,
            segmentIndex: bestSegIdx,
            sentenceText: draft.originalSentence,
            spokenText: seg.spokenText,
            message: `Line ${idx + 1} differs slightly from spoken audio ("${seg.spokenText}").`,
          });
        }

        return {
          ...draft,
          audioStartTime: Number(start.toFixed(2)),
          audioEndTime: Number((start + dur).toFixed(2)),
          estimatedDuration: dur,
          matchedAudioSegmentIndex: bestSegIdx,
          alignmentStatus: textMismatch ? 'mismatch-warning' : 'matched',
          alignmentNote: textMismatch
            ? `Aligned to segment #${bestSegIdx + 1} with wording variance.`
            : `Synced with audio (${start.toFixed(2)}s – ${(start + dur).toFixed(2)}s).`,
        };
      }

      // Missing in audio!
      mismatches.push({
        type: 'missing-in-audio',
        lineId: draft.lineId,
        sentenceText: draft.originalSentence,
        message: `Script line ${idx + 1} ("${draft.originalSentence}") has no matching spoken audio segment.`,
      });
      const fallbackStart = Number(cursor.toFixed(2));
      const fallbackEnd = Number((cursor + draft.estimatedDuration).toFixed(2));
      cursor = fallbackEnd;
      return {
        ...draft,
        audioStartTime: fallbackStart,
        audioEndTime: fallbackEnd,
        alignmentStatus: 'missing-audio',
        alignmentNote: 'Missing matching audio segment — fallback estimated duration used until audio is updated.',
        validationStatus: draft.validationStatus === 'needs-review' ? 'needs-review' : 'warning',
        validationIssues: [
          ...draft.validationIssues,
          'No matching spoken segment detected in uploaded voiceover.',
        ],
      };
    }

    // No discrete segments detected, distribute across exact uploaded audio duration proportionally by word count
    const totalWords = drafts.reduce((s, d) => s + Math.max(1, d.originalSentence.split(/\s+/).length), 0);
    const wordsHere = Math.max(1, draft.originalSentence.split(/\s+/).length);
    const targetAudioDur = voiceClip?.duration || audioTotalDur;
    const dur = Math.max(2.0, Number(((wordsHere / totalWords) * targetAudioDur).toFixed(2)));
    const start = Number(cursor.toFixed(2));
    const end = Number((start + dur).toFixed(2));
    cursor = end;
    return {
      ...draft,
      audioStartTime: start,
      audioEndTime: end,
      estimatedDuration: dur,
      alignmentStatus: 'matched',
      alignmentNote: `Proportional audio timing (${start.toFixed(2)}s – ${end.toFixed(2)}s of ${targetAudioDur.toFixed(1)}s).`,
    };
  });

  // Detect extra spoken audio segments that don't match any script sentence
  if (effectiveSegments.length > 0) {
    effectiveSegments.forEach((seg, sIdx) => {
      if (!usedSegments.has(sIdx)) {
        mismatches.push({
          type: 'extra-in-audio',
          segmentIndex: sIdx,
          spokenText: seg.spokenText,
          message: `Extra spoken audio in segment #${sIdx + 1} (${seg.startTime.toFixed(1)}s–${seg.endTime.toFixed(1)}s)${
            seg.spokenText ? `: "${seg.spokenText}"` : ''
          } is not present in the script.`,
        });
      }
    });
  }

  const matchedCount = alignedDrafts.filter((d) => d.alignmentStatus === 'matched').length;
  const denom = Math.max(1, drafts.length + mismatches.filter((m) => m.type === 'extra-in-audio').length);
  const syncConfidence = Number((matchedCount / denom).toFixed(2));

  return {
    mode,
    drafts: alignedDrafts,
    characterRegistry,
    mismatches,
    totalDuration: Number(Math.max(voiceClip?.duration ?? 0, cursor).toFixed(2)),
    syncConfidence,
    requiresManualReview:
      mismatches.length > 0 || alignedDrafts.some((d) => d.validationStatus !== 'valid'),
  };
}

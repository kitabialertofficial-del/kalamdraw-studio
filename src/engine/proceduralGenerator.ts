import paper from 'paper';
import type { AssetItem, VectorPathData } from '../types/studio';

export interface ProceduralBlueprint {
  id: string;
  label: string;
  category: AssetItem['category'];
  keywords: string[];
  build: (params?: Record<string, string | number | boolean>) => {
    viewBox: { width: number; height: number };
    paths: VectorPathData[];
  };
}

/**
 * Uses Paper.js headless PaperScope to build clean geometric vector booleans
 * (such as overlapping Venn circles, gears, or compound shields) and export pathData.
 */
function buildPaperCompoundPaths(setupFn: (scope: paper.PaperScope) => paper.PathItem[]): string[] {
  try {
    const scope = new paper.PaperScope();
    scope.setup(new scope.Size(200, 200));
    const items = setupFn(scope);
    const out = items.map((item) => item.pathData).filter(Boolean);
    scope.project.clear();
    return out;
  } catch {
    return [];
  }
}

export const PROCEDURAL_BLUEPRINTS: ProceduralBlueprint[] = [
  {
    id: 'human-teacher',
    label: 'Person / Teacher Pointing',
    category: 'humans',
    keywords: ['human', 'person', 'teacher', 'man', 'woman', 'speaker', 'व्यक्ति', 'शिक्षक', 'आदमी', 'छात्र', 'student'],
    build: () => ({
      viewBox: { width: 200, height: 220 },
      paths: [
        // Head
        { d: 'M100,22 A22,22 0 1,0 100,66 A22,22 0 1,0 100,22 Z', stroke: '#0f172a', fill: '#fde68a', strokeWidth: 3 },
        // Smile & eyes
        { d: 'M92,40 L92,43 M108,40 L108,43 M91,52 Q100,60 109,52', stroke: '#0f172a', fill: 'none', strokeWidth: 2.5 },
        // Torso
        { d: 'M72,72 L128,72 L136,144 L64,144 Z', stroke: '#0f172a', fill: '#bae6fd', strokeWidth: 3 },
        // Tie / collar
        { d: 'M100,72 L95,92 L100,115 L105,92 Z', stroke: '#0369a1', fill: '#0284c7', strokeWidth: 2 },
        // Left arm resting
        { d: 'M72,78 L46,118 L56,128', stroke: '#0f172a', fill: 'none', strokeWidth: 3 },
        // Right arm pointing up-right with pointer stick
        { d: 'M128,78 L166,58 L184,32', stroke: '#0f172a', fill: 'none', strokeWidth: 3 },
        // Legs
        { d: 'M82,144 L76,204 M118,144 L124,204', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
        // Shoes
        { d: 'M64,204 L82,204 M118,204 L138,204', stroke: '#0f172a', fill: 'none', strokeWidth: 4 },
      ],
    }),
  },
  {
    id: 'human-thinking',
    label: 'Person Thinking with Idea',
    category: 'humans',
    keywords: ['think', 'idea', 'brain', 'confused', 'question', 'सोच', 'विचार', 'सवाल'],
    build: () => ({
      viewBox: { width: 200, height: 220 },
      paths: [
        { d: 'M80,55 A20,20 0 1,0 80,95 A20,20 0 1,0 80,55 Z', stroke: '#0f172a', fill: '#fed7aa', strokeWidth: 3 },
        { d: 'M56,102 L104,102 L110,166 L50,166 Z', stroke: '#0f172a', fill: '#c7d2fe', strokeWidth: 3 },
        { d: 'M56,108 L40,140 L68,146', stroke: '#0f172a', fill: 'none', strokeWidth: 3 },
        { d: 'M104,108 L114,90 L92,84', stroke: '#0f172a', fill: 'none', strokeWidth: 3 },
        { d: 'M66,166 L62,210 M94,166 L98,210', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
        // Thought bubbles
        { d: 'M116,52 A5,5 0 1,0 116,62 A5,5 0 1,0 116,52 Z', stroke: '#0284c7', fill: '#e0f2fe', strokeWidth: 2 },
        { d: 'M132,38 A8,8 0 1,0 132,54 A8,8 0 1,0 132,38 Z', stroke: '#0284c7', fill: '#e0f2fe', strokeWidth: 2 },
        { d: 'M158,14 A22,22 0 1,0 158,58 A22,22 0 1,0 158,14 Z', stroke: '#0284c7', fill: '#fef08a', strokeWidth: 2.5 },
        { d: 'M158,24 L158,40 M158,46 L158,49', stroke: '#0f172a', fill: 'none', strokeWidth: 3 },
      ],
    }),
  },
  {
    id: 'house',
    label: 'House / Home',
    category: 'objects',
    keywords: ['house', 'home', 'building', 'village', 'घर', 'मकान', 'परिवार', 'family'],
    build: () => ({
      viewBox: { width: 200, height: 180 },
      paths: [
        // Roof
        { d: 'M20,86 L100,24 L180,86 Z', stroke: '#b91c1c', fill: '#fecaca', strokeWidth: 3.5 },
        // Chimney
        { d: 'M136,52 L136,28 L154,28 L154,66', stroke: '#0f172a', fill: '#fca5a5', strokeWidth: 2.5 },
        // Walls
        { d: 'M36,86 L164,86 L164,162 L36,162 Z', stroke: '#0f172a', fill: '#fef3c7', strokeWidth: 3 },
        // Door
        { d: 'M84,114 L116,114 L116,162 L84,162 Z', stroke: '#78350f', fill: '#d97706', strokeWidth: 2.5 },
        // Windows
        { d: 'M48,104 L74,104 L74,130 L48,130 Z M126,104 L152,104 L152,130 L126,130 Z', stroke: '#0369a1', fill: '#bae6fd', strokeWidth: 2.5 },
      ],
    }),
  },
  {
    id: 'car',
    label: 'Car / Vehicle',
    category: 'objects',
    keywords: ['car', 'vehicle', 'auto', 'drive', 'road', 'transport', 'कार', 'गाड़ी', 'सफर'],
    build: () => ({
      viewBox: { width: 220, height: 140 },
      paths: [
        // Body
        { d: 'M22,82 L36,56 L78,34 L148,34 L182,62 L202,72 L202,102 L22,102 Z', stroke: '#0f172a', fill: '#38bdf8', strokeWidth: 3 },
        // Windows
        { d: 'M78,42 L110,42 L110,64 L54,64 Z M118,42 L144,42 L170,64 L118,64 Z', stroke: '#0f172a', fill: '#e0f2fe', strokeWidth: 2.5 },
        // Wheels
        { d: 'M62,86 A18,18 0 1,0 62,122 A18,18 0 1,0 62,86 Z', stroke: '#0f172a', fill: '#334155', strokeWidth: 3.5 },
        { d: 'M162,86 A18,18 0 1,0 162,122 A18,18 0 1,0 162,86 Z', stroke: '#0f172a', fill: '#334155', strokeWidth: 3.5 },
        // Headlight
        { d: 'M192,78 L202,78 L202,88 L192,88 Z', stroke: '#d97706', fill: '#fef08a', strokeWidth: 2 },
      ],
    }),
  },
  {
    id: 'book',
    label: 'Open Book / Education',
    category: 'stationery',
    keywords: ['book', 'study', 'read', 'education', 'school', 'knowledge', 'किताब', 'पुस्तक', 'शिक्षा', 'पढ़ाई', 'ज्ञान'],
    build: () => ({
      viewBox: { width: 200, height: 150 },
      paths: [
        { d: 'M20,34 Q60,22 100,40 Q140,22 180,34 L180,124 Q140,112 100,130 Q60,112 20,124 Z', stroke: '#0f172a', fill: '#fefce8', strokeWidth: 3 },
        { d: 'M100,40 L100,130', stroke: '#0f172a', fill: 'none', strokeWidth: 2.5 },
        { d: 'M36,54 Q66,46 88,58 M36,72 Q66,64 88,76 M36,90 Q66,82 88,94', stroke: '#0369a1', fill: 'none', strokeWidth: 2 },
        { d: 'M112,58 Q134,46 164,54 M112,76 Q134,64 164,72 M112,94 Q134,82 164,90', stroke: '#0369a1', fill: 'none', strokeWidth: 2 },
      ],
    }),
  },
  {
    id: 'bar-chart',
    label: 'Growth Bar Chart',
    category: 'business',
    keywords: ['chart', 'graph', 'growth', 'business', 'profit', 'analytics', 'data', 'व्यापार', 'विकास', 'मुनाफा', 'चार्ट'],
    build: (params) => {
      const bars = Number(params?.bars ?? 4);
      const heights = [45, 72, 102, 134, 148].slice(0, Math.max(3, Math.min(5, bars)));
      const colors = ['#93c5fd', '#60a5fa', '#38bdf8', '#0284c7', '#0369a1'];
      const paths: VectorPathData[] = [
        { d: 'M26,20 L26,170 L190,170', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
      ];
      const barW = 24;
      const gap = 14;
      heights.forEach((h, idx) => {
        const x = 42 + idx * (barW + gap);
        const y = 170 - h;
        paths.push({
          d: `M${x},170 L${x},${y} L${x + barW},${y} L${x + barW},170 Z`,
          stroke: '#0f172a',
          fill: colors[idx % colors.length],
          strokeWidth: 2.5,
        });
      });
      // Upward trend arrow
      paths.push({
        d: 'M42,118 L86,92 L126,64 L168,26 M152,26 L168,26 L168,42',
        stroke: '#dc2626',
        fill: 'none',
        strokeWidth: 3,
      });
      return { viewBox: { width: 210, height: 190 }, paths };
    },
  },
  {
    id: 'flowchart',
    label: 'Process Flowchart',
    category: 'educational',
    keywords: ['flowchart', 'process', 'workflow', 'steps', 'diagram', 'system', 'प्रक्रिया', 'योजना'],
    build: () => ({
      viewBox: { width: 220, height: 180 },
      paths: [
        { d: 'M60,16 L160,16 L160,48 L60,48 Z', stroke: '#0f172a', fill: '#bae6fd', strokeWidth: 2.5 },
        { d: 'M110,48 L110,70 M103,63 L110,70 L117,63', stroke: '#0f172a', fill: 'none', strokeWidth: 2.5 },
        { d: 'M110,70 L154,96 L110,122 L66,96 Z', stroke: '#0f172a', fill: '#fef08a', strokeWidth: 2.5 },
        { d: 'M66,96 L36,96 L36,136 M29,129 L36,136 L43,129', stroke: '#0f172a', fill: 'none', strokeWidth: 2.5 },
        { d: 'M154,96 L184,96 L184,136 M177,129 L184,136 L191,129', stroke: '#0f172a', fill: 'none', strokeWidth: 2.5 },
        { d: 'M12,136 L72,136 L72,166 L12,166 Z', stroke: '#0f172a', fill: '#bbf7d0', strokeWidth: 2.5 },
        { d: 'M148,136 L208,136 L208,166 L148,166 Z', stroke: '#0f172a', fill: '#fecaca', strokeWidth: 2.5 },
      ],
    }),
  },
  {
    id: 'laptop-ai',
    label: 'Laptop & AI Technology',
    category: 'technology',
    keywords: ['laptop', 'computer', 'ai', 'technology', 'coding', 'internet', 'software', 'कंप्यूटर', 'तकनीक', 'इंटरनेट'],
    build: () => {
      const gearPaths = buildPaperCompoundPaths((scope) => {
        const outer = new scope.Path.Circle(new scope.Point(100, 74), 16);
        const inner = new scope.Path.Circle(new scope.Point(100, 74), 6);
        return [outer.subtract(inner)];
      });
      return {
        viewBox: { width: 200, height: 160 },
        paths: [
          { d: 'M36,28 L164,28 L164,112 L36,112 Z', stroke: '#0f172a', fill: '#1e293b', strokeWidth: 3 },
          { d: 'M46,38 L154,38 L154,102 L46,102 Z', stroke: '#38bdf8', fill: '#e0f2fe', strokeWidth: 2 },
          { d: 'M16,112 L184,112 L194,134 L6,134 Z', stroke: '#0f172a', fill: '#cbd5e1', strokeWidth: 3 },
          ...(gearPaths.length > 0
            ? [{ d: gearPaths[0], stroke: '#0284c7', fill: '#38bdf8', strokeWidth: 2 }]
            : [{ d: 'M100,56 A16,16 0 1,0 100,88 A16,16 0 1,0 100,56 Z', stroke: '#0284c7', fill: '#38bdf8', strokeWidth: 2 }]),
          { d: 'M56,56 L78,56 M56,70 L72,70 M124,56 L144,56 M124,70 L144,70', stroke: '#0369a1', fill: 'none', strokeWidth: 2.5 },
        ],
      };
    },
  },
  {
    id: 'smartphone',
    label: 'Smartphone Mobile',
    category: 'technology',
    keywords: ['mobile', 'phone', 'smartphone', 'app', 'android', 'मोबाइल', 'फोन', 'ऐप'],
    build: () => ({
      viewBox: { width: 140, height: 200 },
      paths: [
        { d: 'M32,16 L108,16 Q118,16 118,26 L118,174 Q118,184 108,184 L32,184 Q22,184 22,174 L22,26 Q22,16 32,16 Z', stroke: '#0f172a', fill: '#1e293b', strokeWidth: 3 },
        { d: 'M30,34 L110,34 L110,162 L30,162 Z', stroke: '#38bdf8', fill: '#f8fafc', strokeWidth: 2 },
        { d: 'M56,24 L84,24', stroke: '#94a3b8', fill: 'none', strokeWidth: 3 },
        { d: 'M64,173 A5,5 0 1,0 76,173 A5,5 0 1,0 64,173 Z', stroke: '#94a3b8', fill: 'none', strokeWidth: 2 },
        { d: 'M42,54 L98,54 L98,86 L42,86 Z', stroke: '#0284c7', fill: '#bae6fd', strokeWidth: 2 },
        { d: 'M42,102 L98,102 M42,118 L86,118 M42,134 L92,134', stroke: '#475569', fill: 'none', strokeWidth: 2.5 },
      ],
    }),
  },
  {
    id: 'lightbulb-idea',
    label: 'Lightbulb / Innovation',
    category: 'educational',
    keywords: ['bulb', 'idea', 'light', 'smart', 'innovation', 'tip', 'उपाय', 'आइडिया', 'रोशनी'],
    build: () => ({
      viewBox: { width: 160, height: 190 },
      paths: [
        { d: 'M80,26 A38,38 0 1,0 106,100 L102,126 L58,126 L54,100 A38,38 0 0,0 80,26 Z', stroke: '#0f172a', fill: '#fef08a', strokeWidth: 3 },
        { d: 'M60,136 L100,136 M64,148 L96,148 M70,160 L90,160', stroke: '#475569', fill: 'none', strokeWidth: 3.5 },
        { d: 'M68,94 L76,76 L84,94 L92,76', stroke: '#d97706', fill: 'none', strokeWidth: 2.5 },
        { d: 'M80,4 L80,16 M28,24 L38,34 M132,24 L122,34 M14,66 L26,66 M146,66 L134,66', stroke: '#f59e0b', fill: 'none', strokeWidth: 3 },
      ],
    }),
  },
  {
    id: 'tree-nature',
    label: 'Tree / Environment',
    category: 'objects',
    keywords: ['tree', 'plant', 'nature', 'environment', 'green', 'पेड़', 'पौधा', 'प्रकृति', 'पर्यावरण'],
    build: () => ({
      viewBox: { width: 180, height: 200 },
      paths: [
        { d: 'M78,112 L78,184 L102,184 L102,112', stroke: '#78350f', fill: '#b45309', strokeWidth: 3 },
        { d: 'M90,26 A34,34 0 0,1 124,52 A30,30 0 0,1 138,104 A32,32 0 0,1 90,122 A32,32 0 0,1 42,104 A30,30 0 0,1 56,52 A34,34 0 0,1 90,26 Z', stroke: '#15803d', fill: '#86efac', strokeWidth: 3 },
        { d: 'M36,184 L144,184', stroke: '#166534', fill: 'none', strokeWidth: 3 },
      ],
    }),
  },
  {
    id: 'rocket-launch',
    label: 'Rocket / Success',
    category: 'business',
    keywords: ['rocket', 'launch', 'startup', 'fast', 'success', 'space', 'रॉकेट', 'सफलता', 'तेज'],
    build: () => ({
      viewBox: { width: 180, height: 200 },
      paths: [
        { d: 'M90,18 Q122,52 120,120 L60,120 Q58,52 90,18 Z', stroke: '#0f172a', fill: '#f8fafc', strokeWidth: 3 },
        { d: 'M60,96 L36,130 L60,124 Z M120,96 L144,130 L120,124 Z', stroke: '#dc2626', fill: '#fca5a5', strokeWidth: 2.5 },
        { d: 'M90,56 A14,14 0 1,0 90,84 A14,14 0 1,0 90,56 Z', stroke: '#0369a1', fill: '#bae6fd', strokeWidth: 2.5 },
        { d: 'M74,126 L90,174 L106,126 Z', stroke: '#ea580c', fill: '#fde047', strokeWidth: 2.5 },
      ],
    }),
  },
  {
    id: 'money-finance',
    label: 'Money / Savings / Coin',
    category: 'business',
    keywords: ['money', 'rupee', 'coin', 'bank', 'finance', 'save', 'पैसा', 'रुपया', 'बचत', 'बैंक'],
    build: () => ({
      viewBox: { width: 180, height: 180 },
      paths: [
        { d: 'M90,26 A54,54 0 1,0 90,134 A54,54 0 1,0 90,26 Z', stroke: '#b45309', fill: '#fef08a', strokeWidth: 3.5 },
        { d: 'M90,38 A42,42 0 1,0 90,122 A42,42 0 1,0 90,38 Z', stroke: '#d97706', fill: 'none', strokeWidth: 2 },
        // Rupee symbol ₹
        { d: 'M68,58 L112,58 M68,74 L112,74 M82,58 Q104,58 104,74 Q104,90 76,90 L106,116', stroke: '#78350f', fill: 'none', strokeWidth: 4 },
      ],
    }),
  },
  {
    id: 'cat-animal',
    label: 'Cat / Animal',
    category: 'objects',
    keywords: ['cat', 'animal', 'pet', 'बिल्ली', 'जानवर'],
    build: () => ({
      viewBox: { width: 180, height: 180 },
      paths: [
        { d: 'M52,66 L44,28 L76,48 Q90,44 104,48 L136,28 L128,66 Q142,88 128,112 Q90,130 52,112 Q38,88 52,66 Z', stroke: '#0f172a', fill: '#fed7aa', strokeWidth: 3 },
        { d: 'M72,76 A4,4 0 1,0 72,84 A4,4 0 1,0 72,76 Z M108,76 A4,4 0 1,0 108,84 A4,4 0 1,0 108,76 Z', stroke: '#0f172a', fill: '#0f172a', strokeWidth: 2 },
        { d: 'M86,90 L94,90 L90,96 Z', stroke: '#db2777', fill: '#f472b6', strokeWidth: 2 },
        { d: 'M32,84 L58,88 M30,96 L58,96 M148,84 L122,88 M150,96 L122,96', stroke: '#334155', fill: 'none', strokeWidth: 2 },
      ],
    }),
  },
  {
    id: 'science-atom',
    label: 'Science / Atom / Biology',
    category: 'educational',
    keywords: ['science', 'atom', 'physics', 'chemistry', 'biology', 'विज्ञान', 'अणु'],
    build: () => ({
      viewBox: { width: 180, height: 180 },
      paths: [
        { d: 'M90,82 A8,8 0 1,0 90,98 A8,8 0 1,0 90,82 Z', stroke: '#dc2626', fill: '#ef4444', strokeWidth: 2 },
        { d: 'M24,90 A66,24 0 1,0 156,90 A66,24 0 1,0 24,90 Z', stroke: '#0284c7', fill: 'none', strokeWidth: 2.5 },
        { d: 'M57,33 A24,66 60 1,0 123,147 A24,66 60 1,0 57,33 Z', stroke: '#0369a1', fill: 'none', strokeWidth: 2.5 },
        { d: 'M123,33 A24,66 -60 1,0 57,147 A24,66 -60 1,0 123,33 Z', stroke: '#0ea5e9', fill: 'none', strokeWidth: 2.5 },
      ],
    }),
  },
  {
    id: 'clock-time',
    label: 'Clock / Time Management',
    category: 'objects',
    keywords: ['clock', 'time', 'watch', 'schedule', 'hour', 'समय', 'घड़ी'],
    build: () => ({
      viewBox: { width: 180, height: 180 },
      paths: [
        { d: 'M90,22 A68,68 0 1,0 90,158 A68,68 0 1,0 90,22 Z', stroke: '#0f172a', fill: '#f8fafc', strokeWidth: 3.5 },
        { d: 'M90,32 L90,40 M90,140 L90,148 M32,90 L40,90 M140,90 L148,90', stroke: '#64748b', fill: 'none', strokeWidth: 2.5 },
        { d: 'M90,90 L90,48 M90,90 L122,106', stroke: '#dc2626', fill: 'none', strokeWidth: 3.5 },
        { d: 'M90,85 A5,5 0 1,0 90,95 A5,5 0 1,0 90,85 Z', stroke: '#0f172a', fill: '#0f172a', strokeWidth: 2 },
      ],
    }),
  },
  {
    id: 'boy-cycling',
    label: 'Boy Riding Bicycle',
    category: 'humans',
    keywords: ['boy bicycle', 'cycling', 'cycle ride', 'bicycle', 'cycle', 'bike', 'rohan', 'साइकिल', 'चला', 'राइड', 'लड़का साइकिल'],
    build: () => ({
      viewBox: { width: 240, height: 200 },
      paths: [
        { d: 'M14,174 L226,174', stroke: '#64748b', fill: 'none', strokeWidth: 3.5 },
        { d: 'M36,184 L68,184 M96,184 L132,184 M160,184 L194,184', stroke: '#94a3b8', fill: 'none', strokeWidth: 2 },
        { d: 'M64,116 A28,28 0 1,0 64,172 A28,28 0 1,0 64,116 Z', stroke: '#0f172a', fill: '#e2e8f0', strokeWidth: 4 },
        { d: 'M176,116 A28,28 0 1,0 176,172 A28,28 0 1,0 176,116 Z', stroke: '#0f172a', fill: '#e2e8f0', strokeWidth: 4 },
        { d: 'M64,116 L64,172 M36,144 L92,144 M176,116 L176,172 M148,144 L204,144', stroke: '#64748b', fill: 'none', strokeWidth: 1.5 },
        { d: 'M64,144 L106,144 L144,98 L92,98 Z', stroke: '#0284c7', fill: 'none', strokeWidth: 4 },
        { d: 'M144,98 L176,144 M144,98 L138,76 L158,74', stroke: '#0284c7', fill: 'none', strokeWidth: 4 },
        { d: 'M86,90 L102,90', stroke: '#0f172a', fill: 'none', strokeWidth: 4 },
        { d: 'M72,56 L92,58 L90,90 L70,86 Z', stroke: '#b45309', fill: '#f59e0b', strokeWidth: 2.5 },
        { d: 'M92,54 L114,56 L110,96 L88,92 Z', stroke: '#0f172a', fill: '#38bdf8', strokeWidth: 3 },
        { d: 'M106,20 A16,16 0 1,0 106,52 A16,16 0 1,0 106,20 Z', stroke: '#0f172a', fill: '#fed7aa', strokeWidth: 3 },
        { d: 'M92,30 Q106,12 120,28', stroke: '#1e293b', fill: '#1e293b', strokeWidth: 3 },
        { d: 'M111,34 A1.5,1.5 0 1,0 111,37 A1.5,1.5 0 1,0 111,34 Z M105,43 Q112,47 117,42', stroke: '#0f172a', fill: 'none', strokeWidth: 2 },
        { d: 'M112,64 L132,74 L148,74', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
        { d: 'M96,96 L114,122 L106,144', stroke: '#1e293b', fill: 'none', strokeWidth: 4 },
      ],
    }),
  },
  {
    id: 'school-building',
    label: 'School Building',
    category: 'educational',
    keywords: ['school', 'college', 'vidyalaya', 'campus', 'class', 'स्कूल', 'विद्यालय', 'पाठशाला', 'कॉलेज'],
    build: () => ({
      viewBox: { width: 240, height: 190 },
      paths: [
        { d: 'M120,10 L120,42 M120,12 L148,18 L120,26', stroke: '#dc2626', fill: '#fca5a5', strokeWidth: 2.5 },
        { d: 'M84,68 L120,38 L156,68 Z', stroke: '#b91c1c', fill: '#fecaca', strokeWidth: 3 },
        { d: 'M120,48 A8,8 0 1,0 120,64 A8,8 0 1,0 120,48 Z', stroke: '#0f172a', fill: '#ffffff', strokeWidth: 2 },
        { d: 'M24,68 L216,68 L216,166 L24,166 Z', stroke: '#0f172a', fill: '#fef3c7', strokeWidth: 3 },
        { d: 'M100,116 L140,116 L140,166 L100,166 Z M120,116 L120,166', stroke: '#78350f', fill: '#d97706', strokeWidth: 2.5 },
        { d: 'M42,88 L78,88 L78,116 L42,116 Z M162,88 L198,88 L198,116 L162,116 Z', stroke: '#0369a1', fill: '#bae6fd', strokeWidth: 2.5 },
        { d: 'M42,126 L78,126 L78,148 L42,148 Z M162,126 L198,126 L198,148 L162,148 Z', stroke: '#0369a1', fill: '#bae6fd', strokeWidth: 2.5 },
        { d: 'M88,82 L152,82 L152,102 L88,102 Z', stroke: '#0f172a', fill: '#ffffff', strokeWidth: 2 },
        { d: 'M10,166 L230,166', stroke: '#15803d', fill: 'none', strokeWidth: 3.5 },
      ],
    }),
  },
  {
    id: 'road-scenery',
    label: 'Road & Morning Sun',
    category: 'backgrounds',
    keywords: ['road', 'path', 'street', 'morning', 'way', 'journey', 'travel', 'सड़क', 'रास्ता', 'सुबह', 'धूप', 'जाता'],
    build: () => ({
      viewBox: { width: 280, height: 120 },
      paths: [
        { d: 'M236,16 A16,16 0 1,0 236,48 A16,16 0 1,0 236,16 Z', stroke: '#d97706', fill: '#fde047', strokeWidth: 2.5 },
        { d: 'M236,4 L236,11 M210,32 L217,32 M255,32 L262,32 M218,14 L223,19 M250,19 L255,14', stroke: '#f59e0b', fill: 'none', strokeWidth: 2 },
        { d: 'M10,74 Q75,54 140,70 Q210,54 270,74', stroke: '#16a34a', fill: 'none', strokeWidth: 2.5 },
        { d: 'M8,82 L272,82 L272,114 L8,114 Z', stroke: '#334155', fill: '#e2e8f0', strokeWidth: 2.5 },
        { d: 'M24,98 L60,98 M86,98 L122,98 M148,98 L184,98 M210,98 L246,98', stroke: '#475569', fill: 'none', strokeWidth: 3 },
      ],
    }),
  },
  {
    id: 'boy-student',
    label: 'Boy / Student with Backpack',
    category: 'humans',
    keywords: ['boy', 'kid', 'child', 'student', 'rohan', 'son', 'लड़का', 'बच्चा', 'छात्र', 'बेटा', 'रोहन'],
    build: () => ({
      viewBox: { width: 180, height: 220 },
      paths: [
        { d: 'M90,22 A22,22 0 1,0 90,66 A22,22 0 1,0 90,22 Z', stroke: '#0f172a', fill: '#fed7aa', strokeWidth: 3 },
        { d: 'M68,36 Q90,12 112,34', stroke: '#1e293b', fill: '#1e293b', strokeWidth: 3 },
        { d: 'M82,42 L82,45 M98,42 L98,45 M82,53 Q90,60 98,53', stroke: '#0f172a', fill: 'none', strokeWidth: 2.5 },
        { d: 'M64,72 L116,72 L120,140 L60,140 Z', stroke: '#0f172a', fill: '#38bdf8', strokeWidth: 3 },
        { d: 'M48,78 L64,78 L64,122 L48,122 Z', stroke: '#b45309', fill: '#f59e0b', strokeWidth: 2.5 },
        { d: 'M64,80 L44,120 M116,80 L138,118', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
        { d: 'M74,140 L70,198 M106,140 L110,198', stroke: '#1e293b', fill: 'none', strokeWidth: 4 },
        { d: 'M60,198 L76,198 M106,198 L122,198', stroke: '#0f172a', fill: 'none', strokeWidth: 4 },
      ],
    }),
  },
  {
    id: 'girl-student',
    label: 'Girl / Student',
    category: 'humans',
    keywords: ['girl', 'daughter', 'sister', 'woman', 'female', 'लड़की', 'बेटी', 'बहन', 'छात्रा', 'महिला'],
    build: () => ({
      viewBox: { width: 180, height: 220 },
      paths: [
        { d: 'M90,22 A22,22 0 1,0 90,66 A22,22 0 1,0 90,22 Z', stroke: '#0f172a', fill: '#fed7aa', strokeWidth: 3 },
        { d: 'M64,46 Q68,14 90,14 Q112,14 116,46', stroke: '#1e293b', fill: 'none', strokeWidth: 4 },
        { d: 'M82,42 L82,45 M98,42 L98,45 M82,53 Q90,60 98,53', stroke: '#0f172a', fill: 'none', strokeWidth: 2.5 },
        { d: 'M70,72 L110,72 L128,150 L52,150 Z', stroke: '#0f172a', fill: '#f472b6', strokeWidth: 3 },
        { d: 'M70,78 L46,118 M110,78 L134,118', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
        { d: 'M76,150 L74,200 M104,150 L106,200', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
      ],
    }),
  },
  {
    id: 'classroom-study',
    label: 'Classroom & Study Board',
    category: 'educational',
    keywords: ['classroom', 'study', 'lesson', 'learn', 'board', 'exam', 'कक्षा', 'पढ़ता', 'सीखता', 'अध्ययन'],
    build: () => ({
      viewBox: { width: 220, height: 170 },
      paths: [
        { d: 'M24,20 L196,20 L196,116 L24,116 Z', stroke: '#78350f', fill: '#166534', strokeWidth: 4 },
        { d: 'M46,46 L124,46 M46,66 L158,66 M46,86 L104,86', stroke: '#f8fafc', fill: 'none', strokeWidth: 3 },
        { d: 'M148,38 L178,38 L178,62 L148,62 Z', stroke: '#fde047', fill: 'none', strokeWidth: 2 },
        { d: 'M62,116 L50,154 M158,116 L170,154 M110,116 L110,154', stroke: '#78350f', fill: 'none', strokeWidth: 3.5 },
      ],
    }),
  },
  {
    id: 'farmer-field',
    label: 'Farmer & Green Village',
    category: 'humans',
    keywords: ['farmer', 'farm', 'crop', 'village', 'field', 'agriculture', 'किसान', 'खेत', 'गांव', 'फसल'],
    build: () => ({
      viewBox: { width: 210, height: 200 },
      paths: [
        { d: 'M52,32 Q90,10 128,32 Z', stroke: '#b45309', fill: '#fde047', strokeWidth: 3 },
        { d: 'M90,32 A18,18 0 1,0 90,68 A18,18 0 1,0 90,32 Z', stroke: '#0f172a', fill: '#fed7aa', strokeWidth: 3 },
        { d: 'M66,74 L114,74 L118,136 L62,136 Z', stroke: '#0f172a', fill: '#86efac', strokeWidth: 3 },
        { d: 'M74,136 L70,186 M106,136 L110,186', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
        { d: 'M114,82 L152,66 L152,186', stroke: '#78350f', fill: 'none', strokeWidth: 3.5 },
        { d: 'M16,186 L194,186', stroke: '#15803d', fill: 'none', strokeWidth: 3.5 },
        { d: 'M24,186 L24,158 M36,186 L36,154 M170,186 L170,156 M182,186 L182,158', stroke: '#16a34a', fill: 'none', strokeWidth: 2.5 },
      ],
    }),
  },
  {
    id: 'doctor-hospital',
    label: 'Doctor / Health Care',
    category: 'humans',
    keywords: ['doctor', 'hospital', 'health', 'medical', 'medicine', 'clinic', 'डॉक्टर', 'अस्पताल', 'स्वास्थ्य', 'इलाज'],
    build: () => ({
      viewBox: { width: 200, height: 200 },
      paths: [
        { d: 'M70,22 A20,20 0 1,0 70,62 A20,20 0 1,0 70,22 Z', stroke: '#0f172a', fill: '#fed7aa', strokeWidth: 3 },
        { d: 'M44,68 L96,68 L102,148 L38,148 Z', stroke: '#0f172a', fill: '#ffffff', strokeWidth: 3 },
        { d: 'M54,68 Q70,104 86,68', stroke: '#0284c7', fill: 'none', strokeWidth: 3 },
        { d: 'M54,148 L52,188 M86,148 L88,188', stroke: '#1e293b', fill: 'none', strokeWidth: 3.5 },
        { d: 'M122,56 L182,56 L182,148 L122,148 Z', stroke: '#0f172a', fill: '#f1f5f9', strokeWidth: 3 },
        { d: 'M152,74 L152,106 M136,90 L168,90', stroke: '#dc2626', fill: 'none', strokeWidth: 5 },
      ],
    }),
  },
  {
    id: 'friends-playing',
    label: 'Friends & Teamwork',
    category: 'humans',
    keywords: ['friends', 'team', 'together', 'play', 'happy', 'दोस्त', 'मित्र', 'साथ', 'खेल', 'टीम'],
    build: () => ({
      viewBox: { width: 220, height: 190 },
      paths: [
        { d: 'M64,30 A16,16 0 1,0 64,62 A16,16 0 1,0 64,30 Z', stroke: '#0f172a', fill: '#fed7aa', strokeWidth: 3 },
        { d: 'M44,68 L84,68 L88,128 L40,128 Z', stroke: '#0f172a', fill: '#bae6fd', strokeWidth: 3 },
        { d: 'M52,128 L48,172 M76,128 L80,172', stroke: '#0f172a', fill: 'none', strokeWidth: 3 },
        { d: 'M156,30 A16,16 0 1,0 156,62 A16,16 0 1,0 156,30 Z', stroke: '#0f172a', fill: '#fed7aa', strokeWidth: 3 },
        { d: 'M136,68 L176,68 L180,128 L132,128 Z', stroke: '#0f172a', fill: '#bbf7d0', strokeWidth: 3 },
        { d: 'M144,128 L140,172 M168,128 L172,172', stroke: '#0f172a', fill: 'none', strokeWidth: 3 },
        { d: 'M84,78 L110,92 L136,78', stroke: '#0f172a', fill: 'none', strokeWidth: 3 },
      ],
    }),
  },
  {
    id: 'trophy-award',
    label: 'Trophy / Winner / Goal',
    category: 'business',
    keywords: ['trophy', 'win', 'winner', 'award', 'prize', 'best', 'top', 'जीत', 'पुरस्कार', 'इनाम', 'लक्ष्य'],
    build: () => ({
      viewBox: { width: 180, height: 190 },
      paths: [
        { d: 'M54,26 L126,26 L116,94 Q90,116 64,94 Z', stroke: '#b45309', fill: '#fde047', strokeWidth: 3.5 },
        { d: 'M54,36 Q28,36 32,64 Q36,84 58,80 M126,36 Q152,36 148,64 Q144,84 122,80', stroke: '#b45309', fill: 'none', strokeWidth: 3 },
        { d: 'M90,106 L90,142 M60,142 L120,142 L126,162 L54,162 Z', stroke: '#78350f', fill: '#f59e0b', strokeWidth: 3 },
      ],
    }),
  },
];

export function generateProceduralAsset(
  blueprintId: string,
  params?: Record<string, string | number | boolean>
): AssetItem {
  const bp = PROCEDURAL_BLUEPRINTS.find((b) => b.id === blueprintId) ?? PROCEDURAL_BLUEPRINTS[0];
  const generated = bp.build(params);
  return {
    id: `proc-${bp.id}-${Date.now()}`,
    name: `${bp.label} (Generated)`,
    tags: [...bp.keywords, 'procedural', 'vector'],
    category: bp.category,
    source: 'procedural',
    license: 'MIT (Generated In-App)',
    attribution: 'Generated procedurally by KalamDraw Studio',
    sourceUrl: '',
    viewBox: generated.viewBox,
    paths: generated.paths,
  };
}

/**
 * Matches a natural-language English or Hindi concept query to the best
 * procedural vector blueprint, or builds a labelled custom infographic card
 * so it NEVER returns meaningless random scribbles.
 */
export function generateProceduralByConcept(query: string): AssetItem {
  const q = query.toLowerCase().trim();
  let bestScore = 0;
  let bestBp: ProceduralBlueprint | null = null;

  for (const bp of PROCEDURAL_BLUEPRINTS) {
    let score = 0;
    for (const kw of bp.keywords) {
      if (q.includes(kw.toLowerCase())) {
        score += kw.length + 4;
      }
    }
    if (bp.label.toLowerCase().includes(q)) score += 6;
    if (score > bestScore) {
      bestScore = score;
      bestBp = bp;
    }
  }

  if (bestBp) {
    return generateProceduralAsset(bestBp.id);
  }

  // Meaningful structured concept badge / diagram fallback (never random shapes)
  const paths: VectorPathData[] = [
    { d: 'M18,24 L182,24 Q194,24 194,36 L194,136 Q194,148 182,148 L18,148 Q6,148 6,136 L6,36 Q6,24 18,24 Z', stroke: '#0284c7', fill: '#f0f9ff', strokeWidth: 3 },
    { d: 'M24,52 L176,52', stroke: '#bae6fd', fill: 'none', strokeWidth: 2 },
    { d: 'M34,82 A14,14 0 1,0 62,82 A14,14 0 1,0 34,82 Z', stroke: '#0369a1', fill: '#bae6fd', strokeWidth: 2.5 },
    { d: 'M76,76 L166,76 M76,94 L148,94 M76,112 L160,112', stroke: '#0f172a', fill: 'none', strokeWidth: 3 },
  ];

  return {
    id: `proc-concept-${Date.now()}`,
    name: `${query.slice(0, 28)} (Diagram)`,
    tags: [q, 'diagram', 'procedural'],
    category: 'educational',
    source: 'procedural',
    license: 'MIT (Generated In-App)',
    attribution: 'Generated procedurally by KalamDraw Studio',
    sourceUrl: '',
    viewBox: { width: 200, height: 170 },
    paths,
  };
}

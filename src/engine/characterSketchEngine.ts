import type { AssetItem, VectorPathData } from '../types/studio';
import type {
  CharacterActionPose,
  CharacterRegistryEntry,
  EnvironmentSceneId,
  HybridAnimationStyle,
} from '../types/storyboard';

/**
 * Applies Classic Whiteboard, Black & White Cinematic, or Selective Color treatment
 * to vector stroke/fill paths while preserving character/environment geometry.
 */
export function applyHybridVisualTreatment(
  paths: VectorPathData[],
  style: HybridAnimationStyle,
  isDarkBoard = false
): VectorPathData[] {
  const defaultInk = isDarkBoard ? '#f8fafc' : '#0f172a';
  return paths.map((p) => {
    if (style === 'bw-cinematic') {
      const hasFill = p.fill && p.fill !== 'none';
      const monoFill = !hasFill
        ? 'none'
        : isDarkBoard
        ? '#1e293b'
        : p.fill === '#1e293b' || p.fill === '#0f172a'
        ? '#18181b'
        : '#e4e4e7';
      return {
        ...p,
        stroke: isDarkBoard ? '#f4f4f5' : '#09090b',
        fill: monoFill,
        strokeWidth: (p.strokeWidth ?? 2.8) + 0.4,
      };
    }
    if (style === 'classic-whiteboard') {
      return {
        ...p,
        stroke: isDarkBoard && (!p.stroke || p.stroke === '#0f172a') ? '#f8fafc' : p.stroke || defaultInk,
        fill: p.fill && p.fill !== 'none' ? (isDarkBoard ? '#1e293b' : '#ffffff') : 'none',
      };
    }
    // selective-color: vibrant accent fills + crisp ink outlines
    return {
      ...p,
      stroke: isDarkBoard && (!p.stroke || p.stroke === '#0f172a') ? '#f8fafc' : p.stroke || defaultInk,
    };
  });
}

function buildHairPaths(character: CharacterRegistryEntry, cx: number, cy: number): VectorPathData[] {
  if (character.hairStyle === 'ponytail') {
    return [
      {
        d: `M${cx - 20},${cy + 4} Q${cx},${cy - 24} ${cx + 20},${cy + 4}`,
        stroke: character.hairColor,
        fill: character.hairColor,
        strokeWidth: 3,
      },
      {
        d: `M${cx - 20},${cy + 2} Q${cx - 32},${cy + 14} ${cx - 26},${cy + 30}`,
        stroke: character.hairColor,
        fill: 'none',
        strokeWidth: 4.5,
      },
    ];
  }
  if (character.hairStyle === 'hat') {
    return [
      {
        d: `M${cx - 28},${cy - 6} Q${cx},${cy - 28} ${cx + 28},${cy - 6} Z`,
        stroke: '#92400e',
        fill: '#fde047',
        strokeWidth: 3,
      },
    ];
  }
  if (character.hairStyle === 'parted') {
    return [
      {
        d: `M${cx - 19},${cy - 2} Q${cx - 4},${cy - 22} ${cx + 19},${cy - 2} Q${cx},${cy - 10} ${cx - 19},${cy - 2} Z`,
        stroke: character.hairColor,
        fill: character.hairColor,
        strokeWidth: 2.5,
      },
    ];
  }
  // short-spiky default (distinctive, consistent hairstyle for boy/student)
  return [
    {
      d: `M${cx - 19},${cy - 3} L${cx - 12},${cy - 18} L${cx - 2},${cy - 12} L${cx + 5},${cy - 20} L${cx + 14},${cy - 11} L${cx + 20},${cy - 3} Z`,
      stroke: character.hairColor,
      fill: character.hairColor,
      strokeWidth: 2.5,
    },
  ];
}

function buildFacePaths(cx: number, cy: number, happy = true): VectorPathData[] {
  return [
    {
      d: `M${cx - 7},${cy - 2} L${cx - 7},${cy + 1} M${cx + 7},${cy - 2} L${cx + 7},${cy + 1}`,
      stroke: '#0f172a',
      fill: 'none',
      strokeWidth: 2.5,
    },
    {
      d: happy
        ? `M${cx - 7},${cy + 8} Q${cx},${cy + 14} ${cx + 7},${cy + 8}`
        : `M${cx - 6},${cy + 10} L${cx + 6},${cy + 10}`,
      stroke: '#0f172a',
      fill: 'none',
      strokeWidth: 2.2,
    },
  ];
}

/**
 * Generates a pose-specific hand-drawn character sketch keyed strictly to the
 * CharacterRegistryEntry so skin, hair, shirt, pants, and accessory remain
 * consistent across Scenes 1..N while changing action & pose faithfully.
 */
export function generateCharacterPoseAsset(
  character: CharacterRegistryEntry,
  pose: CharacterActionPose,
  style: HybridAnimationStyle = 'selective-color',
  isDarkBoard = false
): AssetItem {
  const paths: VectorPathData[] = [];
  let viewBox = { width: 240, height: 230 };

  const skin = character.skinTone;
  const shirt = character.shirtColor;
  const pants = character.pantsColor;

  if (pose === 'waking-up') {
    viewBox = { width: 260, height: 220 };
    // Bed frame & headboard + pillow + blanket with character sitting up stretching awake
    paths.push(
      { d: 'M24,62 L24,186 M232,108 L232,186 M24,154 L232,154', stroke: '#78350f', fill: 'none', strokeWidth: 4.5 },
      { d: 'M28,66 L44,66 L44,150 L28,150 Z', stroke: '#78350f', fill: '#d97706', strokeWidth: 2.5 },
      // Pillow behind Rohan
      { d: 'M46,102 Q72,94 94,104 L94,132 L46,132 Z', stroke: '#475569', fill: '#f8fafc', strokeWidth: 2.5 },
      // Character head + hair sitting up
      { d: 'M102,54 A19,19 0 1,0 102,92 A19,19 0 1,0 102,54 Z', stroke: '#0f172a', fill: skin, strokeWidth: 3 },
      ...buildHairPaths(character, 102, 73),
      ...buildFacePaths(102, 73, true),
      // Upper torso in character's exact shirt color
      { d: 'M82,96 L122,96 L128,136 L78,136 Z', stroke: '#0f172a', fill: shirt, strokeWidth: 3 },
      // Stretching morning arms raised!
      { d: 'M82,102 L58,76 L50,62 M122,102 L148,74 L156,58', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
      // Blanket covering lower body
      { d: 'M46,128 L224,128 Q232,128 232,138 L232,154 L46,154 Z', stroke: '#0369a1', fill: '#bae6fd', strokeWidth: 3 }
    );
  } else if (pose === 'getting-ready') {
    viewBox = { width: 250, height: 230 };
    // Character grooming/fixing shirt next to vanity mirror & brush/comb
    paths.push(
      // Mirror on right
      { d: 'M158,24 L224,24 L224,126 L158,126 Z', stroke: '#0369a1', fill: '#e0f2fe', strokeWidth: 3.5 },
      { d: 'M172,40 L188,56 M174,58 L194,78', stroke: '#ffffff', fill: 'none', strokeWidth: 2 },
      // Shelf/sink below mirror
      { d: 'M150,128 L232,128 L232,196 L150,196', stroke: '#475569', fill: '#f1f5f9', strokeWidth: 3 },
      // Toothbrush cup / comb on shelf
      { d: 'M162,104 L176,104 L174,128 L164,128 Z', stroke: '#0f172a', fill: '#fde047', strokeWidth: 2 },
      // Character standing neatly adjusting uniform/collar
      { d: 'M84,26 A20,20 0 1,0 84,66 A20,20 0 1,0 84,26 Z', stroke: '#0f172a', fill: skin, strokeWidth: 3 },
      ...buildHairPaths(character, 84, 46),
      ...buildFacePaths(84, 46, true),
      { d: 'M60,72 L108,72 L114,142 L54,142 Z', stroke: '#0f172a', fill: shirt, strokeWidth: 3 },
      // Collar + adjusting arms
      { d: 'M76,72 L84,84 L92,72', stroke: '#ffffff', fill: 'none', strokeWidth: 2.5 },
      { d: 'M60,78 L46,104 L68,94 M108,78 L124,102 L102,92', stroke: '#0f172a', fill: 'none', strokeWidth: 3.2 },
      { d: 'M68,142 L66,204 M100,142 L102,204', stroke: pants, fill: 'none', strokeWidth: 5 },
      { d: 'M56,204 L74,204 M98,204 L116,204', stroke: '#0f172a', fill: 'none', strokeWidth: 4 }
    );
  } else if (pose === 'picking-up-bag') {
    viewBox = { width: 250, height: 230 };
    // Character reaching down / lifting school backpack
    paths.push(
      { d: 'M92,36 A20,20 0 1,0 92,76 A20,20 0 1,0 92,36 Z', stroke: '#0f172a', fill: skin, strokeWidth: 3 },
      ...buildHairPaths(character, 92, 56),
      ...buildFacePaths(92, 56, true),
      { d: 'M68,80 L114,84 L110,148 L62,144 Z', stroke: '#0f172a', fill: shirt, strokeWidth: 3 },
      // Left arm extended down grabbing school bag handle
      { d: 'M114,88 L148,120 L156,142', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
      { d: 'M66,88 L50,124', stroke: '#0f172a', fill: 'none', strokeWidth: 3.2 },
      // Detailed School Backpack being lifted
      { d: 'M146,136 L194,136 Q204,136 204,148 L204,196 L142,196 L142,148 Q142,136 146,136 Z', stroke: '#9a3412', fill: '#f59e0b', strokeWidth: 3.2 },
      { d: 'M162,136 Q173,118 184,136', stroke: '#78350f', fill: 'none', strokeWidth: 3 },
      { d: 'M152,162 L194,162 L194,186 L152,186 Z', stroke: '#9a3412', fill: '#fde047', strokeWidth: 2 },
      // Legs & floor
      { d: 'M74,146 L70,204 M100,148 L108,204', stroke: pants, fill: 'none', strokeWidth: 5 },
      { d: 'M24,206 L226,206', stroke: '#64748b', fill: 'none', strokeWidth: 2.5 }
    );
  } else if (pose === 'walking' || pose === 'entering-room') {
    viewBox = { width: 220, height: 230 };
    // Dynamic striding walking character with backpack (if accessory matches)
    if (character.accessory === 'backpack') {
      paths.push({
        d: 'M60,82 L82,82 L80,130 L56,126 Z',
        stroke: '#9a3412',
        fill: '#f59e0b',
        strokeWidth: 2.8,
      });
    }
    paths.push(
      { d: 'M106,24 A20,20 0 1,0 106,64 A20,20 0 1,0 106,24 Z', stroke: '#0f172a', fill: skin, strokeWidth: 3 },
      ...buildHairPaths(character, 106, 44),
      ...buildFacePaths(108, 44, true),
      { d: 'M82,70 L124,70 L128,140 L78,140 Z', stroke: '#0f172a', fill: shirt, strokeWidth: 3 },
      // Swinging arms
      { d: 'M82,78 L58,112 M124,78 L152,108', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
      // Walking stride legs
      { d: 'M92,140 L68,202 M114,140 L142,198', stroke: pants, fill: 'none', strokeWidth: 5.5 },
      // Shoes
      { d: 'M56,202 L76,202 M138,198 L158,198', stroke: '#0f172a', fill: 'none', strokeWidth: 4.5 }
    );
  } else if (pose === 'cycling') {
    viewBox = { width: 250, height: 210 };
    paths.push(
      { d: 'M14,180 L236,180', stroke: '#64748b', fill: 'none', strokeWidth: 3.5 },
      { d: 'M64,122 A28,28 0 1,0 64,178 A28,28 0 1,0 64,122 Z', stroke: '#0f172a', fill: '#e2e8f0', strokeWidth: 4 },
      { d: 'M176,122 A28,28 0 1,0 176,178 A28,28 0 1,0 176,122 Z', stroke: '#0f172a', fill: '#e2e8f0', strokeWidth: 4 },
      { d: 'M64,150 L108,150 L144,104 L94,104 Z M144,104 L176,150 M144,104 L138,80 L158,78', stroke: '#0284c7', fill: 'none', strokeWidth: 4 },
      ...(character.accessory === 'backpack'
        ? [{ d: 'M72,62 L92,64 L90,94 L70,90 Z', stroke: '#9a3412', fill: '#f59e0b', strokeWidth: 2.5 }]
        : []),
      { d: 'M92,60 L114,62 L110,102 L88,98 Z', stroke: '#0f172a', fill: shirt, strokeWidth: 3 },
      { d: 'M106,24 A17,17 0 1,0 106,58 A17,17 0 1,0 106,24 Z', stroke: '#0f172a', fill: skin, strokeWidth: 3 },
      ...buildHairPaths(character, 106, 41),
      ...buildFacePaths(108, 41, true),
      { d: 'M112,70 L132,80 L148,80', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
      { d: 'M96,102 L114,128 L106,150', stroke: pants, fill: 'none', strokeWidth: 4.5 }
    );
  } else if (pose === 'sitting-studying' || pose === 'reading-book') {
    viewBox = { width: 240, height: 220 };
    paths.push(
      // Desk
      { d: 'M40,144 L204,144 L204,158 L40,158 Z', stroke: '#78350f', fill: '#f59e0b', strokeWidth: 3 },
      { d: 'M54,158 L54,206 M190,158 L190,206', stroke: '#78350f', fill: 'none', strokeWidth: 4 },
      // Open book on desk
      { d: 'M118,122 Q142,114 162,124 Q182,114 202,122 L202,144 L118,144 Z', stroke: '#0f172a', fill: '#fefce8', strokeWidth: 2.5 },
      { d: 'M162,124 L162,144', stroke: '#0f172a', fill: 'none', strokeWidth: 2 },
      // Character seated behind desk
      { d: 'M84,42 A20,20 0 1,0 84,82 A20,20 0 1,0 84,42 Z', stroke: '#0f172a', fill: skin, strokeWidth: 3 },
      ...buildHairPaths(character, 84, 62),
      ...buildFacePaths(86, 62, true),
      { d: 'M60,88 L108,88 L112,144 L56,144 Z', stroke: '#0f172a', fill: shirt, strokeWidth: 3 },
      { d: 'M102,96 L132,128', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 }
    );
  } else if (pose === 'working-laptop') {
    viewBox = { width: 250, height: 220 };
    paths.push(
      { d: 'M36,148 L218,148', stroke: '#475569', fill: 'none', strokeWidth: 4 },
      { d: 'M134,92 L204,92 L198,140 L128,140 Z', stroke: '#0f172a', fill: '#1e293b', strokeWidth: 3 },
      { d: 'M140,98 L196,98 L192,134 L136,134 Z', stroke: '#38bdf8', fill: '#e0f2fe', strokeWidth: 2 },
      { d: 'M122,140 L206,140 L214,148 L116,148 Z', stroke: '#0f172a', fill: '#cbd5e1', strokeWidth: 2.5 },
      { d: 'M78,46 A20,20 0 1,0 78,86 A20,20 0 1,0 78,46 Z', stroke: '#0f172a', fill: skin, strokeWidth: 3 },
      ...buildHairPaths(character, 78, 66),
      ...buildFacePaths(80, 66, true),
      { d: 'M56,92 L102,92 L106,148 L52,148 Z', stroke: '#0f172a', fill: shirt, strokeWidth: 3 },
      { d: 'M98,100 L128,136', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 }
    );
  } else if (pose === 'presenting-chart' || pose === 'writing-board') {
    viewBox = { width: 220, height: 230 };
    paths.push(
      { d: 'M94,24 A21,21 0 1,0 94,66 A21,21 0 1,0 94,24 Z', stroke: '#0f172a', fill: skin, strokeWidth: 3 },
      ...buildHairPaths(character, 94, 45),
      ...buildFacePaths(94, 45, true),
      { d: 'M68,72 L120,72 L126,144 L62,144 Z', stroke: '#0f172a', fill: shirt, strokeWidth: 3 },
      ...(character.accessory === 'briefcase'
        ? [{ d: 'M32,126 L62,126 L62,156 L32,156 Z', stroke: '#78350f', fill: '#b45309', strokeWidth: 2.5 }]
        : []),
      { d: 'M68,80 L48,124 M120,80 L166,54 L188,36', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
      { d: 'M78,144 L74,206 M110,144 L114,206', stroke: pants, fill: 'none', strokeWidth: 5 }
    );
  } else if (pose === 'celebrating') {
    viewBox = { width: 220, height: 230 };
    paths.push(
      { d: 'M110,30 A21,21 0 1,0 110,72 A21,21 0 1,0 110,30 Z', stroke: '#0f172a', fill: skin, strokeWidth: 3 },
      ...buildHairPaths(character, 110, 51),
      ...buildFacePaths(110, 51, true),
      { d: 'M84,78 L136,78 L142,146 L78,146 Z', stroke: '#0f172a', fill: shirt, strokeWidth: 3 },
      // Victory raised arms
      { d: 'M84,84 L52,44 L44,28 M136,84 L168,44 L176,28', stroke: '#0f172a', fill: 'none', strokeWidth: 3.8 },
      { d: 'M94,146 L90,206 M126,146 L130,206', stroke: pants, fill: 'none', strokeWidth: 5 }
    );
  } else if (pose === 'thinking') {
    viewBox = { width: 220, height: 230 };
    paths.push(
      { d: 'M86,44 A20,20 0 1,0 86,84 A20,20 0 1,0 86,44 Z', stroke: '#0f172a', fill: skin, strokeWidth: 3 },
      ...buildHairPaths(character, 86, 64),
      ...buildFacePaths(86, 64, false),
      { d: 'M62,90 L110,90 L116,154 L56,154 Z', stroke: '#0f172a', fill: shirt, strokeWidth: 3 },
      { d: 'M62,96 L46,132 L66,138 M110,96 L118,78 L96,74', stroke: '#0f172a', fill: 'none', strokeWidth: 3.2 },
      { d: 'M72,154 L68,208 M100,154 L104,208', stroke: pants, fill: 'none', strokeWidth: 5 },
      { d: 'M134,46 A6,6 0 1,0 134,58 A6,6 0 1,0 134,46 Z M162,16 A22,22 0 1,0 162,60 A22,22 0 1,0 162,16 Z', stroke: '#0284c7', fill: '#fef08a', strokeWidth: 2.5 }
    );
  } else {
    // standing-talking / farming / treating-patient generic expressive character pose
    viewBox = { width: 220, height: 230 };
    paths.push(
      ...(character.accessory === 'backpack'
        ? [{ d: 'M64,78 L80,78 L80,124 L62,124 Z', stroke: '#9a3412', fill: '#f59e0b', strokeWidth: 2.5 }]
        : []),
      { d: 'M106,24 A21,21 0 1,0 106,66 A21,21 0 1,0 106,24 Z', stroke: '#0f172a', fill: skin, strokeWidth: 3 },
      ...buildHairPaths(character, 106, 45),
      ...buildFacePaths(106, 45, true),
      { d: 'M80,72 L132,72 L136,144 L76,144 Z', stroke: '#0f172a', fill: shirt, strokeWidth: 3 },
      ...(character.accessory === 'stethoscope'
        ? [{ d: 'M90,72 Q106,106 122,72', stroke: '#0284c7', fill: 'none', strokeWidth: 3 }]
        : []),
      { d: 'M80,80 L58,120 M132,80 L156,112', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
      { d: 'M90,144 L86,206 M122,144 L126,206', stroke: pants, fill: 'none', strokeWidth: 5 }
    );
  }

  const poseTitleMap: Record<CharacterActionPose, string> = {
    'waking-up': 'Waking Up in Bed',
    'getting-ready': 'Getting Ready',
    'picking-up-bag': 'Picking Up School Bag',
    walking: 'Walking',
    cycling: 'Cycling / Bicycle',
    'entering-room': 'Entering Room',
    'sitting-studying': 'Studying at Desk',
    'reading-book': 'Reading Book',
    'writing-board': 'Writing on Board',
    thinking: 'Thinking',
    'presenting-chart': 'Presenting Chart',
    'working-laptop': 'Working on Laptop',
    celebrating: 'Celebrating Success',
    'standing-talking': 'Explaining Concept',
    farming: 'Farming',
    'treating-patient': 'Treating Patient',
  };

  return {
    id: `charpose-${character.id}-${pose}`,
    projectId: character.projectId,
    name: `${character.name} (${poseTitleMap[pose] ?? pose})`,
    tags: [character.name.toLowerCase(), pose, 'character', 'continuity'],
    category: 'humans',
    source: 'procedural',
    license: 'MIT (KalamDraw Character Continuity)',
    attribution: `Character Registry: ${character.name}`,
    sourceUrl: '',
    viewBox,
    paths: applyHybridVisualTreatment(paths, style, isDarkBoard),
  };
}

/**
 * Generates an environment/room/backdrop sketch matching the exact story location.
 */
export function generateEnvironmentAsset(
  environmentId: EnvironmentSceneId,
  projectId: string,
  style: HybridAnimationStyle = 'selective-color',
  isDarkBoard = false
): AssetItem | null {
  if (environmentId === 'none') return null;

  let name = 'Environment Backdrop';
  let viewBox = { width: 320, height: 180 };
  let paths: VectorPathData[] = [];

  switch (environmentId) {
    case 'bedroom-morning':
      name = 'Bedroom & Morning Window';
      viewBox = { width: 320, height: 180 };
      paths = [
        // Room floor & corner
        { d: 'M12,158 L308,158', stroke: '#64748b', fill: 'none', strokeWidth: 3 },
        // Window with morning sunlight!
        { d: 'M208,18 L292,18 L292,98 L208,98 Z', stroke: '#0369a1', fill: '#e0f2fe', strokeWidth: 3 },
        { d: 'M250,18 L250,98 M208,58 L292,58', stroke: '#0369a1', fill: 'none', strokeWidth: 2 },
        // Morning sun outside window + rays
        { d: 'M268,28 A12,12 0 1,0 268,52 A12,12 0 1,0 268,28 Z', stroke: '#d97706', fill: '#fde047', strokeWidth: 2.5 },
        { d: 'M204,98 L166,136 M236,98 L204,136', stroke: '#f59e0b', fill: 'none', strokeWidth: 2 },
        // Nightstand + alarm clock
        { d: 'M24,110 L76,110 L76,158 L24,158 Z', stroke: '#78350f', fill: '#fef3c7', strokeWidth: 2.5 },
        { d: 'M50,82 A12,12 0 1,0 50,106 A12,12 0 1,0 50,82 Z', stroke: '#dc2626', fill: '#ffffff', strokeWidth: 2.5 },
        { d: 'M50,94 L50,87 M50,94 L56,94', stroke: '#0f172a', fill: 'none', strokeWidth: 2 },
      ];
      break;

    case 'dressing-mirror':
      name = 'Home Dressing Room';
      viewBox = { width: 300, height: 170 };
      paths = [
        { d: 'M16,150 L284,150', stroke: '#64748b', fill: 'none', strokeWidth: 3 },
        // Doorway & wardrobe
        { d: 'M20,24 L92,24 L92,150 L20,150 Z M56,24 L56,150', stroke: '#78350f', fill: '#fef3c7', strokeWidth: 3 },
        // Wall clock
        { d: 'M136,28 A16,16 0 1,0 136,60 A16,16 0 1,0 136,28 Z', stroke: '#0f172a', fill: '#ffffff', strokeWidth: 2.5 },
      ];
      break;

    case 'home-hallway':
      name = 'Home Hallway & Front Door';
      viewBox = { width: 300, height: 170 };
      paths = [
        { d: 'M14,152 L286,152', stroke: '#64748b', fill: 'none', strokeWidth: 3 },
        { d: 'M206,22 L276,22 L276,152 L206,152 Z', stroke: '#78350f', fill: '#fde68a', strokeWidth: 3 },
        { d: 'M218,86 A4,4 0 1,0 218,94 A4,4 0 1,0 218,86 Z', stroke: '#0f172a', fill: '#0f172a', strokeWidth: 2 },
        // Coat rack / wall frame
        { d: 'M32,34 L88,34 L88,76 L32,76 Z', stroke: '#0284c7', fill: '#e0f2fe', strokeWidth: 2.5 },
      ];
      break;

    case 'classroom-interior':
      name = 'School Classroom Interior';
      viewBox = { width: 320, height: 180 };
      paths = [
        // Open classroom door on left + chalkboard + desks on right
        { d: 'M18,22 L74,22 L74,156 L18,156 Z M24,28 L60,36 L60,150 L24,156 Z', stroke: '#78350f', fill: '#fde68a', strokeWidth: 3 },
        // Classroom green/blackboard
        { d: 'M98,20 L294,20 L294,104 L98,104 Z', stroke: '#78350f', fill: '#166534', strokeWidth: 4 },
        { d: 'M122,46 L212,46 M122,68 L244,68 M122,88 L184,88', stroke: '#f8fafc', fill: 'none', strokeWidth: 2.5 },
        // Student desks row
        { d: 'M118,128 L182,128 L182,158 M208,128 L272,128 L272,158', stroke: '#b45309', fill: 'none', strokeWidth: 3 },
        { d: 'M10,158 L310,158', stroke: '#475569', fill: 'none', strokeWidth: 3 },
      ];
      break;

    case 'road-street':
      name = 'Road & Morning Path';
      viewBox = { width: 320, height: 130 };
      paths = [
        { d: 'M272,16 A16,16 0 1,0 272,48 A16,16 0 1,0 272,16 Z', stroke: '#d97706', fill: '#fde047', strokeWidth: 2.5 },
        { d: 'M10,82 Q90,62 165,78 Q245,60 310,82', stroke: '#16a34a', fill: 'none', strokeWidth: 2.5 },
        { d: 'M8,90 L312,90 L312,124 L8,124 Z', stroke: '#334155', fill: '#e2e8f0', strokeWidth: 2.5 },
        { d: 'M26,107 L66,107 M94,107 L134,107 M162,107 L202,107 M230,107 L270,107', stroke: '#475569', fill: 'none', strokeWidth: 3 },
      ];
      break;

    case 'science-lab':
      name = 'Science & Water Cycle Stage';
      viewBox = { width: 300, height: 160 };
      paths = [
        // Clouds, rain & sun OR science horizon
        { d: 'M48,44 Q62,24 84,32 Q102,18 122,36 Q138,44 126,58 L54,58 Q40,58 48,44 Z', stroke: '#0284c7', fill: '#bae6fd', strokeWidth: 3 },
        { d: 'M64,66 L58,86 M86,66 L80,86 M108,66 L102,86', stroke: '#0284c7', fill: 'none', strokeWidth: 2.5 },
        { d: 'M234,20 A18,18 0 1,0 234,56 A18,18 0 1,0 234,20 Z', stroke: '#d97706', fill: '#fde047', strokeWidth: 2.5 },
        { d: 'M16,136 Q90,118 160,134 Q230,148 288,130', stroke: '#0369a1', fill: 'none', strokeWidth: 3.5 },
      ];
      break;

    case 'finance-board':
      name = 'Finance & Strategy Board';
      viewBox = { width: 300, height: 160 };
      paths = [
        { d: 'M16,144 L284,144', stroke: '#475569', fill: 'none', strokeWidth: 3 },
        { d: 'M36,24 L264,24 L264,132 L36,132 Z', stroke: '#334155', fill: '#f8fafc', strokeWidth: 3 },
        { d: 'M56,112 L96,92 L138,72 L198,42', stroke: '#16a34a', fill: 'none', strokeWidth: 3.5 },
      ];
      break;

    default:
      name = `Location (${environmentId})`;
      viewBox = { width: 300, height: 150 };
      paths = [
        { d: 'M14,130 L286,130', stroke: '#64748b', fill: 'none', strokeWidth: 3 },
        { d: 'M36,42 Q64,24 94,42', stroke: '#94a3b8', fill: 'none', strokeWidth: 2.5 },
      ];
      break;
  }

  return {
    id: `env-${projectId.slice(-6)}-${environmentId}`,
    projectId,
    name,
    tags: [environmentId, 'environment', 'scene'],
    category: 'backgrounds',
    source: 'procedural',
    license: 'MIT (KalamDraw Scene Engine)',
    attribution: 'KalamDraw Environment Sketch',
    sourceUrl: '',
    viewBox,
    paths: applyHybridVisualTreatment(paths, style, isDarkBoard),
  };
}

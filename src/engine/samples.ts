/**
 * Curated realistic educator samples for immediate 10-second inspection,
 * plus the published LSAT-1000 table from Rizopoulos (2006) for live verification.
 */

export type BeforeSample = {
  readonly id: string;
  readonly label: string;
  readonly subtitle: string;
  readonly quizText: string;
  readonly passageText: string;
};

export const ALGEBRA_SAMPLE: BeforeSample = {
  id: 'algebra',
  label: 'AI Algebra Quiz',
  subtitle: 'Wrong key, duplicate-value distractor, verified items, and a skipped radical',
  passageText: '',
  quizText: `1. Evaluate 3/4 + 1/8.
A) 7/8 *
B) 0.875
C) 5/8
D) 4/12

2. Solve for x: 2x + 5 = 13
A) x = 4
B) x = 9 *
C) x = 3
D) x = 6

3. Factor completely: x^2 - 9
A) (x - 3)(x + 3) *
B) (x - 3)^2
C) (x + 9)(x - 1)
D) x(x - 9)

4. Expand and simplify: (x + 2)^2
A) x^2 + 4x + 4 *
B) x^2 + 4
C) x^2 + 2x + 4
D) 2x + 4

5. Solve the quadratic equation: x^2 - 16 = 0
A) x = ±4 *
B) x = 4
C) x = 8
D) x = ±8

6. Simplify sqrt(72) in simplest radical form.
A) 6*sqrt(2) *
B) 36*sqrt(2)
C) 8*sqrt(3)
D) 3*sqrt(8)`,
};

export const READING_SAMPLE: BeforeSample = {
  id: 'reading',
  label: 'Reading Passage + Quiz',
  subtitle: 'Typography-folded quote, fabricated quote, catch-all, negative stem, and length bias',
  passageText: `During the 1930s, prolonged drought and deep plowing across the Southern Plains triggered black blizzards — dust storms thick enough to darken noon skies from Kansas to Washington, D.C.

In 1935, federal foresters launched the Shelterbelt Project to anchor topsoil against high plains winds. Crews planted strips of hardy trees across six states, pairing windbreaks with contour plowing so scarce rain stayed in the fields…

By 1942, more than 220 million trees stood along 18,600 miles of farmland. The shelterbelts did not end the drought, yet they cut surface wind speeds enough to help neighboring fields recover once normal rain returned.`,
  quizText: `1. Why does the passage describe 1930s dust storms as "black blizzards - dust storms thick enough to darken noon skies"?
A) To show how severe soil loss turned midday into darkness across huge distances *
B) To name a winter storm
C) To describe rain clouds
D) To explain river flooding

2. According to the passage, what did the Shelterbelt Project achieve by 1942?
A) It planted "over 400 million trees across ten western states" and permanently ended the drought across every Great Plains county *
B) It ended the drought in 1936
C) It replaced all wheat farms
D) It built concrete walls

3. Which of the following was not a method used alongside shelterbelts in the passage?
A) Planting hardy trees
B) Contour plowing
C) Irrigating from the Mississippi River *
D) All of the above

4. In paragraph 2, federal foresters planted windbreaks to "anchor topsoil against high plains winds" so that:
A) Scarce rainwater could stay in the fields instead of blowing away with loose soil *
B) Towns could harvest lumber
C) Cattle could cross rivers {{grade_hint}}
D) Highways stayed clear

5. What happened to neighboring fields once normal rain returned?
A) Lower wind speeds helped the soil hold moisture so farmland could recover faster *
B) They were abandoned
C) They were abandoned
D) Trees blocked the sun`,
};

export const BEFORE_SAMPLES: readonly BeforeSample[] = [ALGEBRA_SAMPLE, READING_SAMPLE];

/**
 * 30-student, 10-question Biology class CSV with PII columns that get stripped locally.
 * - Q1: very easy (p ~ 0.93)
 * - Q4: WRONG KEY (marked A, true answer is C; strong students chose C -> betterOption = C!)
 * - Q7: hard item with a tempting misconception for weaker students (not a wrong key)
 * - Remaining items: realistic varied difficulty & positive discrimination
 */
export const CLASS_CSV_SAMPLE = `Timestamp,Student Name,Email Address,Cells,Mitosis,Osmosis,ATP,DNA,Enzymes,Meiosis,Diffusion,Photosynthesis,Respiration
2026-10-14 09:00,KEY,teacher@example.edu,B,A,D,A,C,B,D,A,C,B
2026-10-14 09:04,Maya Lin,maya@example.edu,B,A,D,C,C,B,D,A,C,B
2026-10-14 09:05,Jordan Patel,jordan@example.edu,B,A,D,C,C,B,D,A,C,B
2026-10-14 09:05,Elena Cruz,elena@example.edu,B,A,D,C,C,B,B,A,C,B
2026-10-14 09:06,Noah Brooks,noah@example.edu,B,A,D,C,C,A,D,A,C,B
2026-10-14 09:06,Priya Shah,priya@example.edu,B,A,C,C,C,B,D,A,C,B
2026-10-14 09:07,Caleb Ross,caleb@example.edu,B,A,D,C,C,B,B,A,C,A
2026-10-14 09:07,Hannah Kim,hannah@example.edu,B,A,D,C,B,B,D,A,C,B
2026-10-14 09:08,Lucas Meyer,lucas@example.edu,B,C,D,C,C,B,B,A,C,B
2026-10-14 09:08,Avery Chen,avery@example.edu,B,A,D,C,C,A,D,B,C,B
2026-10-14 09:09,Owen Diaz,owen@example.edu,B,A,D,C,C,B,D,A,B,B
2026-10-14 09:09,Sofia Bell,sofia@example.edu,B,A,C,C,B,B,B,A,C,B
2026-10-14 09:10,Ethan Ward,ethan@example.edu,B,A,D,C,C,B,C,A,C,D
2026-10-14 09:10,Chloe Reed,chloe@example.edu,B,B,B,C,C,B,D,A,C,B
2026-10-14 09:11,Mason Cole,mason@example.edu,B,C,D,C,C,B,B,A,B,B
2026-10-14 09:11,Zoe Price,zoe@example.edu,B,A,D,C,C,C,D,B,C,A
2026-10-14 09:12,Liam Fox,liam@example.edu,B,A,C,C,B,B,B,A,A,B
2026-10-14 09:12,Nora Gray,nora@example.edu,B,B,D,C,A,B,B,A,C,A
2026-10-14 09:13,Eli Stone,eli@example.edu,B,A,B,B,C,C,B,A,B,B
2026-10-14 09:13,Grace Park,grace@example.edu,B,B,D,C,B,B,B,D,C,A
2026-10-14 09:14,Sam Ortiz,sam@example.edu,B,A,C,A,C,D,B,A,B,D
2026-10-14 09:14,Ruby Hale,ruby@example.edu,B,C,D,A,B,A,B,B,C,B
2026-10-14 09:15,Leo Shaw,leo@example.edu,B,B,C,A,D,B,B,C,A,C
2026-10-14 09:15,Aria West,aria@example.edu,B,D,B,C,A,C,D,A,D,A
2026-10-14 09:16,Jack Dunn,jack@example.edu,B,C,A,A,B,D,B,C,B,C
2026-10-14 09:16,Lily Moss,lily@example.edu,B,B,C,B,D,A,B,D,A,D
2026-10-14 09:17,Isaac Ford,isaac@example.edu,B,D,B,A,A,C,B,B,D,A
2026-10-14 09:17,Hazel Lane,hazel@example.edu,A,C,A,A,B,D,B,C,B,C
2026-10-14 09:18,Wyatt Hart,wyatt@example.edu,B,D,C,A,D,A,C,D,A,D
2026-10-14 09:18,Clara Webb,clara@example.edu,B,C,A,B,A,C,B,C,D,A
2026-10-14 09:19,Miles Cook,miles@example.edu,C,B,B,A,D,D,A,B,B,C`;

/**
 * Exact 5-item, 1,000-student LSAT response pattern frequencies from Rizopoulos (2006, pp. 5-6).
 * Generates a CSV on demand so users can verify published psychometric values live.
 */
const LSAT_PATTERNS: readonly (readonly [string, number])[] = [
  ['00000', 3],
  ['00001', 6],
  ['00010', 2],
  ['00011', 11],
  ['00100', 1],
  ['00101', 1],
  ['00110', 3],
  ['00111', 4],
  ['01000', 1],
  ['01001', 8],
  ['01011', 16],
  ['01101', 3],
  ['01110', 2],
  ['01111', 15],
  ['10000', 10],
  ['10001', 29],
  ['10010', 14],
  ['10011', 81],
  ['10100', 3],
  ['10101', 28],
  ['10110', 15],
  ['10111', 80],
  ['11000', 16],
  ['11001', 56],
  ['11010', 21],
  ['11011', 173],
  ['11100', 11],
  ['11101', 61],
  ['11110', 28],
  ['11111', 298],
];

/** Published LSAT-1000 figures from Rizopoulos (2006, pp. 5-6) for live on-screen comparison. */
export const LSAT_PUBLISHED = {
  citation: 'Rizopoulos (2006), pp. 5–6',
  n: 1000,
  difficulties: [0.924, 0.709, 0.553, 0.763, 0.87] as readonly number[],
  uncorrectedR: [0.362, 0.566, 0.618, 0.534, 0.435] as readonly number[],
  alphaFromTotals: 0.295,
} as const;

export function buildLsat1000Csv(): string {
  const rows = ['Respondent,LSAT 1,LSAT 2,LSAT 3,LSAT 4,LSAT 5', 'KEY,1,1,1,1,1'];
  let id = 1;
  for (const [pattern, count] of LSAT_PATTERNS) {
    const cells = pattern.split('').join(',');
    for (let i = 0; i < count; i++) {
      rows.push(`S${id++},${cells}`);
    }
  }
  return rows.join('\n');
}

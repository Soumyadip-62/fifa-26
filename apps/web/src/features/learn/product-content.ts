export type GuidePresentation = {
  cover: string;
  subtitle: string;
  introduction: string;
  pages: number;
  readingTime: string;
  outcomes: string[];
  chapters: string[];
  previews: { src: string; page: number; label: string }[];
};

const coverBase = '/assets/ebooks';
const previewBase = `${coverBase}/previews`;

export const guidePresentation: Record<string, GuidePresentation> = {
  'formation-decoder': {
    cover: `${coverBase}/formation-decoder-cover.svg`,
    subtitle: 'See the shape behind every move.',
    introduction: 'Understand how players are positioned, why each shape works, and how a team shifts between attack and defence.',
    pages: 9,
    readingTime: '5–10 minute read',
    outcomes: ['Read a 4-3-3 shape', 'Understand 4-2-3-1', 'Recognise 4-4-2 and 3-5-2', 'Spot attacking and defensive shapes', 'See why formations change mid-match', 'Follow a match with more tactical confidence'],
    chapters: ['How to read formations', '4-3-3', '4-2-3-1', '4-4-2', '3-5-2', 'Changing formations during matches', 'Comparison cheat sheet', 'Football IQ quiz'],
    previews: [
      { src: `${previewBase}/formation-decoder-page-2.webp`, page: 2, label: 'First, read the numbers' },
      { src: `${previewBase}/formation-decoder-page-4.webp`, page: 4, label: 'Inside the 4-2-3-1' },
    ],
  },
  'offside-finally-explained': {
    cover: `${coverBase}/offside-finally-explained-cover.svg`,
    subtitle: 'The rule that finally makes sense.',
    introduction: 'Learn offside through clear positions, pass timing, and visual match situations you can recognise immediately.',
    pages: 4,
    readingTime: 'About 3 minutes',
    outcomes: ['Identify an offside position', 'Know when an offence occurs', 'Learn the three key conditions', 'Read common match scenarios', 'Remember the important exceptions'],
    chapters: ['Understanding offside position', 'When an offence occurs', 'Visual scenarios', 'Important exceptions', 'Knowledge quiz'],
    previews: [
      { src: `${previewBase}/offside-finally-explained-page-1.webp`, page: 1, label: 'The visual introduction' },
      { src: `${previewBase}/offside-finally-explained-page-2.webp`, page: 2, label: 'Is the player offside?' },
    ],
  },
  'yellow-card-vs-red-card': {
    cover: `${coverBase}/yellow-card-vs-red-card-cover.svg`,
    subtitle: 'Every call has a reason.',
    introduction: 'Understand why referees caution or send off players and how the most common disciplinary decisions differ.',
    pages: 4,
    readingTime: 'About 3 minutes',
    outcomes: ['Recognise cautionable offences', 'Understand sending-off offences', 'Separate a straight red from a second yellow', 'Read common disciplinary situations'],
    chapters: ['Cautionable offences', 'Sending-off offences', 'Straight red vs second yellow', 'Match examples', 'Knowledge check'],
    previews: [
      { src: `${previewBase}/yellow-card-vs-red-card-page-1.webp`, page: 1, label: 'Yellow or red?' },
      { src: `${previewBase}/yellow-card-vs-red-card-page-2.webp`, page: 2, label: 'When yellow means be careful' },
    ],
  },
  'youre-the-manager': {
    cover: `${coverBase}/youre-the-manager-cover.svg`,
    subtitle: 'Eight decisions. One touchline.',
    introduction: 'Step into the manager’s seat and choose how to respond when the match changes around your team.',
    pages: 9,
    readingTime: '5–10 minute read',
    outcomes: ['Handle a losing match', 'Respond to opposition pressing', 'Solve midfield overloads', 'Choose tactical substitutions', 'Work through eight football scenarios'],
    chapters: ['Eight tactical match scenarios', 'Multiple-choice decisions', 'Tactical explanations', 'Final manager score'],
    previews: [
      { src: `${previewBase}/youre-the-manager-page-2.webp`, page: 2, label: 'Think like a manager' },
      { src: `${previewBase}/youre-the-manager-page-4.webp`, page: 4, label: 'Make the call' },
    ],
  },
};

export function guideDetails(slug: string): GuidePresentation | undefined {
  return guidePresentation[slug];
}

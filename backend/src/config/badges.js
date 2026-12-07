const BADGES = [
  {
    code: 'FIRST_SESSION',
    name: 'First Session',
    description: 'Complete your first exercise session.'
  },
  {
    code: 'STREAK_3',
    name: '3-Day Streak',
    description: 'Maintain a 3-day exercise streak.'
  },
  {
    code: 'STREAK_7',
    name: '7-Day Streak',
    description: 'Maintain a 7-day exercise streak.'
  },
  {
    code: 'PERFECT_SET',
    name: 'Perfect Set',
    description: 'Achieve a 100% form score on a session.'
  },
  {
    code: 'TEN_SESSIONS',
    name: '10 Sessions',
    description: 'Complete 10 total exercise sessions.'
  },
  {
    code: 'FULL_WEEK',
    name: 'Full Week',
    description: 'Complete all planned sessions in a 7-day week.'
  }
];

const BADGE_MAP = new Map(BADGES.map(b => [b.code, b]));

module.exports = {
  BADGES,
  BADGE_MAP
};

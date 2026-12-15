import budgetLogo from './assets/simplebudget.png';
import trackerLogo from './assets/simpleTracker.png';
import homeLogo from './assets/simpleHome.png';

export const products = {
  simplebudget: {
    name: 'Budget',
    path: '/simplebudget',
    logo: budgetLogo,
    tagline: 'Budgeting made simple',
    color: 'var(--color-primary)',
  },
  simpletracker: {
    name: 'Tracker',
    path: '/simpletracker',
    logo: trackerLogo,
    tagline: 'Notes, tasks & projects made simple',
    color: 'var(--color-tracker)',
  },
  simplehome: {
    name: 'Home',
    path: '/simplehome',
    url: 'https://home.simplesuite.dev',
    repo: 'https://github.com/simplesuite/simplehome',
    logo: homeLogo,
    tagline: 'Home maintenance made simple',
    color: 'var(--color-home)',
  },
} as const;

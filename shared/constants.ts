import type { AuctionConfig, FranchiseCode, FranchiseInfo } from './types';
import { PAISE_PER_LAKH } from './money';

export const FRANCHISE_CODES: FranchiseCode[] = [
  'CSK',
  'MI',
  'RCB',
  'KKR',
  'SRH',
  'DC',
  'RR',
  'PBKS',
  'GT',
  'LSG',
];

export const FRANCHISE_MAP: Record<FranchiseCode, FranchiseInfo> = {
  CSK: {
    franchiseId: 'CSK',
    code: 'CSK',
    name: 'Chennai Super Kings',
    shortName: 'Super Kings',
    primaryColor: '#F9CD05',
    secondaryColor: '#1D3C6A',
    accentColor: '#FDB913',
    homeVenue: 'M. A. Chidambaram Stadium, Chennai',
    logoUrl: 'https://scores.iplt20.com/ipl/teamlogos/CSK.png?v=1',
    titles: '2010, 2011, 2018, 2021, 2023',
  },
  MI: {
    franchiseId: 'MI',
    code: 'MI',
    name: 'Mumbai Indians',
    shortName: 'Indians',
    primaryColor: '#004BA0',
    secondaryColor: '#D1AB3E',
    accentColor: '#0078D7',
    homeVenue: 'Wankhede Stadium, Mumbai',
    logoUrl: 'https://scores.iplt20.com/ipl/teamlogos/MI.png?v=1',
    titles: '2013, 2015, 2017, 2019, 2020',
  },
  RCB: {
    franchiseId: 'RCB',
    code: 'RCB',
    name: 'Royal Challengers Bengaluru',
    shortName: 'Royal Challengers',
    primaryColor: '#D4213D',
    secondaryColor: '#1A1A24',
    accentColor: '#C9A227',
    homeVenue: 'M. Chinnaswamy Stadium, Bengaluru',
    logoUrl: 'https://scores.iplt20.com/ipl/teamlogos/RCB.png?v=1',
    titles: '2025, 2026',
  },
  KKR: {
    franchiseId: 'KKR',
    code: 'KKR',
    name: 'Kolkata Knight Riders',
    shortName: 'Knight Riders',
    primaryColor: '#3A225D',
    secondaryColor: '#D4AF37',
    accentColor: '#7B4FBF',
    homeVenue: 'Eden Gardens, Kolkata',
    logoUrl: 'https://scores.iplt20.com/ipl/teamlogos/KKR.png?v=1',
    titles: '2012, 2014, 2024',
  },
  SRH: {
    franchiseId: 'SRH',
    code: 'SRH',
    name: 'Sunrisers Hyderabad',
    shortName: 'Sunrisers',
    primaryColor: '#F26522',
    secondaryColor: '#1C1C1C',
    accentColor: '#FF822A',
    homeVenue: 'Rajiv Gandhi International Stadium, Hyderabad',
    logoUrl: 'https://scores.iplt20.com/ipl/teamlogos/SRH.png?v=1',
    titles: '2016',
  },
  DC: {
    franchiseId: 'DC',
    code: 'DC',
    name: 'Delhi Capitals',
    shortName: 'Capitals',
    primaryColor: '#17479E',
    secondaryColor: '#EF1B23',
    accentColor: '#2563EB',
    homeVenue: 'Arun Jaitley Stadium, New Delhi',
    logoUrl: 'https://scores.iplt20.com/ipl/teamlogos/DC.png?v=1',
    titles: '',
  },
  RR: {
    franchiseId: 'RR',
    code: 'RR',
    name: 'Rajasthan Royals',
    shortName: 'Royals',
    primaryColor: '#EA1A85',
    secondaryColor: '#254AA5',
    accentColor: '#FF4FA3',
    homeVenue: 'Sawai Mansingh Stadium, Jaipur',
    logoUrl: 'https://scores.iplt20.com/ipl/teamlogos/RR.png?v=1',
    titles: '2008',
  },
  PBKS: {
    franchiseId: 'PBKS',
    code: 'PBKS',
    name: 'Punjab Kings',
    shortName: 'Kings',
    primaryColor: '#DD1F2D',
    secondaryColor: '#D7B56D',
    accentColor: '#ED1B24',
    homeVenue: 'Maharaja Yadavindra Singh Stadium, Mullanpur',
    logoUrl: 'https://scores.iplt20.com/ipl/teamlogos/PBKS.png?v=1',
    titles: '',
  },
  GT: {
    franchiseId: 'GT',
    code: 'GT',
    name: 'Gujarat Titans',
    shortName: 'Titans',
    primaryColor: '#1B2133',
    secondaryColor: '#D4AF37',
    accentColor: '#4F83CC',
    homeVenue: 'Narendra Modi Stadium, Ahmedabad',
    logoUrl: 'https://scores.iplt20.com/ipl/teamlogos/GT.png?v=1',
    titles: '2022',
  },
  LSG: {
    franchiseId: 'LSG',
    code: 'LSG',
    name: 'Lucknow Super Giants',
    shortName: 'Super Giants',
    primaryColor: '#0057E2',
    secondaryColor: '#F37021',
    accentColor: '#00AEEF',
    homeVenue: 'BRSABV Ekana Cricket Stadium, Lucknow',
    logoUrl: 'https://scores.iplt20.com/ipl/teamlogos/LSG.png?v=1',
    titles: '',
  },
};

export const DEFAULT_AUCTION_CONFIG: AuctionConfig = {
  format: 'SET_WISE',
  incrementMode: 'IPL_TIERED',
  minIncrementPaise: 5 * PAISE_PER_LAKH,
  countdownSeconds: 20,
  timerExtensionSeconds: 10,
  maxSquadSize: 25,
  minSquadSize: 18,
  maxOverseas: 8,
  allowSpectators: true,
  minTeamsToStart: 2,
  restrictedFranchises: [],
};

export const PLAYING_ROLES = [
  'Batter',
  'Wicketkeeper Batter',
  'Batting All-Rounder',
  'Bowling All-Rounder',
  'Fast Bowler',
  'Fast-Medium Bowler',
  'Medium-Pace Bowler',
  'Left-Arm Fast Bowler',
  'Right-Arm Fast Bowler',
  'Leg Spinner',
  'Off Spinner',
  'Left-Arm Orthodox Spinner',
  'Left-Arm Wrist Spinner',
] as const;

export function getRoleBucket(role: string): 'Batters' | 'Wicketkeepers' | 'All-Rounders' | 'Fast Bowlers' | 'Spinners' {
  const r = role.toLowerCase();
  if (r.includes('wicketkeeper')) return 'Wicketkeepers';
  if (r.includes('all-rounder')) return 'All-Rounders';
  if (r.includes('spinner')) return 'Spinners';
  if (r.includes('bowler') || r.includes('fast') || r.includes('pace')) return 'Fast Bowlers';
  return 'Batters';
}

export function describeAuctionSet(setCode: string): string {
  const c = setCode.toUpperCase();
  if (c.startsWith('UBA')) return `Uncapped Batters (${c})`;
  if (c.startsWith('UAL')) return `Uncapped All-Rounders (${c})`;
  if (c.startsWith('UWK')) return `Uncapped Wicketkeepers (${c})`;
  if (c.startsWith('UFA')) return `Uncapped Fast Bowlers (${c})`;
  if (c.startsWith('USP')) return `Uncapped Spinners (${c})`;
  if (c.startsWith('BA')) return `Capped Batters (${c})`;
  if (c.startsWith('AL')) return `Capped All-Rounders (${c})`;
  if (c.startsWith('WK')) return `Capped Wicketkeepers (${c})`;
  if (c.startsWith('FA')) return `Capped Fast Bowlers (${c})`;
  if (c.startsWith('SP')) return `Capped Spinners (${c})`;
  return `Set ${c}`;
}

export function isValidFranchiseCode(code: string): code is FranchiseCode {
  return (FRANCHISE_CODES as string[]).includes(code);
}

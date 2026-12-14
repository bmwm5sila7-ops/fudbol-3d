export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameover';

export type BallStyleId = 'classic' | 'gold' | 'crimson' | 'cobalt' | 'emerald';

export interface BallStyleSpec {
  id: BallStyleId;
  nameUz: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  speedMultiplier: number;
  curveFactor: number;
}

export interface CatchFeedback {
  id: number;
  text: string;
  subtext?: string;
  kind: 'catch' | 'perfect' | 'miss' | 'stage';
}

export interface GameSnapshot {
  phase: GamePhase;
  score: number;
  highScore: number;
  stage: number;
  lives: number;
  maxLives: number;
  catchesInStage: number;
  perfectCatches: number;
  totalShots: number;
  isNewRecord: boolean;
  muted: boolean;
  webglError: boolean;
}

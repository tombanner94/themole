import { Player } from '@/types';

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function assignRoles(players: Player[]): {
  updates: { id: string; role: string; assigned_fact: string | null }[];
} {
  const shuffled = [...players].sort(() => Math.random() - 0.5);
  const traitor = shuffled[0];
  const faithful = shuffled.slice(1);

  const traitorFacts = [
    `The Traitor's hair is ${traitor.hair_color}`,
    `The Traitor's eyes are ${traitor.eye_color}`,
    `The Traitor's favourite food is ${traitor.favorite_food}`,
  ];

  const updates = [
    { id: traitor.id, role: 'traitor', assigned_fact: null },
    ...faithful.map((p, i) => ({
      id: p.id,
      role: 'faithful',
      assigned_fact: traitorFacts[i % traitorFacts.length],
    })),
  ];

  return { updates };
}

export const GAME_DURATION_SECONDS = 300; // 5 minutes

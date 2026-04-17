export type RoomStatus = 'lobby' | 'setup' | 'playing' | 'voting' | 'ended';
export type PlayerRole = 'traitor' | 'faithful';

export interface Room {
  id: string;
  code: string;
  host_id: string | null;
  status: RoomStatus;
  timer_start: string | null;
  created_at: string;
}

export interface Player {
  id: string;
  room_id: string;
  name: string;
  role: PlayerRole | null;
  hair_color: string | null;
  eye_color: string | null;
  favorite_food: string | null;
  assigned_fact: string | null;
  vote: string | null;
  created_at: string;
}

export interface PresencePlayer {
  name: string;
  player_id: string;
  online_at: string;
}

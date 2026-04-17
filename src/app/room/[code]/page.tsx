'use client';

import { useEffect, useState, useCallback, use } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { assignRoles } from '@/lib/gameLogic';
import type { Room, Player } from '@/types';
import HoldToReveal from '@/components/HoldToReveal';
import CountdownTimer from '@/components/CountdownTimer';

export default function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const router = useRouter();

  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [me, setMe] = useState<Player | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Setup form state
  const [hairColor, setHairColor] = useState('');
  const [eyeColor, setEyeColor] = useState('');
  const [favoriteFood, setFavoriteFood] = useState('');
  const [savingFacts, setSavingFacts] = useState(false);

  // Voting state
  const [vote, setVote] = useState('');
  const [submittingVote, setSubmittingVote] = useState(false);

  const playerId = typeof window !== 'undefined' ? sessionStorage.getItem('player_id') : null;

  // ── Bootstrap ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!playerId) { router.replace('/'); return; }

    async function bootstrap() {
      const { data: roomData } = await supabase
        .from('rooms').select().eq('code', code).single();
      if (!roomData) { router.replace('/'); return; }
      setRoom(roomData);

      const { data: playersData } = await supabase
        .from('players').select().eq('room_id', roomData.id).order('created_at');
      setPlayers(playersData ?? []);
      setMe(playersData?.find(p => p.id === playerId) ?? null);
      setLoading(false);
    }
    bootstrap();
  }, [code, playerId, router]);

  // ── Realtime subscriptions ─────────────────────────────────────────────────
  useEffect(() => {
    if (!room) return;

    const channel = supabase
      .channel(`room:${room.id}`)
      // Room status changes (broadcast from host)
      .on('broadcast', { event: 'state_change' }, ({ payload }) => {
        setRoom(prev => prev ? { ...prev, ...payload } : prev);
      })
      // DB changes to players
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${room.id}` },
        async () => {
          const { data } = await supabase
            .from('players').select().eq('room_id', room.id).order('created_at');
          setPlayers(data ?? []);
          setMe(data?.find(p => p.id === playerId) ?? null);
        }
      )
      // DB changes to room
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${room.id}` },
        ({ new: updated }) => {
          setRoom(updated as Room);
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [room, playerId]);

  // ── Host actions ───────────────────────────────────────────────────────────
  const isHost = room?.host_id === playerId;

  const handleStartSetup = useCallback(async () => {
    if (!room) return;
    await supabase.from('rooms').update({ status: 'setup' }).eq('id', room.id);
  }, [room]);

  const handleStartGame = useCallback(async () => {
    if (!room) return;
    const { updates } = assignRoles(players);
    await Promise.all(
      updates.map(u =>
        supabase.from('players').update({ role: u.role, assigned_fact: u.assigned_fact }).eq('id', u.id)
      )
    );
    const timerStart = new Date().toISOString();
    await supabase.from('rooms').update({ status: 'playing', timer_start: timerStart }).eq('id', room.id);
  }, [room, players]);

  const handleForceVoting = useCallback(async () => {
    if (!room) return;
    await supabase.from('rooms').update({ status: 'voting' }).eq('id', room.id);
  }, [room]);

  const handleRevealResults = useCallback(async () => {
    if (!room) return;
    await supabase.from('rooms').update({ status: 'ended' }).eq('id', room.id);
  }, [room]);

  // ── Player actions ─────────────────────────────────────────────────────────
  const handleSaveFacts = useCallback(async () => {
    if (!me || !hairColor.trim() || !eyeColor.trim() || !favoriteFood.trim()) return;
    setSavingFacts(true);
    await supabase.from('players').update({
      hair_color: hairColor.trim(),
      eye_color: eyeColor.trim(),
      favorite_food: favoriteFood.trim(),
    }).eq('id', me.id);
    setSavingFacts(false);
  }, [me, hairColor, eyeColor, favoriteFood]);

  const handleVote = useCallback(async (targetName: string) => {
    if (!me || submittingVote) return;
    setVote(targetName);
    setSubmittingVote(true);
    await supabase.from('players').update({ vote: targetName }).eq('id', me.id);
    setSubmittingVote(false);
  }, [me, submittingVote]);

  const allFactsFilled = players.every(p => p.hair_color && p.eye_color && p.favorite_food);
  const allVoted = players.every(p => p.vote);

  // Timer expire — non-host players see the voting screen automatically via room status
  const onTimerExpire = useCallback(async () => {
    if (isHost && room?.status === 'playing') {
      await supabase.from('rooms').update({ status: 'voting' }).eq('id', room.id);
    }
  }, [isHost, room]);

  // ── Render helpers ─────────────────────────────────────────────────────────
  if (loading) return <FullScreenLoader />;
  if (error) return <FullScreenError message={error} />;
  if (!room || !me) return <FullScreenError message="Session expired. Please rejoin." />;

  if (room.status === 'lobby')    return <LobbyScreen room={room} players={players} me={me} isHost={isHost} onStart={handleStartSetup} />;
  if (room.status === 'setup')    return <SetupScreen players={players} me={me} hairColor={hairColor} setHairColor={setHairColor} eyeColor={eyeColor} setEyeColor={setEyeColor} favoriteFood={favoriteFood} setFavoriteFood={setFavoriteFood} onSave={handleSaveFacts} saving={savingFacts} isHost={isHost} allFilled={allFactsFilled} onStartGame={handleStartGame} />;
  if (room.status === 'playing')  return <GameScreen room={room} me={me} players={players} isHost={isHost} onTimerExpire={onTimerExpire} onForceVoting={handleForceVoting} />;
  if (room.status === 'voting')   return <VotingScreen players={players} me={me} vote={vote || me.vote || ''} onVote={handleVote} isHost={isHost} allVoted={allVoted} onReveal={handleRevealResults} />;
  if (room.status === 'ended')    return <ResultsScreen players={players} />;

  return null;
}

// ── Lobby ──────────────────────────────────────────────────────────────────
function LobbyScreen({ room, players, me, isHost, onStart }: {
  room: Room; players: Player[]; me: Player; isHost: boolean; onStart: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-between px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <p className="text-xs uppercase tracking-widest text-slate-500 mb-1">Room Code</p>
          <h1 className="text-5xl font-black tracking-[0.3em] text-white">{room.code}</h1>
          <p className="mt-3 text-sm text-slate-400">Share this code with other players</p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-slate-500">
            Players ({players.length})
          </p>
          <ul className="space-y-2">
            {players.map(p => (
              <li key={p.id} className="flex items-center gap-3 rounded-xl bg-slate-800/50 px-4 py-3">
                <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
                <span className="flex-1 font-medium text-white">{p.name}</span>
                {p.id === room.host_id && (
                  <span className="rounded-full bg-yellow-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-yellow-400">
                    Host
                  </span>
                )}
                {p.id === me.id && (
                  <span className="text-xs text-slate-500">You</span>
                )}
              </li>
            ))}
          </ul>
        </div>

        {!isHost && (
          <p className="mt-6 text-center text-sm text-slate-500">
            Waiting for the host to start…
          </p>
        )}
      </div>

      {isHost && (
        <div className="w-full max-w-sm">
          <button
            onClick={onStart}
            disabled={players.length < 2}
            className="w-full rounded-xl bg-red-600 px-6 py-4 text-sm font-bold uppercase tracking-widest text-white hover:bg-red-500 active:scale-95 disabled:opacity-40 transition-all"
          >
            Start Game →
          </button>
          {players.length < 2 && (
            <p className="mt-2 text-center text-xs text-slate-600">Need at least 2 players</p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Setup ──────────────────────────────────────────────────────────────────
function SetupScreen({ players, me, hairColor, setHairColor, eyeColor, setEyeColor, favoriteFood, setFavoriteFood, onSave, saving, isHost, allFilled, onStartGame }: {
  players: Player[]; me: Player;
  hairColor: string; setHairColor: (v: string) => void;
  eyeColor: string; setEyeColor: (v: string) => void;
  favoriteFood: string; setFavoriteFood: (v: string) => void;
  onSave: () => void; saving: boolean;
  isHost: boolean; allFilled: boolean; onStartGame: () => void;
}) {
  const meFilled = !!(me.hair_color && me.eye_color && me.favorite_food);

  return (
    <div className="flex min-h-screen flex-col items-center justify-between px-6 py-12">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <h2 className="text-2xl font-black text-white">Enter Your Details</h2>
          <p className="mt-1 text-sm text-slate-400">These will be used to identify the Traitor</p>
        </div>

        {meFilled ? (
          <div className="rounded-2xl border border-green-800 bg-green-950/30 p-5 text-center">
            <p className="text-2xl mb-2">✅</p>
            <p className="font-semibold text-green-400">Details saved!</p>
            <p className="text-sm text-slate-400 mt-1">Waiting for others…</p>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
            {[
              { label: 'Hair Colour', value: hairColor, set: setHairColor, placeholder: 'e.g. Brown' },
              { label: 'Eye Colour', value: eyeColor, set: setEyeColor, placeholder: 'e.g. Blue' },
              { label: 'Favourite Food', value: favoriteFood, set: setFavoriteFood, placeholder: 'e.g. Pizza' },
            ].map(({ label, value, set, placeholder }) => (
              <div key={label}>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-widest text-slate-400">
                  {label}
                </label>
                <input
                  type="text"
                  placeholder={placeholder}
                  value={value}
                  onChange={e => set(e.target.value)}
                  maxLength={30}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-white placeholder-slate-600 outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 transition"
                />
              </div>
            ))}
            <button
              onClick={onSave}
              disabled={saving || !hairColor.trim() || !eyeColor.trim() || !favoriteFood.trim()}
              className="w-full rounded-xl bg-red-600 px-6 py-3.5 text-sm font-bold uppercase tracking-widest text-white hover:bg-red-500 active:scale-95 disabled:opacity-40 transition-all"
            >
              {saving ? 'Saving…' : 'Save Details'}
            </button>
          </div>
        )}

        {/* Progress */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-slate-500">
            Ready ({players.filter(p => p.hair_color && p.eye_color && p.favorite_food).length}/{players.length})
          </p>
          <ul className="space-y-2">
            {players.map(p => {
              const done = !!(p.hair_color && p.eye_color && p.favorite_food);
              return (
                <li key={p.id} className="flex items-center gap-3">
                  <span className={`text-sm ${done ? 'text-green-400' : 'text-slate-600'}`}>
                    {done ? '✓' : '○'}
                  </span>
                  <span className={`text-sm ${done ? 'text-white' : 'text-slate-500'}`}>{p.name}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {isHost && allFilled && (
        <div className="w-full max-w-sm">
          <button
            onClick={onStartGame}
            className="w-full rounded-xl bg-red-600 px-6 py-4 text-sm font-bold uppercase tracking-widest text-white hover:bg-red-500 active:scale-95 transition-all"
          >
            Start Round →
          </button>
        </div>
      )}
    </div>
  );
}

// ── Game ───────────────────────────────────────────────────────────────────
function GameScreen({ room, me, players, isHost, onTimerExpire, onForceVoting }: {
  room: Room; me: Player; players: Player[];
  isHost: boolean; onTimerExpire: () => void; onForceVoting: () => void;
}) {
  const isTraitor = me.role === 'traitor';
  const traitor = players.find(p => p.role === 'traitor');

  return (
    <div className="flex min-h-screen flex-col items-center px-6 py-12 gap-6">
      <div className="w-full max-w-sm">
        {/* Timer */}
        {room.timer_start && (
          <div className="flex justify-center mb-6">
            <CountdownTimer timerStart={room.timer_start} onExpire={onTimerExpire} />
          </div>
        )}

        {/* Role card */}
        <HoldToReveal label="Hold to See Your Role">
          <div
            className={`rounded-2xl border p-6 text-center ${
              isTraitor
                ? 'border-red-700 bg-red-950/30'
                : 'border-green-800 bg-green-950/20'
            }`}
          >
            <div className="text-4xl mb-3">{isTraitor ? '🐍' : '🛡️'}</div>
            <h2
              className={`text-2xl font-black tracking-wide ${
                isTraitor ? 'text-red-400' : 'text-green-400'
              }`}
            >
              {isTraitor ? 'YOU ARE THE TRAITOR' : 'YOU ARE FAITHFUL'}
            </h2>

            {isTraitor && traitor && (
              <div className="mt-4 text-left space-y-2 rounded-xl bg-slate-900/80 p-4">
                <p className="text-xs uppercase tracking-widest text-slate-500 mb-2">Your Facts (lie about these!)</p>
                <p className="text-sm text-slate-200">🎨 Hair: <span className="text-white font-semibold">{traitor.hair_color}</span></p>
                <p className="text-sm text-slate-200">👁️ Eyes: <span className="text-white font-semibold">{traitor.eye_color}</span></p>
                <p className="text-sm text-slate-200">🍕 Food: <span className="text-white font-semibold">{traitor.favorite_food}</span></p>
              </div>
            )}

            {!isTraitor && me.assigned_fact && (
              <div className="mt-4 rounded-xl bg-slate-900/80 p-4">
                <p className="text-xs uppercase tracking-widest text-slate-500 mb-2">Your Clue</p>
                <p className="text-sm font-semibold text-amber-300">{me.assigned_fact}</p>
                <p className="mt-2 text-xs text-slate-500">Use this to identify the Traitor — but don't reveal it yet!</p>
              </div>
            )}
          </div>
        </HoldToReveal>

        {/* Instructions */}
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-sm text-slate-400">
          <p className="font-semibold text-slate-300 mb-1">How to play</p>
          {isTraitor
            ? 'Mingle with other players. Ask and answer questions. Hide your true identity and avoid being caught!'
            : 'Talk to everyone and compare notes. When the timer ends, vote for who you think the Traitor is.'}
        </div>

        {isHost && (
          <button
            onClick={onForceVoting}
            className="mt-6 w-full rounded-xl border border-slate-700 bg-slate-900 px-6 py-3 text-sm font-bold uppercase tracking-widest text-slate-300 hover:border-slate-500 active:scale-95 transition-all"
          >
            Force Vote Now
          </button>
        )}
      </div>
    </div>
  );
}

// ── Voting ─────────────────────────────────────────────────────────────────
function VotingScreen({ players, me, vote, onVote, isHost, allVoted, onReveal }: {
  players: Player[]; me: Player; vote: string;
  onVote: (name: string) => void; isHost: boolean; allVoted: boolean; onReveal: () => void;
}) {
  const votablePlayers = players.filter(p => p.id !== me.id);
  const hasVoted = !!vote;

  return (
    <div className="flex min-h-screen flex-col items-center px-6 py-12 gap-6">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <div className="text-4xl mb-3">🗳️</div>
          <h2 className="text-2xl font-black text-white">Vote for the Traitor</h2>
          <p className="mt-1 text-sm text-slate-400">
            {hasVoted ? `You voted for ${vote}` : 'Who do you think it is?'}
          </p>
        </div>

        <div className="space-y-3">
          {votablePlayers.map(p => (
            <button
              key={p.id}
              onClick={() => !hasVoted && onVote(p.name)}
              disabled={hasVoted}
              className={`w-full rounded-xl border px-5 py-4 text-left font-semibold transition-all active:scale-95 ${
                vote === p.name
                  ? 'border-red-500 bg-red-950/40 text-red-300'
                  : hasVoted
                  ? 'border-slate-800 bg-slate-900/40 text-slate-600 cursor-default'
                  : 'border-slate-700 bg-slate-900/60 text-white hover:border-red-600 hover:bg-red-950/20'
              }`}
            >
              <div className="flex items-center justify-between">
                <span>{p.name}</span>
                {vote === p.name && <span className="text-red-400 text-lg">✓</span>}
              </div>
            </button>
          ))}
        </div>

        {/* Vote count progress */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
          <p className="text-xs uppercase tracking-widest text-slate-500">
            Votes in: {players.filter(p => p.vote).length}/{players.length}
          </p>
          <div className="mt-2 h-1.5 rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-red-500 transition-all duration-500"
              style={{ width: `${(players.filter(p => p.vote).length / players.length) * 100}%` }}
            />
          </div>
        </div>

        {isHost && (
          <button
            onClick={onReveal}
            disabled={!allVoted}
            className="w-full rounded-xl bg-red-600 px-6 py-4 text-sm font-bold uppercase tracking-widest text-white hover:bg-red-500 active:scale-95 disabled:opacity-40 transition-all"
          >
            {allVoted ? 'Reveal Results →' : 'Waiting for votes…'}
          </button>
        )}
        {!isHost && hasVoted && (
          <p className="text-center text-sm text-slate-500">Waiting for host to reveal results…</p>
        )}
      </div>
    </div>
  );
}

// ── Results ────────────────────────────────────────────────────────────────
function ResultsScreen({ players }: { players: Player[] }) {
  const traitor = players.find(p => p.role === 'traitor');
  if (!traitor) return null;

  // Tally votes
  const tally: Record<string, number> = {};
  players.forEach(p => { if (p.vote) tally[p.vote] = (tally[p.vote] ?? 0) + 1; });
  const sorted = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  const mostVoted = sorted[0]?.[0];
  const caught = mostVoted === traitor.name;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm space-y-6">
        {/* Outcome banner */}
        <div className={`rounded-2xl border p-6 text-center ${caught ? 'border-green-700 bg-green-950/30' : 'border-red-700 bg-red-950/30'}`}>
          <div className="text-5xl mb-3">{caught ? '🎉' : '😈'}</div>
          <h2 className={`text-2xl font-black ${caught ? 'text-green-400' : 'text-red-400'}`}>
            {caught ? 'Traitor Caught!' : 'Traitor Escaped!'}
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            {caught
              ? `The group correctly identified ${traitor.name} as the Traitor!`
              : `${traitor.name} fooled everyone and escaped!`}
          </p>
        </div>

        {/* Traitor reveal */}
        <HoldToReveal label="Hold to Reveal Traitor">
          <div className="rounded-2xl border border-red-800 bg-red-950/20 p-5">
            <p className="text-xs uppercase tracking-widest text-slate-500 mb-3">The Traitor Was</p>
            <p className="text-3xl font-black text-red-400">{traitor.name}</p>
            <div className="mt-3 space-y-1 text-sm text-slate-300">
              <p>🎨 Hair: <span className="text-white">{traitor.hair_color}</span></p>
              <p>👁️ Eyes: <span className="text-white">{traitor.eye_color}</span></p>
              <p>🍕 Food: <span className="text-white">{traitor.favorite_food}</span></p>
            </div>
          </div>
        </HoldToReveal>

        {/* Vote breakdown */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-slate-500">Vote Results</p>
          <ul className="space-y-2">
            {sorted.map(([name, count]) => (
              <li key={name} className="flex items-center gap-3">
                <span className={`text-sm font-semibold flex-1 ${name === traitor.name ? 'text-red-400' : 'text-slate-300'}`}>
                  {name} {name === traitor.name && '🐍'}
                </span>
                <span className="text-sm text-slate-400">{count} vote{count !== 1 ? 's' : ''}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Individual votes */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-slate-500">Who Voted For Whom</p>
          <ul className="space-y-1.5">
            {players.map(p => (
              <li key={p.id} className="flex items-center gap-2 text-sm">
                <span className="text-slate-300">{p.name}</span>
                <span className="text-slate-600">→</span>
                <span className={p.vote === traitor.name ? 'text-red-400' : 'text-slate-400'}>
                  {p.vote ?? '—'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

// ── Utils ──────────────────────────────────────────────────────────────────
function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-red-500" />
    </div>
  );
}

function FullScreenError({ message }: { message: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 gap-4">
      <p className="text-red-400 text-center">{message}</p>
      <a href="/" className="text-sm text-slate-400 underline">Go home</a>
    </div>
  );
}

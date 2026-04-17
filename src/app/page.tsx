'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { generateRoomCode } from '@/lib/gameLogic';

export default function Home() {
  const router = useRouter();
  const [view, setView] = useState<'home' | 'join'>('home');
  const [joinCode, setJoinCode] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleCreate() {
    if (!name.trim()) { setError('Enter your name first'); return; }
    setLoading(true);
    setError('');
    try {
      const code = generateRoomCode();
      const { data: room, error: roomErr } = await supabase
        .from('rooms')
        .insert({ code, status: 'lobby' })
        .select()
        .single();
      if (roomErr) throw roomErr;

      const { data: player, error: playerErr } = await supabase
        .from('players')
        .insert({ room_id: room.id, name: name.trim() })
        .select()
        .single();
      if (playerErr) throw playerErr;

      await supabase.from('rooms').update({ host_id: player.id }).eq('id', room.id);

      sessionStorage.setItem('player_id', player.id);
      sessionStorage.setItem('player_name', player.name);
      router.push(`/room/${code}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create room');
      setLoading(false);
    }
  }

  async function handleJoin() {
    if (!name.trim()) { setError('Enter your name'); return; }
    if (!joinCode.trim()) { setError('Enter a room code'); return; }
    setLoading(true);
    setError('');
    try {
      const code = joinCode.trim().toUpperCase();
      const { data: room, error: roomErr } = await supabase
        .from('rooms')
        .select()
        .eq('code', code)
        .single();
      if (roomErr || !room) throw new Error('Room not found');
      if (room.status !== 'lobby') throw new Error('Game already in progress');

      const { data: player, error: playerErr } = await supabase
        .from('players')
        .insert({ room_id: room.id, name: name.trim() })
        .select()
        .single();
      if (playerErr) throw playerErr;

      sessionStorage.setItem('player_id', player.id);
      sessionStorage.setItem('player_name', player.name);
      router.push(`/room/${code}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to join room');
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 py-12">
      {/* Logo */}
      <div className="mb-12 text-center">
        <div className="mb-3 text-6xl">🕵️</div>
        <h1 className="text-4xl font-black tracking-tight text-white">THE MOLE</h1>
        <p className="mt-2 text-sm text-slate-400 tracking-widest uppercase">Social Deduction Game</p>
      </div>

      <div className="w-full max-w-sm space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-widest text-slate-400">
            Your Name
          </label>
          <input
            type="text"
            placeholder="e.g. Alex"
            value={name}
            onChange={e => { setName(e.target.value); setError(''); }}
            maxLength={20}
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3.5 text-white placeholder-slate-600 outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 transition"
          />
        </div>

        {view === 'home' && (
          <>
            <button
              onClick={handleCreate}
              disabled={loading}
              className="w-full rounded-xl bg-red-600 px-6 py-4 text-sm font-bold uppercase tracking-widest text-white hover:bg-red-500 active:scale-95 disabled:opacity-50 transition-all"
            >
              {loading ? 'Creating…' : 'Create Room'}
            </button>
            <button
              onClick={() => { setView('join'); setError(''); }}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-6 py-4 text-sm font-bold uppercase tracking-widest text-slate-300 hover:border-slate-500 active:scale-95 transition-all"
            >
              Join Room
            </button>
          </>
        )}

        {view === 'join' && (
          <>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-widest text-slate-400">
                Room Code
              </label>
              <input
                type="text"
                placeholder="XXXX"
                value={joinCode}
                onChange={e => { setJoinCode(e.target.value.toUpperCase()); setError(''); }}
                maxLength={4}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3.5 text-center text-2xl font-black uppercase tracking-[0.4em] text-white placeholder-slate-600 outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 transition"
              />
            </div>
            <button
              onClick={handleJoin}
              disabled={loading}
              className="w-full rounded-xl bg-red-600 px-6 py-4 text-sm font-bold uppercase tracking-widest text-white hover:bg-red-500 active:scale-95 disabled:opacity-50 transition-all"
            >
              {loading ? 'Joining…' : 'Join Game'}
            </button>
            <button
              onClick={() => { setView('home'); setError(''); setJoinCode(''); }}
              className="w-full rounded-xl border border-slate-800 px-6 py-3 text-sm text-slate-500 hover:text-slate-300 active:scale-95 transition-all"
            >
              ← Back
            </button>
          </>
        )}

        {error && (
          <p className="rounded-lg bg-red-950/50 border border-red-800 px-4 py-3 text-sm text-red-400 text-center">
            {error}
          </p>
        )}
      </div>

      <p className="mt-16 text-xs text-slate-700">Pass device to each player · Keep your role secret</p>
    </main>
  );
}

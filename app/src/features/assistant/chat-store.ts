/**
 * Saves and loads the signed-in person's chat with the assistant.
 * The database only lets people see and delete their OWN messages, and keeps
 * them for 90 days (admin runs private.purge_old_chat()).
 */
import { supabase } from '@/lib/supabase';

import type { AssistantReply, ReplyKind } from './types';

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  reply?: AssistantReply; // answers given in this session (keeps buttons and emergency styling)
  savedKind?: ReplyKind | null; // answers loaded from history
  /** Who answered: real AI ('model') or fixed answers ('scripted'). */
  responder?: 'model' | 'scripted';
  createdAt: string;
};

export async function loadHistory(): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from('assistant_messages')
    .select('id, role, content, created_at, reply_kind, responder')
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? [])
    .reverse()
    .map((m) => ({
      id: String(m.id),
      role: m.role as ChatMessage['role'],
      text: m.content as string,
      createdAt: m.created_at as string,
      savedKind: (m.reply_kind as ReplyKind | null) ?? null,
      responder: m.responder === 'model' ? ('model' as const) : ('scripted' as const),
    }));
}

/** Saves the question and the answer. Returns false if saving failed (the chat still works). */
export async function saveExchange(question: string, answer: string, kind: ReplyKind, by: 'model' | 'scripted' = 'scripted'): Promise<boolean> {
  const { error } = await supabase.from('assistant_messages').insert([
    { role: 'user', content: question.slice(0, 4000), responder: by },
    { role: 'assistant', content: answer.slice(0, 4000), responder: by, reply_kind: kind },
  ]);
  return !error;
}

export async function deleteHistory(userId: string): Promise<void> {
  const { error } = await supabase.from('assistant_messages').delete().eq('profile_id', userId);
  if (error) throw error;
}

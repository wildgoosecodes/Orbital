import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabaseClient';
import type { Conversation } from '../types/database';

/** Unsaved conversations are deleted this long after their last message
 *  (server-side, by the expire-unsaved-conversations cron job). */
export const CONVERSATION_TTL_DAYS = 7;

export function conversationsQueryKey(userId: string) {
  return ['conversations', userId] as const;
}

async function fetchConversations(): Promise<Conversation[]> {
  const { data, error } = await supabase
    .from('conversations')
    .select('*')
    .order('last_message_at', { ascending: false });
  if (error) throw error;
  return data;
}

/** Days left before an unsaved conversation expires, rounded up — 7 right
 *  after a message, 0 once it's past due and waiting for the hourly sweep. */
export function daysUntilExpiry(conversation: Conversation, now = Date.now()): number {
  const expiresAt = new Date(conversation.last_message_at).getTime() + CONVERSATION_TTL_DAYS * 86_400_000;
  return Math.max(0, Math.ceil((expiresAt - now) / 86_400_000));
}

export function useConversations(userId: string) {
  const queryClient = useQueryClient();
  const queryKey = conversationsQueryKey(userId);

  const { data: conversations = [], isLoading: loading } = useQuery({
    queryKey,
    queryFn: fetchConversations,
    enabled: !!userId,
  });

  const setSaved = useMutation({
    mutationFn: async ({ id, saved }: { id: string; saved: boolean }) => {
      const { error } = await supabase.from('conversations').update({ saved }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  const removeConversation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('conversations').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  return {
    conversations,
    loading,
    setSaved: (id: string, saved: boolean) => setSaved.mutateAsync({ id, saved }),
    removeConversation: (id: string) => removeConversation.mutateAsync(id),
  };
}

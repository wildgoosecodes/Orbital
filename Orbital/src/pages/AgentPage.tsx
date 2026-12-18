import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarDays,
  CheckSquare,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  Repeat2,
  Send,
  Settings,
  Sparkles,
  SquarePen,
  Star,
  Target,
  Timer,
  X,
} from 'lucide-react';
import OrbitalOrb from '../components/brand/OrbitalOrb';
import VoiceMode from '../components/assistant/VoiceMode';
import ProposedActionsCard from '../components/assistant/ProposedActionsCard';
import ConversationList from '../components/assistant/ConversationList';
import EditProfileModal from '../components/profile/EditProfileModal';
import WhatsNewModal from '../components/changelog/WhatsNewModal';
import { hasUnseenChangelog, markChangelogSeen } from '../data/changelog';
import ResultCards from '../components/agent/ResultCards';
import MessageMarkdown from '../components/agent/MessageMarkdown';
import CommandPalette, { type PaletteCommand } from '../components/agent/CommandPalette';
import ViewOverlay, { type OverlayView } from '../components/agent/ViewOverlay';
import MobileIsland from '../components/agent/MobileIsland';
import { useAuth } from '../hooks/useAuth';
import { useProfile } from '../hooks/useProfile';
import { useTasks } from '../hooks/useTasks';
import { useAssistantChat } from '../hooks/useAssistantChat';
import { daysUntilExpiry, expiryLabel, useConversationActions } from '../hooks/useConversations';
import { displayNameFromEmail } from '../lib/overviewStats';
import { todayStr } from '../lib/habitStreak';
import { supabase } from '../lib/supabaseClient';

const SUGGESTIONS = ["What's on my plate today?", 'How are my goals going?', 'How was my week?', 'Plan my afternoon'];

const iconButton =
  'rounded-lg p-2 text-orbital-text-faint transition-colors hover:bg-cosmic-surface-2 hover:text-orbital-text disabled:pointer-events-none disabled:opacity-40';

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** Orbital AI (spec 03, step 5): the chat is the whole app; everything else is a Ctrl+K away. */
export default function AgentPage() {
  const navigate = useNavigate();
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const userEmail = session?.user.email ?? '';
  const { profile, loading: profileLoading, updateProfile } = useProfile(userId);
  const { tasks, setStatus } = useTasks(userId);

  const [overlay, setOverlay] = useState<OverlayView | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(() => hasUnseenChangelog());
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const chat = useAssistantChat(userId, {
    // "home" is this page itself, so it just clears whatever view is open.
    onOpenView: (view) => setOverlay(view === 'home' ? null : view),
  });
  const { messages, sending, error, conversationId, loadingConversation, sendMessage, newConversation, openConversation } = chat;
  const chats = useConversationActions(userId, conversationId, newConversation);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    // Voice mode and the profile modal sit above the palette, so it would open hidden
    // behind them and steal their keyboard focus.
    if (voiceOpen || profileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [voiceOpen, profileOpen]);

  // Grow the input with its content (up to max-h-40), in every browser.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const closeOverlay = useCallback(() => setOverlay(null), []);

  function startNewChat() {
    newConversation();
    setDrawerOpen(false);
    inputRef.current?.focus();
  }

  function openChat(id: string) {
    openConversation(id);
    setDrawerOpen(false);
  }

  function handleSubmit(e?: FormEvent) {
    e?.preventDefault();
    if (!input.trim() || sending) return;
    void sendMessage(input);
    setInput('');
  }

  const name = profile?.display_name && profile.display_name !== userEmail ? profile.display_name : displayNameFromEmail(userEmail);
  const today = todayStr();
  const dueToday = tasks.filter((t) => t.status !== 'done' && t.due_date === today);
  const focusTask = tasks.find((t) => t.pinned_now && t.status !== 'done') ?? dueToday[0];
  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);

  // Rebuilt every render (it's ~20 items) so each command sees the current chat state.
  const view = (id: OverlayView, label: string, icon: ReactNode): PaletteCommand => ({
    id: `view-${id}`,
    label,
    group: 'Views',
    icon,
    run: () => setOverlay(id),
  });
  const commands: PaletteCommand[] = [
    view('tasks', 'Tasks', <CheckSquare size={15} />),
    view('calendar', 'Calendar & time blocks', <CalendarDays size={15} />),
    view('habits', 'Habits', <Repeat2 size={15} />),
    view('goals', 'Goals', <Target size={15} />),
    {
      id: 'now-later',
      label: 'Now, Up next & Later (focus sessions)',
      group: 'Views',
      icon: <Timer size={15} />,
      run: () => navigate('/app/home'),
    },
    // Switching chats mid-reply would drop the reply, so those wait until it lands (as the buttons do).
    ...(sending
      ? []
      : [
          { id: 'new-chat', label: 'New chat', group: 'Chat', icon: <SquarePen size={15} />, run: startNewChat },
          ...chats.conversations.slice(0, 12).map((c) => ({
            id: `chat-${c.id}`,
            label: c.title || 'Untitled chat',
            group: 'Chats',
            icon: c.saved ? <Star size={15} className="fill-amber-400 text-amber-400" /> : <MessageSquare size={15} />,
            hint: c.saved ? 'Saved' : expiryLabel(daysUntilExpiry(c)),
            run: () => openChat(c.id),
          })),
        ]),
    { id: 'voice', label: 'Talk to Orbital', group: 'Chat', icon: <Mic size={15} />, run: () => setVoiceOpen(true) },
    { id: 'whats-new', label: "What's new", group: 'Account', icon: <Sparkles size={15} />, run: () => setWhatsNewOpen(true) },
    { id: 'settings', label: 'Profile & settings', group: 'Account', icon: <Settings size={15} />, run: () => setProfileOpen(true) },
    { id: 'classic', label: 'Classic dashboard', group: 'Account', icon: <LayoutDashboard size={15} />, run: () => navigate('/app/home') },
    { id: 'sign-out', label: 'Sign out', group: 'Account', icon: <LogOut size={15} />, run: () => void supabase.auth.signOut() },
  ];
  const taskStatus = new Map(tasks.map((t) => [t.id, t.status]));

  if (!session) return null;
  if (!profileLoading && profile && !profile.onboarding_completed_at) return <Navigate to="/onboarding" replace />;

  const drawer = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 py-3">
        <button onClick={startNewChat} disabled={sending} className="flex flex-1 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-orbital-text hover:bg-cosmic-surface-2 disabled:opacity-40">
          <SquarePen size={15} /> New chat
        </button>
        <button onClick={() => setDrawerOpen(false)} aria-label="Close chats" className={`${iconButton} lg:hidden`}>
          <X size={16} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        <ConversationList chats={chats} conversationId={conversationId} sending={sending} onOpen={openChat} />
      </div>
    </div>
  );

  return (
    <div className="flex h-[100dvh] bg-cosmic-bg pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-orbital-text">
      {/* Chat list: a column on large screens, a slide-in drawer below that. */}
      <aside className="hidden w-72 flex-shrink-0 border-r border-cosmic-border bg-cosmic-surface lg:block">{drawer}</aside>
      <AnimatePresence>
        {drawerOpen && (
          <motion.div className="fixed inset-0 z-[46] bg-black/50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawerOpen(false)}>
            <motion.aside
              className="h-full w-72 max-w-[85vw] border-r border-cosmic-border bg-cosmic-surface pt-[env(safe-area-inset-top)]"
              initial={{ x: -24, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -24, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              {drawer}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="flex min-w-0 flex-1 flex-col">
        <MobileIsland
          activeView={overlay}
          onOpenChats={() => setDrawerOpen(true)}
          onToggleView={(view) => setOverlay((open) => (open === view ? null : view))}
          onOpenNowLater={() => navigate('/app/home')}
          onOpenMenu={() => setPaletteOpen(true)}
        />
        {/* On phones the island replaces this header. */}
        <header className="hidden items-center gap-1 px-3 py-2 sm:px-4 md:flex">
          <button onClick={() => setDrawerOpen(true)} aria-label="Open chats" className={`${iconButton} lg:hidden`}>
            <Menu size={18} />
          </button>
          <span className="font-display text-sm font-bold tracking-tight text-orbital-text">Orbital</span>
          <div className="flex-1" />
          {chats.current && (
            <button
              onClick={() => chats.current && chats.toggleSaved(chats.current)}
              aria-label={chats.current.saved ? 'Unsave conversation' : 'Save conversation'}
              title={chats.current.saved ? 'Saved — kept until you delete it' : expiryLabel(daysUntilExpiry(chats.current))}
              className={iconButton}
            >
              <Star size={17} strokeWidth={1.5} className={chats.current.saved ? 'fill-amber-400 text-amber-400' : ''} />
            </button>
          )}
          <button onClick={startNewChat} disabled={sending} aria-label="New chat" className={`${iconButton} lg:hidden`}>
            <SquarePen size={17} strokeWidth={1.5} />
          </button>
          <button
            onClick={() => setPaletteOpen(true)}
            className="ml-1 flex items-center gap-2 rounded-lg border border-cosmic-border px-2.5 py-1.5 text-xs text-orbital-text-faint transition-colors hover:border-orbital-accent-1/40 hover:text-orbital-text"
          >
            <span className="hidden sm:inline">Views & chats</span>
            <kbd className="font-mono">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
          </button>
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-2xl px-4 pb-6">
            {messages.length === 0 && !loadingConversation ? (
              <div className="flex min-h-[60vh] flex-col items-center justify-center gap-5 text-center">
                <button onClick={() => setVoiceOpen(true)} aria-label="Talk to Orbital" className="rounded-full">
                  <OrbitalOrb size={120} />
                </button>
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-orbital-text">
                    {greeting()}, {name}
                  </h1>
                  <p className="mt-1.5 text-sm text-orbital-text-muted">
                    {focusTask
                      ? `Today's focus: ${focusTask.title}${dueToday.length > 1 ? ` · ${dueToday.length} tasks due today` : ''}`
                      : dueToday.length
                        ? `${dueToday.length} task${dueToday.length === 1 ? '' : 's'} due today`
                        : 'Nothing due today. What would you like to work on?'}
                  </p>
                </div>
                <div className="grid w-full max-w-md grid-cols-1 gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => void sendMessage(s)}
                      className="rounded-xl border border-cosmic-border bg-cosmic-surface-2 px-3 py-2.5 text-left text-sm text-orbital-text-muted transition-colors hover:border-orbital-accent-1/40 hover:text-orbital-text"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-4 pt-4">
                {loadingConversation && <p className="py-6 text-center text-sm text-orbital-text-faint">Loading chat…</p>}
                {messages.map((m, i) => (
                  <div key={m.id ?? i} className={`flex flex-col gap-2 ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`min-w-0 [overflow-wrap:anywhere] text-[15px] leading-relaxed text-orbital-text ${
                        m.role === 'user'
                          ? 'max-w-[85%] whitespace-pre-wrap rounded-2xl bg-orbital-accent-1 px-4 py-2.5'
                          : 'w-full px-1' // Orbital's replies are open text (with visuals below), not a bubble.
                      }`}
                    >
                      {m.role === 'assistant' ? <MessageMarkdown>{m.content}</MessageMarkdown> : m.content}
                    </div>
                    {m.role === 'assistant' && m.metadata?.cards?.length ? (
                      <ResultCards cards={m.metadata.cards} taskStatus={taskStatus} onToggleTask={(id, done) => setStatus(id, done ? 'done' : 'todo')} />
                    ) : null}
                    {m.role === 'assistant' && m.metadata && (
                      <ProposedActionsCard
                        metadata={m.metadata}
                        actionable={i === messages.length - 1 && !sending}
                        onDecide={(decision) => void sendMessage(decision === 'confirm' ? 'Confirm' : 'Cancel', { decision, decisionMessageId: m.id })}
                      />
                    )}
                  </div>
                ))}
                {sending && (
                  <div className="flex items-center gap-3 text-sm text-orbital-text-faint">
                    <OrbitalOrb state="thinking" size={28} /> Thinking…
                  </div>
                )}
                {error && <div className="rounded-xl border border-rose-900 bg-rose-950/50 px-4 py-2.5 text-sm text-rose-400">{error}</div>}
              </div>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mx-auto w-full max-w-2xl px-4 pb-4 pt-1">
          <div className="flex items-end gap-2 rounded-2xl border border-cosmic-border bg-cosmic-surface-2 p-2 transition-colors focus-within:border-orbital-accent-1/60">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends; Shift+Enter adds a line.
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              rows={1}
              placeholder="Ask Orbital anything…"
              aria-label="Message Orbital"
              disabled={loadingConversation}
              className="max-h-40 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] text-orbital-text placeholder:text-orbital-text-faint focus:outline-none disabled:opacity-50"
            />
            <button type="button" onClick={() => setVoiceOpen(true)} aria-label="Talk to Orbital" className={iconButton}>
              <Mic size={18} />
            </button>
            <button
              type="submit"
              disabled={sending || loadingConversation || !input.trim()}
              aria-label="Send"
              className="flex-shrink-0 rounded-xl bg-orbital-accent-1 p-2.5 text-orbital-text transition-colors hover:bg-orbital-accent-1/90 disabled:opacity-40"
            >
              <Send size={16} strokeWidth={2} />
            </button>
          </div>
        </form>
      </main>

      <ViewOverlay view={overlay} userId={userId} onClose={closeOverlay} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} commands={commands} />
      <VoiceMode open={voiceOpen} onClose={() => setVoiceOpen(false)} messages={messages} sendMessage={sendMessage} />
      <EditProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} profile={profile} userEmail={userEmail} onSave={updateProfile} />
      <WhatsNewModal
        open={whatsNewOpen}
        onClose={() => {
          setWhatsNewOpen(false);
          markChangelogSeen();
        }}
      />
    </div>
  );
}

import { useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import DashboardLayout from '../components/layout/DashboardLayout';
import TopNav from '../components/layout/TopNav';
import AIAssistantPanel from '../components/assistant/AIAssistantPanel';
import VoiceMode from '../components/assistant/VoiceMode';
import TaskList from '../components/tasks/TaskList';
import CalendarView from '../components/calendar/CalendarView';
import HabitList from '../components/habits/HabitList';
import GoalsView from '../components/goals/GoalsView';
import FocusDashboard from '../components/focus/FocusDashboard';
import { useAuth } from '../hooks/useAuth';
import { useProfile } from '../hooks/useProfile';
import { useAssistantChat } from '../hooks/useAssistantChat';
import { supabase } from '../lib/supabaseClient';
import { TABS, type Tab, TAB_PATHS } from '../lib/navTabs';

export default function Dashboard() {
  const [voiceModeOpen, setVoiceModeOpen] = useState(false);
  const { session } = useAuth();
  const { profile, loading: profileLoading, updateProfile } = useProfile(session?.user.id ?? '');
  const location = useLocation();
  const navigate = useNavigate();
  // One shared conversation — the desktop-sidebar and mobile-tab assistant panels
  // are both mounted simultaneously (CSS-hidden depending on viewport), so they'd
  // silently diverge into two different conversations if each managed its own state.
  const assistantChat = useAssistantChat(session?.user.id ?? '', {
    // The agent's open_view tool: "home" is the classic home (/app/home), the rest map to their tabs.
    onOpenView: (view) => navigate(view === 'home' ? TAB_PATHS.overview : TAB_PATHS[view]),
  });

  if (!session) return null;
  const userId = session.user.id;
  const userEmail = session.user.email ?? '';

  if (!profileLoading && profile && !profile.onboarding_completed_at) {
    return <Navigate to="/onboarding" replace />;
  }

  function handleNavigate(tab: Tab) {
    navigate(TAB_PATHS[tab]);
  }

  /** The home ask bar feeds the shared conversation. The assistant side panel
   *  only shows at xl (1280px+), so on narrower screens jump to the Assistant
   *  tab to show the reply. */
  function handleAsk(text: string) {
    void assistantChat.sendMessage(text);
    if (!window.matchMedia('(min-width: 1280px)').matches) navigate(TAB_PATHS.assistant);
  }

  const pathTab = location.pathname.replace(/^\/app\/?/, '').split('/')[0];
  // The classic home is /app/home (/app itself is Orbital AI).
  const currentTabId = (pathTab === 'home' || !pathTab ? 'overview' : pathTab) as Tab;
  const showTabHeader = currentTabId !== 'overview' && currentTabId !== 'assistant';
  const currentTabLabel = TABS.find((t) => t.tab === currentTabId)?.label ?? currentTabId;

  return (
    <DashboardLayout
      topnav={
        <TopNav
          userId={userId}
          userEmail={userEmail}
          profile={profile}
          onUpdateProfile={updateProfile}
          onSignOut={() => supabase.auth.signOut()}
        />
      }
      assistant={<AIAssistantPanel {...assistantChat} userId={userId} onOpenVoiceMode={() => setVoiceModeOpen(true)} />}
    >
      <VoiceMode
        open={voiceModeOpen}
        onClose={() => setVoiceModeOpen(false)}
        messages={assistantChat.messages}
        sendMessage={assistantChat.sendMessage}
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
        >
          {showTabHeader ? (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-orbital-text">{currentTabLabel}</h2>
                <p className="text-sm text-orbital-text-muted">Your personal dashboard.</p>
              </div>

              <Routes>
                <Route path="tasks" element={<TaskList userId={userId} />} />
                <Route path="calendar" element={<CalendarView userId={userId} />} />
                <Route path="habits" element={<HabitList userId={userId} />} />
                <Route path="goals" element={<GoalsView userId={userId} />} />
                <Route path="roadmap" element={<Navigate to="/app/goals" replace />} />
              </Routes>
            </div>
          ) : (
            <Routes>
              <Route
                path="home"
                element={
                  <FocusDashboard
                    userId={userId}
                    userEmail={userEmail}
                    profile={profile}
                    onNavigate={handleNavigate}
                    onAsk={handleAsk}
                    onOpenVoiceMode={() => setVoiceModeOpen(true)}
                  />
                }
              />
              <Route
                path="assistant"
                element={
                  <div className="h-[calc(100dvh-8rem)] xl:hidden bg-cosmic-surface border border-cosmic-border rounded-xl overflow-hidden">
                    <AIAssistantPanel {...assistantChat} userId={userId} onOpenVoiceMode={() => setVoiceModeOpen(true)} />
                  </div>
                }
              />
            </Routes>
          )}
        </motion.div>
      </AnimatePresence>
    </DashboardLayout>
  );
}
